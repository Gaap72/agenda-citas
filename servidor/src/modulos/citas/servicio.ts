import { randomUUID } from 'node:crypto';
import { TRANSICIONES, limitesDelDia } from '@agenda/compartido';
import type {
  Agenda,
  CitaPanel,
  UsuarioSesion,
  Validado,
  esquemaCrearCita,
  esquemaEditarCita,
  esquemaRangoCitas,
} from '@agenda/compartido';
import { conReintentos, esErrorSolapeCita } from '../../bd.ts';
import type { Bd, Tx } from '../../bd.ts';
import { conflicto, noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { mapBloqueo, mapCitaPanel } from '../../lib/mapeadores.ts';
import { generarToken, hashToken } from '../../lib/seguridad.ts';
import type { Reloj } from '../../tipos.ts';

const INCLUDE_CITA_PANEL = {
  servicio: { select: { id: true, nombre: true, duracionMin: true } },
  profesional: { select: { id: true, nombre: true, color: true } },
  cliente: { select: { id: true, nombre: true, telefono: true, correo: true } },
} as const;

async function obtenerZonaNegocio(prisma: Bd): Promise<string> {
  const negocio = await prisma.negocio.findUnique({ where: { id: 1 }, select: { zonaHoraria: true } });
  if (!negocio) throw noEncontrado('Configuración del negocio no encontrada');
  return negocio.zonaHoraria;
}

async function obtenerOCrearClientePanel(
  tx: Tx,
  cliente: { nombre: string; telefono: string; correo?: string },
): Promise<string> {
  const nuevoId = randomUUID();
  await tx.$executeRaw`
    INSERT INTO "Cliente" ("id", "nombre", "telefono", "correo", "notas")
    VALUES (${nuevoId}::uuid, ${cliente.nombre}, ${cliente.telefono}, ${cliente.correo ?? null}, '')
    ON CONFLICT ("telefono") DO NOTHING
  `;
  const existente = await tx.cliente.findUnique({
    where: { telefono: cliente.telefono },
    select: { id: true },
  });
  if (!existente) throw noEncontrado('No se pudo localizar el cliente');
  return existente.id;
}

export function crearServicioCitas(prisma: Bd, reloj: Reloj) {
  return {
    async agenda(usuario: UsuarioSesion, rango: Validado<typeof esquemaRangoCitas>): Promise<Agenda> {
      if (usuario.rol === 'EMPLEADO') {
        if (!usuario.profesionalId) return { citas: [], bloqueos: [] };
        if (rango.profesionalId && rango.profesionalId !== usuario.profesionalId) {
          return { citas: [], bloqueos: [] };
        }
      }

      const zona = await obtenerZonaNegocio(prisma);
      const inicioRango = limitesDelDia(rango.desde, zona).inicio;
      const finRango = limitesDelDia(rango.hasta, zona).fin;
      const filtroProfesionalId =
        usuario.rol === 'EMPLEADO' ? usuario.profesionalId! : rango.profesionalId;

      const [citas, bloqueos] = await Promise.all([
        prisma.cita.findMany({
          where: {
            ...(filtroProfesionalId ? { profesionalId: filtroProfesionalId } : {}),
            ...(rango.estado ? { estado: rango.estado } : {}),
            inicio: { lt: finRango },
            fin: { gt: inicioRango },
          },
          orderBy: [{ inicio: 'asc' }, { folio: 'asc' }],
          include: INCLUDE_CITA_PANEL,
        }),
        prisma.bloqueo.findMany({
          where: {
            ...(filtroProfesionalId
              ? { OR: [{ profesionalId: filtroProfesionalId }, { profesionalId: null }] }
              : {}),
            inicio: { lt: finRango },
            fin: { gt: inicioRango },
          },
          orderBy: [{ inicio: 'asc' }],
        }),
      ]);

      return {
        citas: citas.map(mapCitaPanel),
        bloqueos: bloqueos.map(mapBloqueo),
      };
    },

    async crear(usuario: UsuarioSesion, datos: Validado<typeof esquemaCrearCita>): Promise<CitaPanel> {
      if (usuario.rol === 'EMPLEADO') {
        if (!usuario.profesionalId || datos.profesionalId !== usuario.profesionalId) {
          throw noEncontrado('Profesional no encontrado');
        }
      }

      const [servicio, profesional] = await Promise.all([
        prisma.servicio.findUnique({ where: { id: datos.servicioId } }),
        prisma.profesional.findUnique({ where: { id: datos.profesionalId } }),
      ]);
      if (!servicio) throw noEncontrado('Servicio no encontrado');
      if (!profesional) throw noEncontrado('Profesional no encontrado');

      const ahora = reloj();
      const inicio = new Date(datos.inicio);
      const fin = new Date(inicio.getTime() + servicio.duracionMin * 60_000);
      const tokenHash = hashToken(generarToken());

      return conReintentos(async () => {
        try {
          const cita = await prisma.$transaction(async (tx) => {
            const clienteId = await obtenerOCrearClientePanel(tx, datos.cliente);
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${datos.profesionalId}))`;

            const bloqueo = await tx.bloqueo.findFirst({
              where: {
                OR: [{ profesionalId: null }, { profesionalId: datos.profesionalId }],
                inicio: { lt: fin },
                fin: { gt: inicio },
              },
              select: { id: true },
            });
            if (bloqueo) {
              throw conflicto('HUECO_OCUPADO', 'Ese horario coincide con un bloqueo');
            }

            const creada = await tx.cita.create({
              data: {
                clienteId,
                nombreReserva: datos.cliente.nombre,
                profesionalId: datos.profesionalId,
                servicioId: datos.servicioId,
                inicio,
                fin,
                precioCentavos: servicio.precioCentavos,
                estado: 'CONFIRMADA',
                origen: 'PANEL',
                tokenHash,
                notas: datos.notas,
                creadaEn: ahora,
              },
              include: INCLUDE_CITA_PANEL,
            });

            await registrarAuditoria(tx, {
              usuarioId: usuario.id,
              accion: 'CITA_CREADA',
              entidad: 'Cita',
              entidadId: creada.id,
              fecha: ahora,
              detalle: {
                folio: creada.folio,
                origen: 'PANEL',
                servicioId: datos.servicioId,
                profesionalId: datos.profesionalId,
              },
            });

            return creada;
          });

          return mapCitaPanel(cita);
        } catch (error) {
          if (esErrorSolapeCita(error)) {
            throw conflicto('HUECO_OCUPADO', 'El profesional ya tiene otra cita en ese horario');
          }
          throw error;
        }
      });
    },

    async editar(
      usuario: UsuarioSesion,
      id: string,
      cambios: Validado<typeof esquemaEditarCita>,
    ): Promise<CitaPanel> {
      const ahora = reloj();

      return conReintentos(async () => {
        try {
          const actualizada = await prisma.$transaction(async (tx) => {
            const cita = await tx.cita.findUnique({
              where: { id },
              include: INCLUDE_CITA_PANEL,
            });
            if (!cita) throw noEncontrado('Cita no encontrada');

            if (usuario.rol === 'EMPLEADO') {
              if (!usuario.profesionalId || cita.profesionalId !== usuario.profesionalId) {
                throw noEncontrado('Cita no encontrada');
              }
              if (cambios.profesionalId !== undefined && cambios.profesionalId !== usuario.profesionalId) {
                throw noEncontrado('Profesional no encontrado');
              }
            }

            const estadoFinal = cambios.estado ?? cita.estado;
            if (cambios.estado !== undefined && cambios.estado !== cita.estado) {
              if (!TRANSICIONES[cita.estado].includes(cambios.estado)) {
                throw conflicto('CAMBIO_NO_PERMITIDO', 'No se puede cambiar la cita a ese estado');
              }
            }

            const mueveHorario = cambios.inicio !== undefined || cambios.profesionalId !== undefined;
            if (cita.estado === 'CANCELADA' && mueveHorario) {
              throw conflicto('CAMBIO_NO_PERMITIDO', 'Una cita cancelada no se puede mover');
            }

            const inicioFinal = cambios.inicio !== undefined ? new Date(cambios.inicio) : cita.inicio;
            const duracionMs = cita.fin.getTime() - cita.inicio.getTime();
            const finFinal = new Date(inicioFinal.getTime() + duracionMs);
            const profesionalFinal = cambios.profesionalId ?? cita.profesionalId;

            if ((estadoFinal === 'ATENDIDA' || estadoFinal === 'NO_ASISTIO') && inicioFinal > ahora) {
              throw conflicto(
                'CAMBIO_NO_PERMITIDO',
                'No se puede marcar como atendida o no asistió una cita que aún no empieza',
              );
            }

            if (cambios.profesionalId !== undefined && cambios.profesionalId !== cita.profesionalId) {
              const prof = await tx.profesional.findUnique({
                where: { id: cambios.profesionalId },
                select: { id: true },
              });
              if (!prof) throw noEncontrado('Profesional no encontrado');
            }

            if (mueveHorario && estadoFinal !== 'CANCELADA') {
              const bloqueo = await tx.bloqueo.findFirst({
                where: {
                  OR: [{ profesionalId: null }, { profesionalId: profesionalFinal }],
                  inicio: { lt: finFinal },
                  fin: { gt: inicioFinal },
                },
                select: { id: true },
              });
              if (bloqueo) {
                throw conflicto('HUECO_OCUPADO', 'Ese horario coincide con un bloqueo');
              }
            }

            const resultado = await tx.cita.update({
              where: { id: cita.id },
              data: {
                ...(cambios.estado !== undefined ? { estado: cambios.estado } : {}),
                ...(cambios.estado === 'CANCELADA' ? { canceladaEn: ahora } : {}),
                ...(cambios.inicio !== undefined ? { inicio: inicioFinal, fin: finFinal } : {}),
                ...(cambios.profesionalId !== undefined ? { profesionalId: profesionalFinal } : {}),
                ...(cambios.notas !== undefined ? { notas: cambios.notas } : {}),
              },
              include: INCLUDE_CITA_PANEL,
            });

            await registrarAuditoria(tx, {
              usuarioId: usuario.id,
              accion: 'CITA_ACTUALIZADA',
              entidad: 'Cita',
              entidadId: cita.id,
              fecha: ahora,
              detalle: {
                folio: cita.folio,
                campos: Object.keys(cambios),
                ...(cambios.estado !== undefined ? { estadoAnterior: cita.estado, estadoNuevo: cambios.estado } : {}),
              },
            });

            return resultado;
          });

          return mapCitaPanel(actualizada);
        } catch (error) {
          if (esErrorSolapeCita(error)) {
            throw conflicto('HUECO_OCUPADO', 'El profesional ya tiene otra cita en ese horario');
          }
          throw error;
        }
      });
    },
  };
}
