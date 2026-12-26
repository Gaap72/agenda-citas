// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { randomUUID } from 'node:crypto';
import {
  MAX_CITAS_ACTIVAS,
  calcularHuecos,
  elegirProfesional,
  fechaEnZona,
  limitesDelDia,
  sumarDias,
  textoBusquedaCliente,
} from '@agenda/compartido';
import type {
  AgendaProfesional,
  CitaPublica,
  Disponibilidad,
  EstadoCita,
  Intervalo,
  NegocioPublico,
  ReservaCreada,
  ServicioPublico,
  Validado,
  esquemaDisponibilidad,
  esquemaDisponibilidadCambio,
  esquemaReprogramar,
  esquemaReservar,
} from '@agenda/compartido';
import { conReintentos, esErrorSolapeCita } from '../../bd.ts';
import type { Bd, Tx } from '../../bd.ts';
import { conflicto, noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { generarCalendarioIcs } from '../../lib/calendario.ts';
import {
  bloquearAgendaProfesionales,
  bloquearCitaPorToken,
  bloquearServicioLectura,
} from '../../lib/candados.ts';
import { mapCitaPublica, mapNegocioPublico, mapServicioPublico } from '../../lib/mapeadores.ts';
import { generarToken, hashToken } from '../../lib/seguridad.ts';
import type { Reloj } from '../../tipos.ts';

async function obtenerNegocio(db: Bd | Tx) {
  const negocio = await db.negocio.findUnique({ where: { id: 1 } });
  if (!negocio) throw noEncontrado('Configuración del negocio no encontrada');
  return negocio;
}

function duracionCitaMin(cita: { inicio: Date; fin: Date }): number {
  return Math.max(1, Math.round((cita.fin.getTime() - cita.inicio.getTime()) / 60_000));
}

function verificarModificableEnLinea(
  cita: { estado: EstadoCita; inicio: Date },
  horasCancelacion: number,
  ahora: Date,
  accion: 'cancelar' | 'reprogramar',
): void {
  if (cita.estado !== 'CONFIRMADA') {
    throw conflicto(
      'CAMBIO_NO_PERMITIDO',
      accion === 'cancelar'
        ? 'Esta cita ya no se puede cancelar'
        : 'Esta cita ya no se puede cambiar de hora',
    );
  }
  if (cita.inicio.getTime() - ahora.getTime() < horasCancelacion * 3_600_000) {
    throw conflicto(
      'FUERA_DE_PLAZO',
      accion === 'cancelar'
        ? 'Ya pasó el plazo para cancelar esta cita en línea'
        : 'Ya pasó el plazo para cambiar esta cita en línea',
    );
  }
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
  db: Bd | Tx,
  servicioId: string,
  profesionalId: string | null,
  inicioRango: Date,
  finRango: Date,
  excluirCitaId?: string,
): Promise<{ agendas: AgendaProfesional[]; cierres: Intervalo[]; citasPorProfesional: Map<string, number> }> {
  const profesionales = await db.profesional.findMany({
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
    db.cita.findMany({
      where: {
        profesionalId: { in: profIds },
        estado: { not: 'CANCELADA' },
        ...(excluirCitaId ? { id: { not: excluirCitaId } } : {}),
        inicio: { lt: finRango },
        fin: { gt: inicioRango },
      },
      select: { profesionalId: true, inicio: true, fin: true },
    }),
    db.bloqueo.findMany({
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

/**
 * Revalida dentro de la transacción (después de los candados) que el profesional sigue activo,
 * hace el servicio, y el hueco sigue libre en su horario y sin bloqueos.
 */
async function comprobarHuecoConCandado(
  tx: Tx,
  params: {
    negocio: {
      zonaHoraria: string;
      intervaloMin: number;
      antelacionMinimaMin: number;
      diasMaximos: number;
    };
    ahora: Date;
    servicioId: string;
    profesionalId: string;
    profesionalElegido: boolean;
    inicio: Date;
    duracionMin: number;
  },
): Promise<'ok' | 'otro' | 'bloqueo_global'> {
  const profesional = await tx.profesional.findFirst({
    where: {
      id: params.profesionalId,
      activo: true,
      servicios: { some: { servicioId: params.servicioId } },
    },
    include: { horarios: true },
  });
  if (!profesional) {
    if (params.profesionalElegido) {
      throw noEncontrado('Profesional no disponible para este servicio');
    }
    return 'otro';
  }

  const fin = new Date(params.inicio.getTime() + params.duracionMin * 60_000);
  const fecha = fechaEnZona(params.inicio, params.negocio.zonaHoraria);
  const rangoDia = limitesDelDia(fecha, params.negocio.zonaHoraria);

  const bloqueos = await tx.bloqueo.findMany({
    where: {
      OR: [{ profesionalId: null }, { profesionalId: params.profesionalId }],
      inicio: { lt: rangoDia.fin },
      fin: { gt: rangoDia.inicio },
    },
    select: { profesionalId: true, inicio: true, fin: true },
  });

  if (bloqueos.some((b) => b.profesionalId === null && b.inicio < fin && params.inicio < b.fin)) {
    return 'bloqueo_global';
  }

  const cierres: Intervalo[] = [];
  const ocupado: Intervalo[] = [];
  for (const b of bloqueos) {
    if (b.profesionalId === null) cierres.push({ inicio: b.inicio, fin: b.fin });
    else ocupado.push({ inicio: b.inicio, fin: b.fin });
  }

  const dia = calcularHuecos({
    ahora: params.ahora,
    zona: params.negocio.zonaHoraria,
    desde: fecha,
    dias: 1,
    duracionMin: params.duracionMin,
    intervaloMin: params.negocio.intervaloMin,
    antelacionMinimaMin: params.negocio.antelacionMinimaMin,
    diasMaximos: params.negocio.diasMaximos,
    profesionales: [{ id: profesional.id, horarios: profesional.horarios, ocupado }],
    cierres,
  })[0];

  const cabe = dia?.huecos.some((h) => h.inicio.getTime() === params.inicio.getTime()) ?? false;
  return cabe ? 'ok' : 'otro';
}

export function crearServicioPublico(prisma: Bd, reloj: Reloj, modoDemo: boolean) {
  return {
    async negocio(): Promise<NegocioPublico> {
      return mapNegocioPublico(await obtenerNegocio(prisma), modoDemo);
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

    async disponibilidadCambio(
      token: string,
      consulta: Validado<typeof esquemaDisponibilidadCambio>,
    ): Promise<Disponibilidad> {
      const [negocio, cita] = await Promise.all([
        obtenerNegocio(prisma),
        prisma.cita.findUnique({ where: { tokenHash: hashToken(token) } }),
      ]);
      if (!cita) throw noEncontrado('Cita no encontrada');

      const inicioRango = limitesDelDia(consulta.desde, negocio.zonaHoraria).inicio;
      const finRango = limitesDelDia(sumarDias(consulta.desde, consulta.dias - 1), negocio.zonaHoraria).fin;

      const { agendas, cierres } = await prepararAgendasYCierres(
        prisma,
        cita.servicioId,
        consulta.profesionalId ?? null,
        inicioRango,
        finRango,
        cita.id,
      );

      const dias = calcularHuecos({
        ahora: reloj(),
        zona: negocio.zonaHoraria,
        desde: consulta.desde,
        dias: consulta.dias,
        duracionMin: duracionCitaMin(cita),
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
            const resultado = await prisma.$transaction(async (tx) => {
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

              await bloquearAgendaProfesionales(tx, [candidatoId]);
              await bloquearServicioLectura(tx, datos.servicioId);

              const negocioActual = await obtenerNegocio(tx);
              const servicioActual = await tx.servicio.findFirst({ where: { id: datos.servicioId, activo: true } });
              if (!servicioActual) throw noEncontrado('Servicio no encontrado');

              const estadoHueco = await comprobarHuecoConCandado(tx, {
                negocio: negocioActual,
                ahora,
                servicioId: servicioActual.id,
                profesionalId: candidatoId,
                profesionalElegido: datos.profesionalId !== null,
                inicio,
                duracionMin: servicioActual.duracionMin,
              });
              if (estadoHueco === 'bloqueo_global') {
                throw conflicto('HUECO_OCUPADO', 'Ese horario ya no está disponible');
              }
              if (estadoHueco === 'otro') return null;

              const fin = new Date(inicio.getTime() + servicioActual.duracionMin * 60_000);
              const cita = await tx.cita.create({
                data: {
                  clienteId,
                  nombreReserva: datos.cliente.nombre,
                  profesionalId: candidatoId,
                  servicioId: servicioActual.id,
                  inicio,
                  fin,
                  precioCentavos: servicioActual.precioCentavos,
                  estado: 'CONFIRMADA',
                  origen: 'WEB',
                  tokenHash,
                  notas: datos.notas,
                  notasInternas: '',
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
                entidadId: cita.id,
                asunto: `cita #${cita.folio}`,
                fecha: ahora,
              });

              return { cita, horasCancelacion: negocioActual.horasCancelacion };
            });

            if (!resultado) continue;

            return {
              token,
              cita: mapCitaPublica(resultado.cita, resultado.horasCancelacion, ahora),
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
      const tokenHash = hashToken(token);

      return conReintentos(async () => {
        const resultado = await prisma.$transaction(async (tx) => {
          const citaId = await bloquearCitaPorToken(tx, tokenHash);
          if (!citaId) throw noEncontrado('Cita no encontrada');

          const negocio = await obtenerNegocio(tx);
          const cita = await tx.cita.findUnique({
            where: { id: citaId },
            include: {
              servicio: { select: { id: true, nombre: true, duracionMin: true } },
              profesional: { select: { id: true, nombre: true, color: true } },
            },
          });
          if (!cita) throw noEncontrado('Cita no encontrada');

          verificarModificableEnLinea(cita, negocio.horasCancelacion, ahora, 'cancelar');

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
            entidadId: cita.id,
            asunto: `cita #${cita.folio}`,
            fecha: ahora,
          });

          return { cita: actualizada, horasCancelacion: negocio.horasCancelacion };
        });

        return mapCitaPublica(resultado.cita, resultado.horasCancelacion, ahora);
      });
    },

    async reprogramar(token: string, datos: Validado<typeof esquemaReprogramar>): Promise<CitaPublica> {
      return conReintentos(async () => {
        const ahora = reloj();
        const tokenHash = hashToken(token);

        const [negocio, citaOriginal] = await Promise.all([
          obtenerNegocio(prisma),
          prisma.cita.findUnique({ where: { tokenHash } }),
        ]);
        if (!citaOriginal) throw noEncontrado('Cita no encontrada');

        verificarModificableEnLinea(citaOriginal, negocio.horasCancelacion, ahora, 'reprogramar');

        const duracionMin = duracionCitaMin(citaOriginal);
        const inicio = new Date(datos.inicio);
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
          duracionMin,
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
            const resultado = await prisma.$transaction(async (tx) => {
              const citaId = await bloquearCitaPorToken(tx, tokenHash);
              if (!citaId) throw noEncontrado('Cita no encontrada');

              const negocioActual = await obtenerNegocio(tx);
              const actual = await tx.cita.findUnique({ where: { id: citaId } });
              if (!actual) throw noEncontrado('Cita no encontrada');

              verificarModificableEnLinea(actual, negocioActual.horasCancelacion, ahora, 'reprogramar');

              await bloquearAgendaProfesionales(tx, [actual.profesionalId, candidatoId]);

              const duracionActualMs = actual.fin.getTime() - actual.inicio.getTime();
              const duracionActualMin = duracionCitaMin(actual);
              const estadoHueco = await comprobarHuecoConCandado(tx, {
                negocio: negocioActual,
                ahora,
                servicioId: actual.servicioId,
                profesionalId: candidatoId,
                profesionalElegido: datos.profesionalId !== null,
                inicio,
                duracionMin: duracionActualMin,
              });
              if (estadoHueco === 'bloqueo_global') {
                throw conflicto('HUECO_OCUPADO', 'Ese horario ya no está disponible');
              }
              if (estadoHueco === 'otro') return null;

              const fin = new Date(inicio.getTime() + duracionActualMs);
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
                entidadId: cita.id,
                asunto: `cita #${cita.folio}`,
                fecha: ahora,
              });

              return { cita, horasCancelacion: negocioActual.horasCancelacion };
            });

            if (!resultado) continue;
            return mapCitaPublica(resultado.cita, resultado.horasCancelacion, ahora);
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
