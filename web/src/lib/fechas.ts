// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { FechaLocal } from '@agenda/compartido';

export type FranjaHoraria = 'manana' | 'tarde' | 'noche';

const CIUDADES_ZONA: Readonly<Record<string, string>> = {
  'America/Merida': 'Mérida',
  'America/Mexico_City': 'Ciudad de México',
  'America/Cancun': 'Cancún',
  'America/Monterrey': 'Monterrey',
  'America/Tijuana': 'Tijuana',
  'America/Chihuahua': 'Chihuahua',
  'America/Mazatlan': 'Mazatlán',
  'America/Hermosillo': 'Hermosillo',
  'America/Bogota': 'Bogotá',
  'America/Lima': 'Lima',
  'America/Argentina/Buenos_Aires': 'Buenos Aires',
  'America/Santiago': 'Santiago',
  'America/New_York': 'Nueva York',
  'America/Los_Angeles': 'Los Ángeles',
  'America/Chicago': 'Chicago',
  'Europe/Madrid': 'Madrid',
  'Asia/Tokyo': 'Tokio',
};

export function capitalizarPrimera(texto: string): string {
  if (!texto) return texto;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Nombre legible de la ciudad a partir de una zona horaria IANA (ej. «America/Merida» → «Mérida»). */
export function ciudadDeZona(zona: string): string {
  const conocida = CIUDADES_ZONA[zona];
  if (conocida) return conocida;
  const segmento = zona.split('/').at(-1);
  return segmento ? segmento.replace(/_/g, ' ') : zona;
}

export function esFechaValida(texto: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (anio < 1900 || anio > 2099 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Día del calendario (AAAA-MM-DD) de un instante en la zona del negocio, sin depender de luxon. */
export function fechaEnZonaLocal(instante: string | Date, zona: string): FechaLocal {
  const fecha = typeof instante === 'string' ? new Date(instante) : instante;
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const anio = partes.find((p) => p.type === 'year')?.value ?? '1970';
  const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
  const dia = partes.find((p) => p.type === 'day')?.value ?? '01';
  return `${anio}-${mes}-${dia}`;
}

export function hoyEnZona(zona: string, ahora: Date = new Date()): FechaLocal {
  return fechaEnZonaLocal(ahora, zona);
}

export function sumarDiasLocal(fecha: FechaLocal, dias: number): FechaLocal {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const dt = new Date(Date.UTC(anio ?? 1970, (mes ?? 1) - 1, (dia ?? 1) + dias));
  return dt.toISOString().slice(0, 10);
}

/** 1 = lunes … 7 = domingo. */
export function diaSemanaLocal(fecha: FechaLocal): number {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const d = new Date(Date.UTC(anio ?? 1970, (mes ?? 1) - 1, dia ?? 1)).getUTCDay();
  return d === 0 ? 7 : d;
}

/** «martes, 5 de enero» en la zona del negocio. */
export function formatearDia(instante: string | Date, zona: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: zona,
  }).format(new Date(instante));
}

/** «10:30» en formato de 24 horas en la zona del negocio. */
export function formatearHora(instante: string | Date, zona: string): string {
  const texto = new Intl.DateTimeFormat('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zona,
  }).format(new Date(instante));
  return texto.startsWith('24:') ? `00:${texto.slice(3)}` : texto;
}

/** Minutos desde medianoche (0..1439) de un instante en la zona horaria del negocio. */
export function minutosEnZona(instante: string | Date, zona: string): number {
  const texto = formatearHora(instante, zona);
  const partes = texto.split(':');
  const horas = Number(partes[0] ?? 0);
  const minutos = Number(partes[1] ?? 0);
  return (horas === 24 ? 0 : horas) * 60 + minutos;
}

export function franjaDelDia(minutos: number): FranjaHoraria {
  if (minutos < 720) return 'manana';
  if (minutos < 1080) return 'tarde';
  return 'noche';
}

export const NOMBRE_FRANJA: Readonly<Record<FranjaHoraria, string>> = {
  manana: 'Mañana',
  tarde: 'Tarde',
  noche: 'Noche',
};

/**
 * Una fecha calendario AAAA-MM-DD se formatea al mediodía UTC para evitar desvíos de día
 * sin importar la zona horaria del dispositivo.
 */
function fechaCalendarioUtc(fecha: FechaLocal): Date {
  return new Date(`${fecha}T12:00:00Z`);
}

/** «martes, 5 de enero» para una fecha calendario AAAA-MM-DD. */
export function formatearDiaLocal(fecha: FechaLocal): string {
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(fechaCalendarioUtc(fecha));
}

export function formatearDiaCorto(fecha: FechaLocal): { semana: string; numero: string; mes: string } {
  const d = fechaCalendarioUtc(fecha);
  const semana = new Intl.DateTimeFormat('es-MX', { weekday: 'short', timeZone: 'UTC' })
    .format(d)
    .replace('.', '');
  const numero = new Intl.DateTimeFormat('es-MX', { day: 'numeric', timeZone: 'UTC' }).format(d);
  const mes = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' })
    .format(d)
    .replace('.', '');
  return { semana, numero, mes };
}

/** «sáb 26 dic» */
export function formatearFechaCorta(fecha: FechaLocal): string {
  const { semana, numero, mes } = formatearDiaCorto(fecha);
  return `${semana} ${numero} ${mes}`;
}

/** «27 nov» */
export function formatearDiaMesCorto(fecha: FechaLocal): string {
  const { numero, mes } = formatearDiaCorto(fecha);
  return `${numero} ${mes}`;
}

export function formatearFechaHora(instante: string | Date, zona: string): string {
  return `${formatearDia(instante, zona)} · ${formatearHora(instante, zona)}`;
}

/** «5 ene 2026 · 10:30» en la zona del negocio (incluye el año). */
export function formatearFechaHoraConAnio(instante: string | Date, zona: string): string {
  const fecha = new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: zona,
  })
    .format(new Date(instante))
    .replace(/\./g, '');
  return `${fecha} · ${formatearHora(instante, zona)}`;
}

export function formatearRangoHoras(inicio: string | Date, fin: string | Date, zona: string): string {
  return `${formatearHora(inicio, zona)} – ${formatearHora(fin, zona)}`;
}

export function formatearFechaYAnio(instante: string | Date, zona: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: zona,
  }).format(new Date(instante));
}

export function lunesDeSemana(fecha: FechaLocal): FechaLocal {
  const dia = diaSemanaLocal(fecha);
  return sumarDiasLocal(fecha, -(dia - 1));
}

export function primerDiaMes(fecha: FechaLocal): FechaLocal {
  return `${fecha.slice(0, 7)}-01`;
}

export function mesAnterior(fecha: FechaLocal): { desde: FechaLocal; hasta: FechaLocal } {
  const primeroActual = primerDiaMes(fecha);
  const ultimoAnterior = sumarDiasLocal(primeroActual, -1);
  return { desde: primerDiaMes(ultimoAnterior), hasta: ultimoAnterior };
}

export function descargarArchivo(nombre: string, contenido: string, tipoMime: string): void {
  const blob = new Blob([contenido], { type: tipoMime });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}
