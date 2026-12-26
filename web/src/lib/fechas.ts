import {
  diaSemana,
  fechaEnZona,
  formatearDia,
  formatearHora,
  instanteLocal,
  sumarDias,
} from '@agenda/compartido';
import type { FechaLocal } from '@agenda/compartido';

export type FranjaHoraria = 'manana' | 'tarde' | 'noche';

export function hoyEnZona(zona: string, ahora: Date = new Date()): FechaLocal {
  return fechaEnZona(ahora, zona);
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

/** Convierte una fecha local AAAA-MM-DD a mediodía en la zona del negocio para formatear sin desvío de día. */
function mediodiaLocal(fecha: FechaLocal, zona: string): Date {
  return instanteLocal(fecha, 720, zona) ?? new Date(`${fecha}T12:00:00Z`);
}

export function formatearDiaLocal(fecha: FechaLocal, zona: string): string {
  return formatearDia(mediodiaLocal(fecha, zona), zona);
}

export function formatearDiaCorto(fecha: FechaLocal, zona: string): { semana: string; numero: string; mes: string } {
  const d = mediodiaLocal(fecha, zona);
  const semana = new Intl.DateTimeFormat('es-MX', { weekday: 'short', timeZone: zona })
    .format(d)
    .replace('.', '');
  const numero = new Intl.DateTimeFormat('es-MX', { day: 'numeric', timeZone: zona }).format(d);
  const mes = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: zona }).format(d).replace('.', '');
  return { semana, numero, mes };
}

export function formatearFechaCorta(fecha: FechaLocal, zona: string): string {
  const { semana, numero, mes } = formatearDiaCorto(fecha, zona);
  return `${semana} ${numero} ${mes}`;
}

export function formatearFechaHora(instante: string | Date, zona: string): string {
  return `${formatearDia(instante, zona)} · ${formatearHora(instante, zona)}`;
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
  const dia = diaSemana(fecha);
  return sumarDias(fecha, -(dia - 1));
}

export function primerDiaMes(fecha: FechaLocal): FechaLocal {
  return `${fecha.slice(0, 7)}-01`;
}

export function mesAnterior(fecha: FechaLocal): { desde: FechaLocal; hasta: FechaLocal } {
  const primeroActual = primerDiaMes(fecha);
  const ultimoAnterior = sumarDias(primeroActual, -1);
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
