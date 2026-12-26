// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { EstadoCita } from '@agenda/compartido';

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

/** +529991234567 → 999 123 4567. Los de otros países se dejan como están. */
export function formatearTelefono(telefono: string): string {
  const m = /^\+52(\d{3})(\d{3})(\d{4})$/.exec(telefono);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : telefono;
}

export const NOMBRE_ESTADO: Readonly<Record<EstadoCita, string>> = {
  CONFIRMADA: 'Confirmada',
  ATENDIDA: 'Atendida',
  NO_ASISTIO: 'No asistió',
  CANCELADA: 'Cancelada',
};
