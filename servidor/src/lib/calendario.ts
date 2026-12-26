// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { EstadoCita } from '@agenda/compartido';

export interface DatosCalendario {
  folio: number;
  estado: EstadoCita;
  inicio: Date;
  fin: Date;
  creadaEn: Date;
  servicioNombre: string;
  profesionalNombre: string;
  negocioNombre: string;
  negocioDireccion: string;
}

function formatoUtcIcs(fecha: Date): string {
  const iso = fecha.toISOString();
  // YYYY-MM-DDTHH:mm:ss.sssZ -> YYYYMMDDTHHMMSSZ
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

/** Escapado de texto según RFC 5545 sección 3.3.11. */
export function escaparTextoIcs(texto: string): string {
  return texto
    .replaceAll('\\', '\\\\')
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .replaceAll('\n', '\\n')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,');
}

/**
 * Pliega una línea a un máximo de 75 octetos UTF-8 según RFC 5545 sección 3.1,
 * sin partir caracteres multibyte y continuando con CRLF + espacio.
 */
export function plegarLineaIcs(linea: string): string {
  const MAX_OCTETOS = 75;
  if (Buffer.byteLength(linea, 'utf8') <= MAX_OCTETOS) return linea;

  const partes: string[] = [];
  let actual = '';
  let octetos = 0;

  for (const ch of linea) {
    const tam = Buffer.byteLength(ch, 'utf8');
    // Las líneas de continuación llevan un espacio inicial (1 octeto), así que admiten 74 octetos de contenido.
    const limite = partes.length === 0 ? MAX_OCTETOS : MAX_OCTETOS - 1;
    if (octetos + tam > limite && actual.length > 0) {
      partes.push(actual);
      actual = ch;
      octetos = tam;
    } else {
      actual += ch;
      octetos += tam;
    }
  }
  if (actual.length > 0) partes.push(actual);
  return partes.join('\r\n ');
}

export function generarCalendarioIcs(datos: DatosCalendario, ahora: Date): string {
  const descripcion = [
    `Folio: #${datos.folio}`,
    `Servicio: ${datos.servicioNombre}`,
    `Profesional: ${datos.profesionalNombre}`,
    `Negocio: ${datos.negocioNombre}`,
  ].join('\n');

  const estadoIcs = datos.estado === 'CANCELADA' ? 'CANCELLED' : 'CONFIRMED';

  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Agenda Citas//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:cita-${datos.folio}@agenda-citas`,
    `DTSTAMP:${formatoUtcIcs(ahora)}`,
    `DTSTART:${formatoUtcIcs(datos.inicio)}`,
    `DTEND:${formatoUtcIcs(datos.fin)}`,
    `SUMMARY:${escaparTextoIcs(`${datos.servicioNombre} - ${datos.negocioNombre}`)}`,
    `DESCRIPTION:${escaparTextoIcs(descripcion)}`,
    ...(datos.negocioDireccion ? [`LOCATION:${escaparTextoIcs(datos.negocioDireccion)}`] : []),
    `STATUS:${estadoIcs}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lineas.map(plegarLineaIcs).join('\r\n')}\r\n`;
}
