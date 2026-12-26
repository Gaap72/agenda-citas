// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { randomUUID } from 'node:crypto';
import { TRANSICIONES, limitesDelDia, textoBusquedaCliente } from '@agenda/compartido';
import type {
  Accion,
  Agenda,
  CitaPanel,
  EstadoCita,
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
import {
  bloquearAgendaProfesionales,
  bloquearCitaPorId,
  bloquearServicioLectura,
} from '../../lib/candados.ts';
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

/**
 * Decisión consciente: en un negocio pequeño el personal puede agendar a cualquier cliente por teléfono
 * y desde ese momento ver su ficha (la creación queda en la auditoría). En la ficha, un EMPLEADO sigue
 * viendo únicamente las citas de su propio profesional.
 */
async function obtenerOCrearClientePanel(
  tx: Tx,
  cliente: { nombre: string; telefono: string; correo?: string },
): Promise<string> {
  const nuevoId = randomUUID();
  const busqueda = textoBusquedaCliente({
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    correo: cliente.correo ?? null,
  });
  await tx.$executeRaw`
    INSERT INTO "Cliente" ("id", "nombre", "telefono", "correo", "notas", "busqueda")
    VALUES (${nuevoId}::uuid, ${cliente.nombre}, ${cliente.telefono}, ${cliente.correo ?? null}, '', ${busqueda})
    ON CONFLICT ("telefono") DO NOTHING
  `;
  const existente = await tx.cliente.findUnique({
    where: { telefono: cliente.telefono },
    select: { id: true },
  });
  if (!existente) throw noEncontrado('No se pudo localizar el cliente');
  return existente.id;
}

function accionPorEstado(estado: EstadoCita): Accion {
  if (estado === 'CANCELADA') return 'CITA_CANCELADA';
  if (estado === 'ATENDIDA') return 'CITA_ATENDIDA';
  if (estado === 'NO_ASISTIO') return 'CITA_NO_ASISTIO';
  return 'CITA_REABIERTA';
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

      const ahora = reloj();
      const inicio = new Date(datos.inicio);
      const tokenHash = hashToken(generarToken());

      return conReintentos(async () => {
        try {
          const cita = await prisma.$transaction(async (tx) => {
            const clienteId = await obtenerOCrearClientePanel(tx, datos.cliente);
            await bloquearAgendaProfesionales(tx, [datos.profesionalId]);
            await bloquearServicioLectura(tx, datos.servicioId);

            const servicio = await tx.servicio.findUnique({ where: { id: datos.servicioId } });
            const profesional = await tx.profesional.findUnique({ where: { id: datos.profesionalId } });
            const relacion = await tx.profesionalServicio.findUnique({
              where: {
                profesionalId_servicioId: {
                  profesionalId: datos.profesionalId,
                  servicioId: datos.servicioId,
                },
              },
              select: { servicioId: true },
            });

            if (!servicio) throw noEncontrado('Servicio no encontrado');
            if (!servicio.activo) {
              throw conflicto('CAMBIO_NO_PERMITIDO', 'No se pueden agendar citas con un servicio inactivo');
            }
            if (!profesional) throw noEncontrado('Profesional no encontrado');
            if (!profesional.activo) {
              throw conflicto('CAMBIO_NO_PERMITIDO', 'No se pueden agendar citas con un profesional inactivo');
            }
            if (!relacion) {
              throw conflicto('CAMBIO_NO_PERMITIDO', 'Ese profesional no ofrece el servicio seleccionado');
            }

            const fin = new Date(inicio.getTime() + servicio.duracionMin * 60_000);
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
                notas: '',
                notasInternas: datos.notasInternas,
                creadaEn: ahora,
              },
              include: INCLUDE_CITA_PANEL,
            });

            await registrarAuditoria(tx, {
              usuarioId: usuario.id,
              accion: 'CITA_CREADA',
              entidadId: creada.id,
              asunto: `cita #${creada.folio}`,
              fecha: ahora,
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
            const existe = await bloquearCitaPorId(tx, id);
            if (!existe) throw noEncontrado('Cita no encontrada');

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
            const inicioFinal = cambios.inicio !== undefined ? new Date(cambios.inicio) : cita.inicio;
            const duracionMs = cita.fin.getTime() - cita.inicio.getTime();
            const finFinal = new Date(inicioFinal.getTime() + duracionMs);
            const profesionalFinal = cambios.profesionalId ?? cita.profesionalId;
            const cambiaHora = cambios.inicio !== undefined && inicioFinal.getTime() !== cita.inicio.getTime();
            const cambiaProfesional =
              cambios.profesionalId !== undefined && profesionalFinal !== cita.profesionalId;
            const mueveHorario = cambios.inicio !== undefined || cambios.profesionalId !== undefined;

            if (mueveHorario && estadoFinal !== 'CANCELADA') {
              await bloquearAgendaProfesionales(tx, [cita.profesionalId, profesionalFinal]);
            }

            if (cambios.estado !== undefined && cambios.estado !== cita.estado) {
              if (!TRANSICIONES[cita.estado].includes(cambios.estado)) {
                throw conflicto('CAMBIO_NO_PERMITIDO', 'No se puede cambiar la cita a ese estado');
              }
            }

            if (cita.estado === 'CANCELADA' && mueveHorario) {
              throw conflicto('CAMBIO_NO_PERMITIDO', 'Una cita cancelada no se puede mover');
            }

            if ((estadoFinal === 'ATENDIDA' || estadoFinal === 'NO_ASISTIO') && inicioFinal > ahora) {
              throw conflicto(
                'CAMBIO_NO_PERMITIDO',
                'No se puede marcar como atendida o no asistió una cita que aún no empieza',
              );
            }

            // Editar otra cosa de una cita antigua sigue siendo posible aunque el servicio o profesional
            // original ya estén inactivos; solo al cambiar de profesional exigimos uno activo que lo ofrezca.
            if (cambiaProfesional) {
              const prof = await tx.profesional.findUnique({
                where: { id: profesionalFinal },
                select: { id: true, activo: true },
              });
              const relacion = await tx.profesionalServicio.findUnique({
                where: {
                  profesionalId_servicioId: {
                    profesionalId: profesionalFinal,
                    servicioId: cita.servicioId,
                  },
                },
                select: { servicioId: true },
              });
              if (!prof) throw noEncontrado('Profesional no encontrado');
              if (!prof.activo) {
                throw conflicto('CAMBIO_NO_PERMITIDO', 'No se puede asignar una cita a un profesional inactivo');
              }
              if (!relacion) {
                throw conflicto('CAMBIO_NO_PERMITIDO', 'Ese profesional no ofrece el servicio de la cita');
              }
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
                ...(cambios.notasInternas !== undefined ? { notasInternas: cambios.notasInternas } : {}),
              },
              include: INCLUDE_CITA_PANEL,
            });

            const acciones: Accion[] = [];
            if (cambios.estado !== undefined && cambios.estado !== cita.estado) {
              acciones.push(accionPorEstado(cambios.estado));
            }
            if (cambiaHora || cambiaProfesional) {
              acciones.push('CITA_REPROGRAMADA');
            }
            if (cambios.notasInternas !== undefined && cambios.notasInternas !== cita.notasInternas) {
              acciones.push('CITA_ANOTADA');
            }

            const asunto = `cita #${cita.folio}`;
            for (const accion of acciones) {
              await registrarAuditoria(tx, {
                usuarioId: usuario.id,
                accion,
                entidadId: cita.id,
                asunto,
                fecha: ahora,
              });
            }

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
