import type { Bloqueo, CitaPanel, FechaLocal, TramoHorario } from '@agenda/compartido';
import { limitesDelDia } from '@agenda/compartido';
import { minutosEnZona } from './fechas.ts';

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

/**
 * Calcula las horas de inicio y fin de la rejilla (en múltiplos de 60 min) para abarcar
 * tanto los horarios laborales como citas o bloqueos fuera de horario.
 */
export function calcularLimitesRejilla(
  citas: readonly CitaPanel[],
  horarios: readonly TramoHorario[],
  zona: string,
): { inicioMin: number; finMin: number } {
  let minInicio = 8 * 60;
  let maxFin = 20 * 60;

  for (const tramo of horarios) {
    if (tramo.inicioMin < minInicio) minInicio = tramo.inicioMin;
    if (tramo.finMin > maxFin) maxFin = tramo.finMin;
  }

  for (const cita of citas) {
    const ini = minutosEnZona(cita.inicio, zona);
    const fin = minutosEnZona(cita.fin, zona);
    if (ini < minInicio) minInicio = ini;
    if (fin > maxFin) maxFin = fin;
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

  // Agrupamos citas que se tocan en cadena (clústeres de solape) para repartir el ancho.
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

  const activos = horarios
    .filter((t) => t.diaSemana === diaSemanaNum)
    .map((t) => ({ inicio: Math.max(inicioMin, t.inicioMin), fin: Math.min(finMin, t.finMin) }))
    .filter((t) => t.fin > t.inicio)
    .sort((a, b) => a.inicio - b.inicio);

  const fusionados: { inicio: number; fin: number }[] = [];
  for (const tramo of activos) {
    const ultimo = fusionados.at(-1);
    if (ultimo && tramo.inicio <= ultimo.fin) {
      ultimo.fin = Math.max(ultimo.fin, tramo.fin);
    } else {
      fusionados.push({ ...tramo });
    }
  }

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
