// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { diaSemana, fechaEnZona, instanteLocal, limitesDelDia, sumarDias } from './fechas.ts';
import type { FechaLocal } from './fechas.ts';

export interface Intervalo {
  inicio: Date;
  fin: Date;
}

export interface TramoHorario {
  diaSemana: number;
  inicioMin: number;
  finMin: number;
}

export interface AgendaProfesional {
  id: string;
  horarios: readonly TramoHorario[];
  /** Citas activas y bloqueos propios. */
  ocupado: readonly Intervalo[];
}

export interface OpcionesHuecos {
  ahora: Date;
  zona: string;
  desde: FechaLocal;
  dias: number;
  duracionMin: number;
  intervaloMin: number;
  antelacionMinimaMin: number;
  diasMaximos: number;
  profesionales: readonly AgendaProfesional[];
  /** Cierres de todo el negocio. */
  cierres: readonly Intervalo[];
}

export interface Hueco {
  inicio: Date;
  profesionalIds: string[];
}

export interface DiaConHuecos {
  fecha: FechaLocal;
  huecos: Hueco[];
}

/** Se pisan si comparten algún instante. Tocarse por el borde no cuenta: [inicio, fin). */
export function seSolapan(a: Intervalo, b: Intervalo): boolean {
  return a.inicio < b.fin && b.inicio < a.fin;
}

/**
 * Huecos en los que cabe la cita completa, día por día.
 *
 * Es una función pura (recibe la hora actual y no consulta nada) y la usan tanto el servidor como la
 * demo del navegador. Cada tramo de trabajo empieza a contar desde su propia hora de inicio.
 */
export function calcularHuecos(o: OpcionesHuecos): DiaConHuecos[] {
  if (o.intervaloMin <= 0 || o.duracionMin <= 0) return [];
  const primero = new Date(o.ahora.getTime() + o.antelacionMinimaMin * 60_000);
  const hoy = fechaEnZona(o.ahora, o.zona);
  const ultimaFecha = sumarDias(hoy, o.diasMaximos);
  const salida: DiaConHuecos[] = [];

  for (let i = 0; i < o.dias; i += 1) {
    const fecha = sumarDias(o.desde, i);
    const porInicio = new Map<number, string[]>();
    if (fecha >= hoy && fecha <= ultimaFecha) {
      const dia = limitesDelDia(fecha, o.zona);
      const cierres = o.cierres.filter((c) => seSolapan(c, dia));
      const semana = diaSemana(fecha);
      for (const profesional of o.profesionales) {
        const ocupado = [...cierres, ...profesional.ocupado.filter((x) => seSolapan(x, dia))];
        for (const tramo of profesional.horarios) {
          if (tramo.diaSemana !== semana) continue;
          const finTramo = instanteLocal(fecha, tramo.finMin, o.zona);
          if (!finTramo) continue;
          for (let m = tramo.inicioMin; m + o.duracionMin <= tramo.finMin; m += o.intervaloMin) {
            const inicio = instanteLocal(fecha, m, o.zona);
            if (!inicio || inicio < primero) continue;
            const cita = { inicio, fin: new Date(inicio.getTime() + o.duracionMin * 60_000) };
            if (cita.fin > finTramo || ocupado.some((x) => seSolapan(x, cita))) continue;
            const ids = porInicio.get(inicio.getTime()) ?? [];
            if (!ids.includes(profesional.id)) ids.push(profesional.id);
            porInicio.set(inicio.getTime(), ids);
          }
        }
      }
    }
    salida.push({
      fecha,
      huecos: [...porInicio]
        .sort(([a], [b]) => a - b)
        .map(([t, profesionalIds]) => ({ inicio: new Date(t), profesionalIds })),
    });
  }
  return salida;
}

/**
 * Elige profesional cuando el cliente no tiene preferencia: el que menos citas tiene ese día, para
 * repartir el trabajo. Con empate, el primero en el orden recibido.
 */
export function elegirProfesional(ids: readonly string[], citasDelDia: ReadonlyMap<string, number>): string | null {
  let mejor: string | null = null;
  for (const id of ids) {
    if (mejor === null || (citasDelDia.get(id) ?? 0) < (citasDelDia.get(mejor) ?? 0)) mejor = id;
  }
  return mejor;
}
