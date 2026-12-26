// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { DateTime } from 'luxon';

/** Las fechas de calendario viajan como AAAA-MM-DD y los instantes como ISO 8601 en UTC. */
export type FechaLocal = string;

export function esFechaLocal(texto: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) && DateTime.fromISO(texto, { zone: 'utc' }).isValid;
}

export function esZonaValida(zona: string): boolean {
  return DateTime.local({ zone: zona }).isValid;
}

/** Día del calendario del negocio al que pertenece un instante. */
export function fechaEnZona(instante: Date, zona: string): FechaLocal {
  return DateTime.fromJSDate(instante, { zone: zona }).toISODate()!;
}

export function sumarDias(fecha: FechaLocal, dias: number): FechaLocal {
  return DateTime.fromISO(fecha, { zone: 'utc' }).plus({ days: dias }).toISODate()!;
}

/** Primer instante del día y primer instante del siguiente: [inicio, fin). */
export function limitesDelDia(fecha: FechaLocal, zona: string): { inicio: Date; fin: Date } {
  const inicio = DateTime.fromISO(fecha, { zone: zona }).startOf('day');
  return { inicio: inicio.toJSDate(), fin: inicio.plus({ days: 1 }).startOf('day').toJSDate() };
}

/**
 * Instante de una hora de reloj («minutos desde medianoche») en la zona del negocio.
 * Devuelve null si esa hora no existe ese día (salto al horario de verano).
 */
export function instanteLocal(fecha: FechaLocal, minutos: number, zona: string): Date | null {
  const hora = Math.floor(minutos / 60);
  const dia = DateTime.fromISO(fecha, { zone: zona }).startOf('day');
  if (minutos === 1440) return dia.plus({ days: 1 }).startOf('day').toJSDate();
  const local = dia.set({ hour: hora, minute: minutos % 60 });
  return local.hour === hora && local.minute === minutos % 60 ? local.toJSDate() : null;
}

/** 1 = lunes … 7 = domingo. */
export function diaSemana(fecha: FechaLocal): number {
  return DateTime.fromISO(fecha, { zone: 'utc' }).weekday;
}

export function minutosAHora(minutos: number): string {
  return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
}

/** «09:30» → 570. Acepta «24:00» como fin de día. Devuelve null si no es una hora. */
export function horaAMinutos(hora: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hora);
  if (!m) return null;
  const total = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && total <= 1440 ? total : null;
}
