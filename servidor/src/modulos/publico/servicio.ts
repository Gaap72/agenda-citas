import { randomUUID } from 'node:crypto';
import {
  MAX_CITAS_ACTIVAS,
  calcularHuecos,
  elegirProfesional,
  fechaEnZona,
  limitesDelDia,
  sumarDias,
} from '@agenda/compartido';
import type {
  AgendaProfesional,
  CitaPublica,
  Disponibilidad,
  Intervalo,
  NegocioPublico,
  ReservaCreada,
  ServicioPublico,
  Validado,
  esquemaDisponibilidad,
  esquemaReprogramar,
  esquemaReservar,
} from '@agenda/compartido';
import { conReintentos, esErrorSolapeCita } from '../../bd.ts';
import type { Bd, Tx } from '../../bd.ts';
import { conflicto, noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { generarCalendarioIcs } from '../../lib/calendario.ts';
import {
  esModificableEnLinea,
  mapCitaPublica,
  mapNegocioPublico,
  mapServicioPublico,
} from '../../lib/mapeadores.ts';
import { generarToken, hashToken } from '../../lib/seguridad.ts';
import type { Reloj } from '../../tipos.ts';

async function obtenerNegocio(prisma: Bd) {
  const negocio = await prisma.negocio.findUnique({ where: { id: 1 } });
  if (!negocio) throw noEncontrado('Configuración del negocio no encontrada');
  return negocio;
}

/**
 * Busca o crea un cliente por teléfono sin modificar ningún dato si ya existe,
 * y bloquea su fila en la transacción para evitar carreras al contar citas activas.
 */
async function obtenerOBloquearCliente(
  tx: Tx,
  cliente: { nombre: string; telefono: string; correo?: string },
): Promise<string> {
  const nuevoId = randomUUID();
  await tx.$executeRaw`
    INSERT INTO "Cliente" ("id", "nombre", "telefono", "correo", "notas")
    VALUES (${nuevoId}::uuid, ${cliente.nombre}, ${cliente.telefono}, ${cliente.correo ?? null}, '')
    ON CONFLICT ("telefono") DO NOTHING
  `;
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Cliente" WHERE "telefono" = ${cliente.telefono} FOR UPDATE
  `;
  const fila = filas[0];
  if (!fila) throw noEncontrado('No se pudo localizar el cliente');
  return fila.id;
}

/** Ordena candidatos usando `elegirProfesional` iterativamente para probar el siguiente si el primero se ocupa. */
function ordenarCandidatos(ids: readonly string[], conteoDelDia: ReadonlyMap<string, number>): string[] {
  const pendientes = [...ids];
  const ordenados: string[] = [];
  while (pendientes.length > 0) {
    const mejor = elegirProfesional(pendientes, conteoDelDia);
    if (!mejor) break;
    ordenados.push(mejor);
    const idx = pendientes.indexOf(mejor);
    if (idx !== -1) pendientes.splice(idx, 1);
  }
  return ordenados;
}

async function prepararAgendasYCierres(
  prisma: Bd,
  servicioId: string,
  profesionalId: string | null,
  inicioRango: Date,
  finRango: Date,
  excluirCitaId?: string,
): Promise<{ agendas: AgendaProfesional[]; cierres: Intervalo[]; citasPorProfesional: Map<string, number> }> {
  const profesionales = await prisma.profesional.findMany({
    where: {
      activo: true,
      ...(profesionalId ? { id: profesionalId } : {}),
      servicios: { some: { servicioId } },
    },
    orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    include: { horarios: true },
  });

  if (profesionalId && profesionales.length === 0) {
    throw noEncontrado('Profesional no disponible para este servicio');
  }

  const profIds = profesionales.map((p) => p.id);
  if (profIds.length === 0) {
    return { agendas: [], cierres: [], citasPorProfesional: new Map() };
  }

  const [citas, bloqueos] = await Promise.all([
    prisma.cita.findMany({
      where: {
        profesionalId: { in: profIds },
        estado: { not: 'CANCELADA' },
        ...(excluirCitaId ? { id: { not: excluirCitaId } } : {}),
        inicio: { lt: finRango },
        fin: { gt: inicioRango },
      },
      select: { profesionalId: true, inicio: true, fin: true },
    }),
    prisma.bloqueo.findMany({
      where: {
        OR: [{ profesionalId: null }, { profesionalId: { in: profIds } }],
        inicio: { lt: finRango },
        fin: { gt: inicioRango },
      },
      select: { profesionalId: true, inicio: true, fin: true },
    }),
  ]);

  const cierres: Intervalo[] = [];
  const ocupadoPorProf = new Map<string, Intervalo[]>();
  const citasPorProfesional = new Map<string, number>();

  for (const id of profIds) {
    ocupadoPorProf.set(id, []);
    citasPorProfesional.set(id, 0);
  }

  for (const c of citas) {
    ocupadoPorProf.get(c.profesionalId)?.push({ inicio: c.inicio, fin: c.fin });
    citasPorProfesional.set(c.profesionalId, (citasPorProfesional.get(c.profesionalId) ?? 0) + 1);
  }

  for (const b of bloqueos) {
    if (b.profesionalId === null) {
      cierres.push({ inicio: b.inicio, fin: b.fin });
    } else {
      ocupadoPorProf.get(b.profesionalId)?.push({ inicio: b.inicio, fin: b.fin });
    }
  }

  const agendas: AgendaProfesional[] = profesionales.map((p) => ({
    id: p.id,
    horarios: p.horarios,
    ocupado: ocupadoPorProf.get(p.id) ?? [],
  }));

  return { agendas, cierres, citasPorProfesional };
}

export function crearServicioPublico(prisma: Bd, reloj: Reloj) {
  return {
    async negocio(): Promise<NegocioPublico> {
      return mapNegocioPublico(await obtenerNegocio(prisma));
    },

    async servicios(): Promise<ServicioPublico[]> {
      const lista = await prisma.servicio.findMany({
        where: {
          activo: true,
          profesionales: { some: { profesional: { activo: true } } },
        },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
        include: {
          profesionales: {
            where: { profesional: { activo: true } },
            include: { profesional: { select: { id: true, nombre: true, color: true, orden: true } } },
          },
        },
      });

      return lista.map((s) => {
        const profs = s.profesionales
          .map((ps) => ps.profesional)
          .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'));
        return mapServicioPublico(s, profs);
      });
    },

    async disponibilidad(consulta: Validado<typeof esquemaDisponibilidad>): Promise<Disponibilidad> {
      const [negocio, servicio] = await Promise.all([
        obtenerNegocio(prisma),
        prisma.servicio.findFirst({ where: { id: consulta.servicioId, activo: true } }),
      ]);
      if (!servicio) throw noEncontrado('Servicio no encontrado');

      const inicioRango = limitesDelDia(consulta.desde, negocio.zonaHoraria).inicio;
      const finRango = limitesDelDia(sumarDias(consulta.desde, consulta.dias - 1), negocio.zonaHoraria).fin;

      const { agendas, cierres } = await prepararAgendasYCierres(
        prisma,
        servicio.id,
        consulta.profesionalId ?? null,
        inicioRango,
        finRango,
      );

      const dias = calcularHuecos({
        ahora: reloj(),
        zona: negocio.zonaHoraria,
        desde: consulta.desde,
        dias: consulta.dias,
        duracionMin: servicio.duracionMin,
        intervaloMin: negocio.intervaloMin,
        antelacionMinimaMin: negocio.antelacionMinimaMin,
        diasMaximos: negocio.diasMaximos,
        profesionales: agendas,
        cierres,
      });

      return {
        dias: dias.map((d) => ({
          fecha: d.fecha,
          huecos: d.huecos.map((h) => ({
            inicio: h.inicio.toISOString(),
            profesionalIds: h.profesionalIds,
          })),
        })),
      };
    },

    async reservar(datos: Validado<typeof esquemaReservar>): Promise<ReservaCreada> {
      return conReintentos(async () => {
        const ahora = reloj();
        const [negocio, servicio] = await Promise.all([
          obtenerNegocio(prisma),
          prisma.servicio.findFirst({ where: { id: datos.servicioId, activo: true } }),
        ]);
        if (!servicio) throw noEncontrado('Servicio no encontrado');

        const inicio = new Date(datos.inicio);
        const fin = new Date(inicio.getTime() + servicio.duracionMin * 60_000);
        const fecha = fechaEnZona(inicio, negocio.zonaHoraria);
        const rangoDia = limitesDelDia(fecha, negocio.zonaHoraria);

        const { agendas, cierres, citasPorProfesional } = await prepararAgendasYCierres(
          prisma,
          servicio.id,
          datos.profesionalId,
          rangoDia.inicio,
          rangoDia.fin,
        );

        const dia = calcularHuecos({
          ahora,
          zona: negocio.zonaHoraria,
          desde: fecha,
          dias: 1,
          duracionMin: servicio.duracionMin,
          intervaloMin: negocio.intervaloMin,
          antelacionMinimaMin: negocio.antelacionMinimaMin,
          diasMaximos: negocio.diasMaximos,
          profesionales: agendas,
          cierres,
        })[0];

        const hueco = dia?.huecos.find((h) => h.inicio.getTime() === inicio.getTime());
        if (!hueco || hueco.profesionalIds.length === 0) {
          throw conflicto('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }

        const candidatos = datos.profesionalId
          ? [datos.profesionalId]
          : ordenarCandidatos(hueco.profesionalIds, citasPorProfesional);

        const token = generarToken();
        const tokenHash = hashToken(token);

        for (const candidatoId of candidatos) {
          try {
            const citaCreada = await prisma.$transaction(async (tx) => {
              const clienteId = await obtenerOBloquearCliente(tx, datos.cliente);

              const activas = await tx.cita.count({
                where: {
                  clienteId,
                  estado: 'CONFIRMADA',
                  inicio: { gte: ahora },
                },
              });
              if (activas >= MAX_CITAS_ACTIVAS) {
                throw conflicto(
                  'LIMITE_RESERVAS',
                  `Ya tienes el máximo de ${MAX_CITAS_ACTIVAS} citas activas con este teléfono`,
                );
              }

              // Serializa inserciones simultáneas sobre el mismo profesional para evitar interbloqueos en el índice GiST.
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candidatoId}))`;

              const bloqueo = await tx.bloqueo.findFirst({
                where: {
                  OR: [{ profesionalId: null }, { profesionalId: candidatoId }],
                  inicio: { lt: fin },
                  fin: { gt: inicio },
                },
                select: { profesionalId: true },
              });
              if (bloqueo) {
                if (bloqueo.profesionalId === null) {
                  throw conflicto('HUECO_OCUPADO', 'Ese horario ya no está disponible');
                }
                return null;
              }

              const cita = await tx.cita.create({
                data: {
                  clienteId,
                  nombreReserva: datos.cliente.nombre,
                  profesionalId: candidatoId,
                  servicioId: servicio.id,
                  inicio,
                  fin,
                  precioCentavos: servicio.precioCentavos,
                  estado: 'CONFIRMADA',
                  origen: 'WEB',
                  tokenHash,
                  notas: datos.notas,
                  creadaEn: ahora,
                },
                include: {
                  servicio: { select: { id: true, nombre: true, duracionMin: true } },
                  profesional: { select: { id: true, nombre: true, color: true } },
                },
              });

              await registrarAuditoria(tx, {
                usuarioId: null,
                accion: 'CITA_CREADA',
                entidad: 'Cita',
                entidadId: cita.id,
                fecha: ahora,
                detalle: { folio: cita.folio, origen: 'WEB', servicioId: servicio.id, profesionalId: candidatoId },
              });

              return cita;
            });

            if (!citaCreada) continue;

            return {
              token,
              cita: mapCitaPublica(citaCreada, negocio.horasCancelacion, ahora),
            };
          } catch (error) {
            if (esErrorSolapeCita(error)) {
              // Si se eligió «cualquier profesional», intenta con el siguiente disponible.
              continue;
            }
            throw error;
          }
        }

        throw conflicto('HUECO_OCUPADO', 'Ese horario acaba de ocuparse');
      });
    },

    async citaPorToken(token: string): Promise<CitaPublica> {
      const [negocio, cita] = await Promise.all([
        obtenerNegocio(prisma),
        prisma.cita.findUnique({
          where: { tokenHash: hashToken(token) },
          include: {
            servicio: { select: { id: true, nombre: true, duracionMin: true } },
            profesional: { select: { id: true, nombre: true, color: true } },
          },
        }),
      ]);
      if (!cita) throw noEncontrado('Cita no encontrada');
      return mapCitaPublica(cita, negocio.horasCancelacion, reloj());
    },

    async cancelar(token: string): Promise<CitaPublica> {
      const ahora = reloj();
      const negocio = await obtenerNegocio(prisma);
      const tokenHash = hashToken(token);

      const citaActualizada = await prisma.$transaction(async (tx) => {
        const cita = await tx.cita.findUnique({
          where: { tokenHash },
          include: {
            servicio: { select: { id: true, nombre: true, duracionMin: true } },
            profesional: { select: { id: true, nombre: true, color: true } },
          },
        });
        if (!cita) throw noEncontrado('Cita no encontrada');

        if (!esModificableEnLinea(cita, negocio.horasCancelacion, ahora)) {
          throw conflicto('FUERA_DE_PLAZO', 'Esta cita ya no puede cancelarse en línea');
        }

        const actualizada = await tx.cita.update({
          where: { id: cita.id },
          data: { estado: 'CANCELADA', canceladaEn: ahora },
          include: {
            servicio: { select: { id: true, nombre: true, duracionMin: true } },
            profesional: { select: { id: true, nombre: true, color: true } },
          },
        });

        await registrarAuditoria(tx, {
          usuarioId: null,
          accion: 'CITA_CANCELADA',
          entidad: 'Cita',
          entidadId: cita.id,
          fecha: ahora,
          detalle: { folio: cita.folio, origen: 'WEB' },
        });

        return actualizada;
      });

      return mapCitaPublica(citaActualizada, negocio.horasCancelacion, ahora);
    },

    async reprogramar(token: string, datos: Validado<typeof esquemaReprogramar>): Promise<CitaPublica> {
      return conReintentos(async () => {
        const ahora = reloj();
        const negocio = await obtenerNegocio(prisma);
        const tokenHash = hashToken(token);

        const citaOriginal = await prisma.cita.findUnique({
          where: { tokenHash },
          include: { servicio: true },
        });
        if (!citaOriginal) throw noEncontrado('Cita no encontrada');

        if (!esModificableEnLinea(citaOriginal, negocio.horasCancelacion, ahora)) {
          throw conflicto('FUERA_DE_PLAZO', 'Esta cita ya no puede reprogramarse en línea');
        }

        const inicio = new Date(datos.inicio);
        const fin = new Date(inicio.getTime() + citaOriginal.servicio.duracionMin * 60_000);
        const fecha = fechaEnZona(inicio, negocio.zonaHoraria);
        const rangoDia = limitesDelDia(fecha, negocio.zonaHoraria);

        const { agendas, cierres, citasPorProfesional } = await prepararAgendasYCierres(
          prisma,
          citaOriginal.servicioId,
          datos.profesionalId,
          rangoDia.inicio,
          rangoDia.fin,
          citaOriginal.id,
        );

        const dia = calcularHuecos({
          ahora,
          zona: negocio.zonaHoraria,
          desde: fecha,
          dias: 1,
          duracionMin: citaOriginal.servicio.duracionMin,
          intervaloMin: negocio.intervaloMin,
          antelacionMinimaMin: negocio.antelacionMinimaMin,
          diasMaximos: negocio.diasMaximos,
          profesionales: agendas,
          cierres,
        })[0];

        const hueco = dia?.huecos.find((h) => h.inicio.getTime() === inicio.getTime());
        if (!hueco || hueco.profesionalIds.length === 0) {
          throw conflicto('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }

        const candidatos = datos.profesionalId
          ? [datos.profesionalId]
          : ordenarCandidatos(hueco.profesionalIds, citasPorProfesional);

        for (const candidatoId of candidatos) {
          try {
            const actualizada = await prisma.$transaction(async (tx) => {
              const actual = await tx.cita.findUnique({ where: { id: citaOriginal.id } });
              if (!actual) throw noEncontrado('Cita no encontrada');
              if (!esModificableEnLinea(actual, negocio.horasCancelacion, ahora)) {
                throw conflicto('FUERA_DE_PLAZO', 'Esta cita ya no puede reprogramarse en línea');
              }

              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candidatoId}))`;

              const bloqueo = await tx.bloqueo.findFirst({
                where: {
                  OR: [{ profesionalId: null }, { profesionalId: candidatoId }],
                  inicio: { lt: fin },
                  fin: { gt: inicio },
                },
                select: { profesionalId: true },
              });
              if (bloqueo) {
                if (bloqueo.profesionalId === null) {
                  throw conflicto('HUECO_OCUPADO', 'Ese horario ya no está disponible');
                }
                return null;
              }

              const cita = await tx.cita.update({
                where: { id: actual.id },
                data: { inicio, fin, profesionalId: candidatoId },
                include: {
                  servicio: { select: { id: true, nombre: true, duracionMin: true } },
                  profesional: { select: { id: true, nombre: true, color: true } },
                },
              });

              await registrarAuditoria(tx, {
                usuarioId: null,
                accion: 'CITA_REPROGRAMADA',
                entidad: 'Cita',
                entidadId: cita.id,
                fecha: ahora,
                detalle: {
                  folio: cita.folio,
                  origen: 'WEB',
                  profesionalId: candidatoId,
                  inicio: inicio.toISOString(),
                },
              });

              return cita;
            });

            if (!actualizada) continue;
            return mapCitaPublica(actualizada, negocio.horasCancelacion, ahora);
          } catch (error) {
            if (esErrorSolapeCita(error)) continue;
            throw error;
          }
        }

        throw conflicto('HUECO_OCUPADO', 'Ese horario acaba de ocuparse');
      });
    },

    async calendarioIcs(token: string): Promise<{ folio: number; contenido: string }> {
      const [negocio, cita] = await Promise.all([
        obtenerNegocio(prisma),
        prisma.cita.findUnique({
          where: { tokenHash: hashToken(token) },
          include: {
            servicio: { select: { nombre: true } },
            profesional: { select: { nombre: true } },
          },
        }),
      ]);
      if (!cita) throw noEncontrado('Cita no encontrada');

      const contenido = generarCalendarioIcs(
        {
          folio: cita.folio,
          estado: cita.estado,
          inicio: cita.inicio,
          fin: cita.fin,
          creadaEn: cita.creadaEn,
          servicioNombre: cita.servicio.nombre,
          profesionalNombre: cita.profesional.nombre,
          negocioNombre: negocio.nombre,
          negocioDireccion: negocio.direccion,
        },
        reloj(),
      );
      return { folio: cita.folio, contenido };
    },
  };
}
