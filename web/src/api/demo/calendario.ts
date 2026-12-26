// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { EstadoCita, NegocioPublico, ProfesionalBreve } from '@agenda/compartido';

const codificador = new TextEncoder();

export interface DatosCalendarioIcs {
  cita: {
    id: string;
    folio: number;
    estado: EstadoCita;
    inicio: string;
    fin: string;
  };
  servicio: { nombre: string };
  profesional: ProfesionalBreve;
  negocio: Pick<NegocioPublico, 'nombre' | 'direccion'>;
  ahora: Date;
}

/** Escapa caracteres reservados por RFC 5545 (sección 3.3.11) para propiedades TEXT. */
export function escaparTextoIcs(texto: string): string {
  return texto
    .replaceAll('\\', '\\\\')
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .replaceAll('\n', '\\n')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,');
}

/** Formatea un instante como DATE-TIME en UTC (AAAAMMDDTHHMMSSZ). */
export function fechaIcsUtc(fecha: Date | string): string {
  return new Date(fecha)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Dobla una línea a máximo 75 octetos UTF-8 (RFC 5545 sección 3.1) sin partir caracteres
 * multibyte. Cada continuación inicia con un espacio que cuenta dentro del límite.
 */
export function doblarLinea(linea: string): string {
  const partes: string[] = [];
  let actual = '';
  let bytesActual = 0;

  for (const caracter of linea) {
    const bytesCaracter = codificador.encode(caracter).length;
    if (bytesActual + bytesCaracter > 75 && actual.length > 0) {
      partes.push(actual);
      actual = ` ${caracter}`;
      bytesActual = 1 + bytesCaracter;
    } else {
      actual += caracter;
      bytesActual += bytesCaracter;
    }
  }

  partes.push(actual);
  return partes.join('\r\n');
}

/** Genera un archivo .ics válido (RFC 5545) con el mismo formato que el servidor. */
export function generarCalendarioIcs({ cita, servicio, profesional, negocio, ahora }: DatosCalendarioIcs): string {
  const descripcion = [
    `Folio: #${cita.folio}`,
    `Servicio: ${servicio.nombre}`,
    `Profesional: ${profesional.nombre}`,
    `Negocio: ${negocio.nombre}`,
  ].join('\n');

  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Agenda Citas//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:cita-${cita.folio}@agenda-citas`,
    `DTSTAMP:${fechaIcsUtc(ahora)}`,
    `DTSTART:${fechaIcsUtc(cita.inicio)}`,
    `DTEND:${fechaIcsUtc(cita.fin)}`,
    `SUMMARY:${escaparTextoIcs(`${servicio.nombre} - ${negocio.nombre}`)}`,
    `DESCRIPTION:${escaparTextoIcs(descripcion)}`,
    ...(negocio.direccion ? [`LOCATION:${escaparTextoIcs(negocio.direccion)}`] : []),
    `STATUS:${cita.estado === 'CANCELADA' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lineas.map(doblarLinea).join('\r\n')}\r\n`;
}
