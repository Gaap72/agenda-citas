// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { EstadoCita } from './contrato.ts';

const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export function formatearPrecio(centavos: number): string {
  return moneda.format(centavos / 100);
}

export function formatearDuracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** «martes, 5 de enero» en la zona del negocio, no en la del dispositivo. */
export function formatearDia(instante: string | Date, zona: string): string {
  return new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: zona }).format(new Date(instante));
}

/** «10:30» en formato de 24 horas. */
export function formatearHora(instante: string | Date, zona: string): string {
  return new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zona }).format(new Date(instante));
}

export const NOMBRE_ESTADO: Readonly<Record<EstadoCita, string>> = {
  CONFIRMADA: 'Confirmada',
  ATENDIDA: 'Atendida',
  NO_ASISTIO: 'No asistió',
  CANCELADA: 'Cancelada',
};

export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
