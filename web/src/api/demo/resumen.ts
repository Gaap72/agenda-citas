// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { diaSemana, fechaEnZona, instanteLocal, limitesDelDia, sumarDias } from '@agenda/compartido';
import type { Bloqueo, EstadoCita, ProfesionalPanel, Resumen, ServicioPanel } from '@agenda/compartido';

interface IntervaloMs {
  inicio: number;
  fin: number;
}

export interface CitaResumen {
  profesionalId: string;
  servicioId: string;
  inicio: string;
  fin: string;
  precioCentavos: number;
  estado: EstadoCita;
}

export interface DatosResumen {
  desde: string;
  hasta: string;
  zona: string;
  citas: readonly CitaResumen[];
  profesionales: readonly ProfesionalPanel[];
  bloqueos: readonly Bloqueo[];
  servicios: readonly ServicioPanel[];
  /** Presente cuando el resumen se calcula solo para el profesional de un EMPLEADO. */
  profesionalId?: string | null;
}

/** Resta una lista de intervalos (bloqueos/cierres) de un tramo base y devuelve los milisegundos libres. */
function milisegundosTrasRestar(base: IntervaloMs, quitar: readonly IntervaloMs[]): number {
  if (base.fin <= base.inicio) return 0;

  const recortados = quitar
    .map((q) => ({ inicio: Math.max(base.inicio, q.inicio), fin: Math.min(base.fin, q.fin) }))
    .filter((q) => q.fin > q.inicio)
    .sort((a, b) => a.inicio - b.inicio);

  if (recortados.length === 0) return base.fin - base.inicio;

  // Fusiona bloqueos que se pisan para no descontar dos veces el mismo tiempo.
  const fusionados: IntervaloMs[] = [];
  for (const actual of recortados) {
    const ultimo = fusionados[fusionados.length - 1];
    if (ultimo && actual.inicio <= ultimo.fin) {
      ultimo.fin = Math.max(ultimo.fin, actual.fin);
    } else {
      fusionados.push({ ...actual });
    }
  }

  let bloqueadosMs = 0;
  for (const bloque of fusionados) bloqueadosMs += bloque.fin - bloque.inicio;
  return Math.max(0, base.fin - base.inicio - bloqueadosMs);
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

export function calcularResumen(datos: DatosResumen): Resumen {
  const { desde, hasta, zona, bloqueos, servicios, profesionalId } = datos;
  const fechas = listarFechas(desde, hasta);
  const inicioRangoMs = limitesDelDia(desde, zona).inicio.getTime();
  const finRangoMs = limitesDelDia(hasta, zona).fin.getTime();

  const citasEnRango = datos.citas.filter((c) => {
    if (profesionalId !== undefined && c.profesionalId !== profesionalId) return false;
    const inicioMs = Date.parse(c.inicio);
    return inicioMs >= inicioRangoMs && inicioMs < finRangoMs;
  });

  const conteoEstados: Record<EstadoCita, number> = {
    CONFIRMADA: 0,
    ATENDIDA: 0,
    NO_ASISTIO: 0,
    CANCELADA: 0,
  };

  let ingresosCentavos = 0;
  let porCobrarCentavos = 0;
  let msConCita = 0;

  const conteoPorDia = new Map<string, number>(fechas.map((f) => [f, 0]));
  const porServicioMap = new Map<string, { citas: number; ingresosCentavos: number }>();
  const profIdsConCitas = new Set<string>();

  for (const cita of citasEnRango) {
    conteoEstados[cita.estado] += 1;
    if (cita.estado === 'ATENDIDA') ingresosCentavos += cita.precioCentavos;
    if (cita.estado === 'CONFIRMADA') porCobrarCentavos += cita.precioCentavos;

    if (cita.estado !== 'CANCELADA') {
      profIdsConCitas.add(cita.profesionalId);
      const inicioMs = Date.parse(cita.inicio);
      const finMs = Date.parse(cita.fin);
      msConCita += Math.max(0, finMs - inicioMs);

      const fecha = fechaEnZona(new Date(inicioMs), zona);
      if (conteoPorDia.has(fecha)) {
        conteoPorDia.set(fecha, (conteoPorDia.get(fecha) ?? 0) + 1);
      }

      const acumulado = porServicioMap.get(cita.servicioId) ?? { citas: 0, ingresosCentavos: 0 };
      acumulado.citas += 1;
      if (cita.estado === 'ATENDIDA') acumulado.ingresosCentavos += cita.precioCentavos;
      porServicioMap.set(cita.servicioId, acumulado);
    }
  }

  // Incluye profesionales activos y también inactivos que tuvieron citas no canceladas en el periodo.
  const profesionalesConsiderados = datos.profesionales.filter((p) => {
    if (profesionalId !== undefined && p.id !== profesionalId) return false;
    return p.activo || profIdsConCitas.has(p.id);
  });

  const cierresMs: IntervaloMs[] = bloqueos
    .filter((b) => b.profesionalId === null)
    .map((b) => ({ inicio: Date.parse(b.inicio), fin: Date.parse(b.fin) }));

  let msDisponibles = 0;
  for (const profesional of profesionalesConsiderados) {
    const bloqueosPropiosMs: IntervaloMs[] = bloqueos
      .filter((b) => b.profesionalId === profesional.id)
      .map((b) => ({ inicio: Date.parse(b.inicio), fin: Date.parse(b.fin) }));
    const todosBloqueos = [...cierresMs, ...bloqueosPropiosMs];

    for (const fecha of fechas) {
      const dia = diaSemana(fecha);
      for (const tramo of profesional.horarios) {
        if (tramo.diaSemana !== dia) continue;
        const inicioTramo = instanteLocal(fecha, tramo.inicioMin, zona);
        const finTramo = instanteLocal(fecha, tramo.finMin, zona);
        if (!inicioTramo || !finTramo || finTramo <= inicioTramo) continue;
        msDisponibles += milisegundosTrasRestar(
          { inicio: inicioTramo.getTime(), fin: finTramo.getTime() },
          todosBloqueos,
        );
      }
    }
  }

  const ocupacion = msDisponibles > 0 ? Math.min(1, msConCita / msDisponibles) : null;
  const evaluadas = conteoEstados.ATENDIDA + conteoEstados.NO_ASISTIO;
  const tasaAusencias = evaluadas > 0 ? conteoEstados.NO_ASISTIO / evaluadas : null;

  const nombresServicios = new Map(servicios.map((s) => [s.id, s.nombre]));
  const porServicio = [...porServicioMap.entries()]
    .map(([servicioId, datosServicio]) => ({
      servicioId,
      nombre: nombresServicios.get(servicioId) ?? 'Servicio',
      citas: datosServicio.citas,
      ingresosCentavos: datosServicio.ingresosCentavos,
    }))
    .sort((a, b) => b.citas - a.citas || a.nombre.localeCompare(b.nombre, 'es'));

  const porDia = fechas.map((fecha) => ({ fecha, citas: conteoPorDia.get(fecha) ?? 0 }));

  return {
    desde,
    hasta,
    citas: conteoEstados,
    ingresosCentavos,
    porCobrarCentavos,
    ocupacion,
    tasaAusencias,
    porDia,
    porServicio,
  };
}
