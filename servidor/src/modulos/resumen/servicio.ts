// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { diaSemana, fechaEnZona, instanteLocal, limitesDelDia, sumarDias } from '@agenda/compartido';
import type { EstadoCita, Resumen, UsuarioSesion, Validado, esquemaRangoCitas } from '@agenda/compartido';
import type { Bd } from '../../bd.ts';
import { noEncontrado } from '../../errores.ts';

interface TramoMs {
  inicio: number;
  fin: number;
}

/** Fusiona intervalos solapados o contiguos para no descontar dos veces el mismo tiempo. */
function unirIntervalos(intervalos: readonly TramoMs[]): TramoMs[] {
  if (intervalos.length === 0) return [];
  const ordenados = [...intervalos].sort((a, b) => a.inicio - b.inicio);
  const unidos: TramoMs[] = [{ ...ordenados[0]! }];
  for (let i = 1; i < ordenados.length; i += 1) {
    const actual = ordenados[i]!;
    const ultimo = unidos[unidos.length - 1]!;
    if (actual.inicio <= ultimo.fin) {
      if (actual.fin > ultimo.fin) ultimo.fin = actual.fin;
    } else {
      unidos.push({ ...actual });
    }
  }
  return unidos;
}

/** Devuelve los milisegundos de `base` que no están cubiertos por ninguno de los `bloqueos`. */
function milisegundosLibres(base: TramoMs, bloqueos: readonly TramoMs[]): number {
  let libres = base.fin - base.inicio;
  if (libres <= 0) return 0;
  for (const b of bloqueos) {
    if (b.fin <= base.inicio) continue;
    if (b.inicio >= base.fin) break;
    const inicioSolape = Math.max(base.inicio, b.inicio);
    const finSolape = Math.min(base.fin, b.fin);
    if (finSolape > inicioSolape) libres -= finSolape - inicioSolape;
  }
  return Math.max(0, libres);
}

function listarFechas(desde: string, hasta: string): string[] {
  const fechas: string[] = [];
  let actual = desde;
  while (actual <= hasta) {
    fechas.push(actual);
    actual = sumarDias(actual, 1);
  }
  return fechas;
}

function resumenVacio(desde: string, hasta: string): Resumen {
  return {
    desde,
    hasta,
    citas: { CONFIRMADA: 0, ATENDIDA: 0, NO_ASISTIO: 0, CANCELADA: 0 },
    ingresosCentavos: 0,
    porCobrarCentavos: 0,
    ocupacion: null,
    tasaAusencias: null,
    porDia: listarFechas(desde, hasta).map((fecha) => ({ fecha, citas: 0 })),
    porServicio: [],
  };
}

export function crearServicioResumen(prisma: Bd) {
  return {
    async calcular(
      usuario: UsuarioSesion,
      rango: Validado<typeof esquemaRangoCitas>,
    ): Promise<Resumen> {
      if (usuario.rol === 'EMPLEADO') {
        if (!usuario.profesionalId) return resumenVacio(rango.desde, rango.hasta);
        if (rango.profesionalId && rango.profesionalId !== usuario.profesionalId) {
          return resumenVacio(rango.desde, rango.hasta);
        }
      }

      const negocio = await prisma.negocio.findUnique({ where: { id: 1 }, select: { zonaHoraria: true } });
      if (!negocio) throw noEncontrado('Configuración del negocio no encontrada');

      const zona = negocio.zonaHoraria;
      const inicioRango = limitesDelDia(rango.desde, zona).inicio;
      const finRango = limitesDelDia(rango.hasta, zona).fin;
      const filtroProfesionalId =
        usuario.rol === 'EMPLEADO' ? usuario.profesionalId! : rango.profesionalId;

      const [citas, bloqueos] = await Promise.all([
        prisma.cita.findMany({
          where: {
            ...(filtroProfesionalId ? { profesionalId: filtroProfesionalId } : {}),
            inicio: { gte: inicioRango, lt: finRango },
          },
          select: {
            estado: true,
            inicio: true,
            fin: true,
            precioCentavos: true,
            profesionalId: true,
            servicioId: true,
            servicio: { select: { nombre: true } },
          },
        }),
        prisma.bloqueo.findMany({
          where: {
            ...(filtroProfesionalId
              ? { OR: [{ profesionalId: null }, { profesionalId: filtroProfesionalId }] }
              : {}),
            inicio: { lt: finRango },
            fin: { gt: inicioRango },
          },
          select: { profesionalId: true, inicio: true, fin: true },
        }),
      ]);

      const profIdsConCitas = [...new Set(citas.filter((c) => c.estado !== 'CANCELADA').map((c) => c.profesionalId))];

      // El denominador incluye a los profesionales activos y a los inactivos que tuvieron citas en el
      // periodo, para que ambos lados de la ocupación correspondan al mismo conjunto de profesionales.
      const profesionales = await prisma.profesional.findMany({
        where: {
          ...(filtroProfesionalId ? { id: filtroProfesionalId } : {}),
          OR: [{ activo: true }, ...(profIdsConCitas.length > 0 ? [{ id: { in: profIdsConCitas } }] : [])],
        },
        select: { id: true, horarios: true },
      });

      const conteoEstados: Record<EstadoCita, number> = {
        CONFIRMADA: 0,
        ATENDIDA: 0,
        NO_ASISTIO: 0,
        CANCELADA: 0,
      };
      const fechas = listarFechas(rango.desde, rango.hasta);
      const citasPorDia = new Map<string, number>(fechas.map((f) => [f, 0]));
      const porServicioMapa = new Map<string, { servicioId: string; nombre: string; citas: number; ingresosCentavos: number }>();

      let ingresosCentavos = 0;
      let porCobrarCentavos = 0;
      let msConCita = 0;

      for (const c of citas) {
        conteoEstados[c.estado] += 1;
        if (c.estado === 'ATENDIDA') ingresosCentavos += c.precioCentavos;
        if (c.estado === 'CONFIRMADA') porCobrarCentavos += c.precioCentavos;

        if (c.estado !== 'CANCELADA') {
          msConCita += Math.max(0, c.fin.getTime() - c.inicio.getTime());

          const dia = fechaEnZona(c.inicio, zona);
          if (citasPorDia.has(dia)) {
            citasPorDia.set(dia, (citasPorDia.get(dia) ?? 0) + 1);
          }

          const entrada = porServicioMapa.get(c.servicioId) ?? {
            servicioId: c.servicioId,
            nombre: c.servicio.nombre,
            citas: 0,
            ingresosCentavos: 0,
          };
          entrada.citas += 1;
          if (c.estado === 'ATENDIDA') entrada.ingresosCentavos += c.precioCentavos;
          porServicioMapa.set(c.servicioId, entrada);
        }
      }

      const cierresGlobales: TramoMs[] = [];
      const bloqueosPorProf = new Map<string, TramoMs[]>();
      for (const b of bloqueos) {
        const tramo = { inicio: b.inicio.getTime(), fin: b.fin.getTime() };
        if (b.profesionalId === null) {
          cierresGlobales.push(tramo);
        } else {
          const lista = bloqueosPorProf.get(b.profesionalId) ?? [];
          lista.push(tramo);
          bloqueosPorProf.set(b.profesionalId, lista);
        }
      }

      let msDisponibles = 0;
      for (const prof of profesionales) {
        const bloqueosUnidos = unirIntervalos([
          ...cierresGlobales,
          ...(bloqueosPorProf.get(prof.id) ?? []),
        ]);
        for (const fecha of fechas) {
          const semana = diaSemana(fecha);
          for (const tramo of prof.horarios) {
            if (tramo.diaSemana !== semana) continue;
            const inicioTramo = instanteLocal(fecha, tramo.inicioMin, zona);
            const finTramo = instanteLocal(fecha, tramo.finMin, zona);
            if (!inicioTramo || !finTramo || finTramo <= inicioTramo) continue;
            msDisponibles += milisegundosLibres(
              { inicio: inicioTramo.getTime(), fin: finTramo.getTime() },
              bloqueosUnidos,
            );
          }
        }
      }

      const cerradas = conteoEstados.ATENDIDA + conteoEstados.NO_ASISTIO;
      const tasaAusencias = cerradas > 0 ? conteoEstados.NO_ASISTIO / cerradas : null;
      const ocupacion = msDisponibles > 0 ? Math.min(1, msConCita / msDisponibles) : null;

      return {
        desde: rango.desde,
        hasta: rango.hasta,
        citas: conteoEstados,
        ingresosCentavos,
        porCobrarCentavos,
        ocupacion,
        tasaAusencias,
        porDia: fechas.map((fecha) => ({ fecha, citas: citasPorDia.get(fecha) ?? 0 })),
        porServicio: [...porServicioMapa.values()].sort(
          (a, b) => b.citas - a.citas || a.nombre.localeCompare(b.nombre, 'es'),
        ),
      };
    },
  };
}
