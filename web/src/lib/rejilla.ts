// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Bloqueo, CitaPanel, FechaLocal, ProfesionalPanel, TramoHorario } from '@agenda/compartido';
import { fechaEnZona, limitesDelDia, minutosAHora } from '@agenda/compartido';
import { diaSemanaLocal, minutosEnZona } from './fechas.ts';

export interface CitaEnRejilla {
  cita: CitaPanel;
  inicioMin: number;
  finMin: number;
  topPorc: number;
  altoPorc: number;
  columna: number;
  totalColumnas: number;
}

export interface BloqueoEnRejilla {
  bloqueo: Bloqueo;
  inicioMin: number;
  finMin: number;
  topPorc: number;
  altoPorc: number;
}

export interface FranjaFueraHorario {
  inicioMin: number;
  finMin: number;
  topPorc: number;
  altoPorc: number;
}

export interface TramoLibreEnRejilla {
  inicioMin: number;
  finMin: number;
  topPorc: number;
  altoPorc: number;
}

/** Convierte un instante a minutos relativos al día local (0..1440), recortando si cruza medianoche. */
function minutosEnDia(instanteIso: string, fecha: FechaLocal, zona: string): number {
  const instante = new Date(instanteIso);
  const { inicio, fin } = limitesDelDia(fecha, zona);
  if (instante <= inicio) return 0;
  if (instante >= fin) return 1440;
  return minutosEnZona(instante, zona);
}

function porcentaje(valor: number, inicioMin: number, finMin: number): number {
  const total = finMin - inicioMin;
  if (total <= 0) return 0;
  return ((valor - inicioMin) / total) * 100;
}

function fusionarIntervalos(intervalos: readonly { inicio: number; fin: number }[]): { inicio: number; fin: number }[] {
  const ordenados = intervalos
    .filter((i) => i.fin > i.inicio)
    .sort((a, b) => a.inicio - b.inicio || a.fin - b.fin);
  const fusionados: { inicio: number; fin: number }[] = [];
  for (const actual of ordenados) {
    const ultimo = fusionados.at(-1);
    if (ultimo && actual.inicio <= ultimo.fin) {
      ultimo.fin = Math.max(ultimo.fin, actual.fin);
    } else {
      fusionados.push({ inicio: actual.inicio, fin: actual.fin });
    }
  }
  return fusionados;
}

/**
 * Calcula las horas de inicio y fin de la rejilla (en múltiplos de 60 min) para abarcar
 * los horarios laborales, las citas (incluyendo las que cruzan medianoche) y bloqueos parciales.
 */
export function calcularLimitesRejilla(
  citas: readonly CitaPanel[],
  horarios: readonly TramoHorario[],
  zona: string,
  bloqueos: readonly Bloqueo[] = [],
  fechasVisibles?: readonly FechaLocal[],
): { inicioMin: number; finMin: number } {
  let minInicio = 8 * 60;
  let maxFin = 20 * 60;

  for (const tramo of horarios) {
    if (tramo.inicioMin < minInicio) minInicio = tramo.inicioMin;
    if (tramo.finMin > maxFin) maxFin = tramo.finMin;
  }

  const incluirIntervaloEnDia = (inicioIso: string, finIso: string, fecha: FechaLocal, omitirDiaCompleto: boolean) => {
    const { inicio: inicioDia, fin: finDia } = limitesDelDia(fecha, zona);
    const iniInst = new Date(inicioIso);
    const finInst = new Date(finIso);
    if (finInst <= inicioDia || iniInst >= finDia) return;
    const ini = minutosEnDia(inicioIso, fecha, zona);
    const fin = minutosEnDia(finIso, fecha, zona);
    if (fin <= ini) return;
    // Un cierre de día completo llena el horario visible sin estirar la rejilla a 24 h.
    if (omitirDiaCompleto && ini === 0 && fin === 1440) return;
    if (ini < minInicio) minInicio = ini;
    if (fin > maxFin) maxFin = fin;
  };

  if (fechasVisibles && fechasVisibles.length > 0) {
    for (const fecha of fechasVisibles) {
      for (const cita of citas) incluirIntervaloEnDia(cita.inicio, cita.fin, fecha, false);
      for (const bloqueo of bloqueos) incluirIntervaloEnDia(bloqueo.inicio, bloqueo.fin, fecha, true);
    }
  } else {
    for (const cita of citas) {
      const fechaIni = fechaEnZona(new Date(cita.inicio), zona);
      incluirIntervaloEnDia(cita.inicio, cita.fin, fechaIni, false);
    }
    for (const bloqueo of bloqueos) {
      const fechaIni = fechaEnZona(new Date(bloqueo.inicio), zona);
      incluirIntervaloEnDia(bloqueo.inicio, bloqueo.fin, fechaIni, true);
    }
  }

  const inicioRedondeado = Math.max(0, Math.floor(minInicio / 60) * 60);
  const finRedondeado = Math.min(1440, Math.ceil(maxFin / 60) * 60);
  return {
    inicioMin: inicioRedondeado,
    finMin: Math.max(inicioRedondeado + 60, finRedondeado),
  };
}

/**
 * Coloca citas de un día en la rejilla vertical con soporte para empalmes en columnas paralelas.
 * Función pura independiente del DOM.
 */
export function colocarEnRejilla(
  citas: readonly CitaPanel[],
  fecha: FechaLocal,
  zona: string,
  inicioMin: number,
  finMin: number,
): CitaEnRejilla[] {
  const { inicio: inicioDia, fin: finDia } = limitesDelDia(fecha, zona);
  const elementos: { cita: CitaPanel; inicio: number; fin: number }[] = [];

  for (const cita of citas) {
    const iniInst = new Date(cita.inicio);
    const finInst = new Date(cita.fin);
    if (finInst <= inicioDia || iniInst >= finDia) continue;
    const ini = Math.max(inicioMin, minutosEnDia(cita.inicio, fecha, zona));
    const fin = Math.min(finMin, minutosEnDia(cita.fin, fecha, zona));
    if (fin <= ini) continue;
    elementos.push({ cita, inicio: ini, fin });
  }

  elementos.sort((a, b) => a.inicio - b.inicio || b.fin - a.fin || a.cita.folio - b.cita.folio);

  const resultado: CitaEnRejilla[] = [];
  let indice = 0;
  while (indice < elementos.length) {
    const grupo: typeof elementos = [elementos[indice]!];
    let finGrupo = elementos[indice]!.fin;
    indice += 1;
    while (indice < elementos.length && elementos[indice]!.inicio < finGrupo) {
      grupo.push(elementos[indice]!);
      if (elementos[indice]!.fin > finGrupo) finGrupo = elementos[indice]!.fin;
      indice += 1;
    }

    const finPorColumna: number[] = [];
    const asignadas: { item: (typeof elementos)[number]; columna: number }[] = [];
    for (const item of grupo) {
      let col = finPorColumna.findIndex((finCol) => finCol <= item.inicio);
      if (col === -1) {
        col = finPorColumna.length;
        finPorColumna.push(item.fin);
      } else {
        finPorColumna[col] = item.fin;
      }
      asignadas.push({ item, columna: col });
    }

    const totalColumnas = finPorColumna.length;
    const rango = finMin - inicioMin;
    for (const { item, columna } of asignadas) {
      const topPorc = porcentaje(item.inicio, inicioMin, finMin);
      const duracionVisible = Math.max(item.fin - item.inicio, 15);
      const altoPorc = Math.min(100 - topPorc, (duracionVisible / rango) * 100);
      resultado.push({
        cita: item.cita,
        inicioMin: item.inicio,
        finMin: item.fin,
        topPorc,
        altoPorc,
        columna,
        totalColumnas,
      });
    }
  }

  return resultado;
}

export function colocarBloqueosEnRejilla(
  bloqueos: readonly Bloqueo[],
  fecha: FechaLocal,
  zona: string,
  inicioMin: number,
  finMin: number,
): BloqueoEnRejilla[] {
  const { inicio: inicioDia, fin: finDia } = limitesDelDia(fecha, zona);
  const rango = finMin - inicioMin;
  const salida: BloqueoEnRejilla[] = [];

  for (const bloqueo of bloqueos) {
    const iniInst = new Date(bloqueo.inicio);
    const finInst = new Date(bloqueo.fin);
    if (finInst <= inicioDia || iniInst >= finDia) continue;
    const ini = Math.max(inicioMin, minutosEnDia(bloqueo.inicio, fecha, zona));
    const fin = Math.min(finMin, minutosEnDia(bloqueo.fin, fecha, zona));
    if (fin <= ini) continue;
    const topPorc = porcentaje(ini, inicioMin, finMin);
    const altoPorc = ((fin - ini) / rango) * 100;
    salida.push({ bloqueo, inicioMin: ini, finMin: fin, topPorc, altoPorc });
  }

  return salida;
}

/** Devuelve los intervalos sombreados donde el profesional no trabaja ese día. */
export function tramosFueraDeHorario(
  horarios: readonly TramoHorario[],
  diaSemanaNum: number,
  inicioMin: number,
  finMin: number,
): FranjaFueraHorario[] {
  const rango = finMin - inicioMin;
  if (rango <= 0) return [];

  const fusionados = fusionarIntervalos(
    horarios
      .filter((t) => t.diaSemana === diaSemanaNum)
      .map((t) => ({ inicio: Math.max(inicioMin, t.inicioMin), fin: Math.min(finMin, t.finMin) })),
  );

  const fuera: FranjaFueraHorario[] = [];
  let cursor = inicioMin;
  for (const tramo of fusionados) {
    if (tramo.inicio > cursor) {
      fuera.push({
        inicioMin: cursor,
        finMin: tramo.inicio,
        topPorc: porcentaje(cursor, inicioMin, finMin),
        altoPorc: ((tramo.inicio - cursor) / rango) * 100,
      });
    }
    cursor = Math.max(cursor, tramo.fin);
  }
  if (cursor < finMin) {
    fuera.push({
      inicioMin: cursor,
      finMin,
      topPorc: porcentaje(cursor, inicioMin, finMin),
      altoPorc: ((finMin - cursor) / rango) * 100,
    });
  }
  return fuera;
}

/**
 * Calcula los tramos libres reales de un profesional en un día (dentro de su horario laboral
 * y sin citas activas ni bloqueos), divididos en bloques manejables cuya hora inicial es
 * exactamente donde empieza el espacio disponible.
 */
export function tramosLibresEnRejilla(
  horarios: readonly TramoHorario[],
  diaSemanaNum: number,
  citas: readonly CitaPanel[],
  bloqueos: readonly Bloqueo[],
  fecha: FechaLocal,
  zona: string,
  inicioMin: number,
  finMin: number,
): TramoLibreEnRejilla[] {
  const rango = finMin - inicioMin;
  if (rango <= 0) return [];

  const laborales = fusionarIntervalos(
    horarios
      .filter((t) => t.diaSemana === diaSemanaNum)
      .map((t) => ({ inicio: Math.max(inicioMin, t.inicioMin), fin: Math.min(finMin, t.finMin) })),
  );
  if (laborales.length === 0) return [];

  const { inicio: inicioDia, fin: finDia } = limitesDelDia(fecha, zona);
  const ocupadosCrudos: { inicio: number; fin: number }[] = [];

  for (const cita of citas) {
    if (cita.estado === 'CANCELADA') continue;
    const iniInst = new Date(cita.inicio);
    const finInst = new Date(cita.fin);
    if (finInst <= inicioDia || iniInst >= finDia) continue;
    ocupadosCrudos.push({
      inicio: Math.max(inicioMin, minutosEnDia(cita.inicio, fecha, zona)),
      fin: Math.min(finMin, minutosEnDia(cita.fin, fecha, zona)),
    });
  }

  for (const bloqueo of bloqueos) {
    const iniInst = new Date(bloqueo.inicio);
    const finInst = new Date(bloqueo.fin);
    if (finInst <= inicioDia || iniInst >= finDia) continue;
    ocupadosCrudos.push({
      inicio: Math.max(inicioMin, minutosEnDia(bloqueo.inicio, fecha, zona)),
      fin: Math.min(finMin, minutosEnDia(bloqueo.fin, fecha, zona)),
    });
  }

  const ocupados = fusionarIntervalos(ocupadosCrudos);

  // Restamos cada intervalo ocupado de los tramos laborales.
  const libres: { inicio: number; fin: number }[] = [];
  for (const tramo of laborales) {
    let cursor = tramo.inicio;
    for (const o of ocupados) {
      if (o.fin <= cursor) continue;
      if (o.inicio >= tramo.fin) break;
      if (o.inicio > cursor) {
        libres.push({ inicio: cursor, fin: o.inicio });
      }
      cursor = Math.max(cursor, o.fin);
    }
    if (cursor < tramo.fin) {
      libres.push({ inicio: cursor, fin: tramo.fin });
    }
  }

  // Dividimos tramos largos en cortes de hora entera (conservando siempre el inicio exacto del hueco).
  const salida: TramoLibreEnRejilla[] = [];
  for (const hueco of libres) {
    if (hueco.fin - hueco.inicio < 5) continue;
    let cursor = hueco.inicio;
    while (cursor < hueco.fin) {
      const siguienteHora = Math.floor(cursor / 60) * 60 + 60;
      const corte =
        siguienteHora < hueco.fin && siguienteHora - cursor >= 15 && hueco.fin - siguienteHora >= 15
          ? siguienteHora
          : Math.min(hueco.fin, siguienteHora + 60 < hueco.fin ? siguienteHora + 60 : hueco.fin);
      const finSeg = Math.min(hueco.fin, corte > cursor ? corte : hueco.fin);
      salida.push({
        inicioMin: cursor,
        finMin: finSeg,
        topPorc: porcentaje(cursor, inicioMin, finMin),
        altoPorc: ((finSeg - cursor) / rango) * 100,
      });
      cursor = finSeg;
    }
  }

  return salida;
}

/**
 * Propone la hora inicial al abrir «Nueva cita»: el siguiente cuarto de hora si la fecha es hoy,
 * o la primera hora de trabajo de esa fecha (o del horario general) si es otro día.
 */
export function horaInicialNuevaCita(
  fecha: FechaLocal,
  hoy: FechaLocal,
  ahora: Date,
  zona: string,
  profesionales: readonly ProfesionalPanel[],
): string {
  if (fecha === hoy) {
    const minAhora = minutosEnZona(ahora, zona);
    const siguienteCuarto = Math.min(23 * 60 + 45, Math.ceil((minAhora + 1) / 15) * 15);
    return minutosAHora(siguienteCuarto);
  }
  const dia = diaSemanaLocal(fecha);
  const iniciosDia = profesionales.flatMap((p) =>
    p.horarios.filter((h) => h.diaSemana === dia).map((h) => h.inicioMin),
  );
  if (iniciosDia.length > 0) {
    return minutosAHora(Math.min(...iniciosDia));
  }
  const iniciosTodos = profesionales.flatMap((p) => p.horarios.map((h) => h.inicioMin));
  if (iniciosTodos.length > 0) {
    return minutosAHora(Math.min(...iniciosTodos));
  }
  return '09:00';
}

/** Etiqueta legible para un bloqueo en un día concreto («Todo el día» o rango de horas). */
export function etiquetaHorarioBloqueo(bloqueo: Bloqueo, fecha: FechaLocal, zona: string): string {
  const ini = minutosEnDia(bloqueo.inicio, fecha, zona);
  const fin = minutosEnDia(bloqueo.fin, fecha, zona);
  if (ini === 0 && fin === 1440) return 'Todo el día';
  return `${minutosAHora(ini)} – ${minutosAHora(fin)}`;
}
