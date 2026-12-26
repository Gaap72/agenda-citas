import type { EstadoCita, NegocioPublico, ProfesionalBreve } from '@agenda/compartido';

const codificador = new TextEncoder();

export interface DatosCalendarioIcs {
  cita: {
    id: string;
    folio: number;
    estado: EstadoCita;
    inicio: string;
    fin: string;
    nombreReserva: string;
    notas: string;
  };
  servicio: { nombre: string };
  profesional: ProfesionalBreve;
  negocio: Pick<NegocioPublico, 'nombre' | 'direccion' | 'telefono'>;
  ahora: Date;
}

/** Escapa caracteres reservados por RFC 5545 (sección 3.3.11) para propiedades TEXT. */
export function escaparTextoIcs(texto: string): string {
  return texto
    .replaceAll('\\', '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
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

/** Genera un archivo .ics válido (RFC 5545) con saltos CRLF y horas en UTC. */
export function generarCalendarioIcs({ cita, servicio, profesional, negocio, ahora }: DatosCalendarioIcs): string {
  const lineasDescripcion = [
    `Folio: #${cita.folio}`,
    `Servicio: ${servicio.nombre}`,
    `Profesional: ${profesional.nombre}`,
    `Reservado por: ${cita.nombreReserva}`,
    `Teléfono del negocio: ${negocio.telefono}`,
  ];
  if (cita.notas) lineasDescripcion.push(`Notas: ${cita.notas}`);

  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Agenda Citas//Demo//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:cita-${cita.id}@agenda-citas.example`,
    `DTSTAMP:${fechaIcsUtc(ahora)}`,
    `DTSTART:${fechaIcsUtc(cita.inicio)}`,
    `DTEND:${fechaIcsUtc(cita.fin)}`,
    `SUMMARY:${escaparTextoIcs(`${servicio.nombre} — ${negocio.nombre}`)}`,
    ...(negocio.direccion ? [`LOCATION:${escaparTextoIcs(negocio.direccion)}`] : []),
    `DESCRIPTION:${escaparTextoIcs(lineasDescripcion.join('\n'))}`,
    `STATUS:${cita.estado === 'CANCELADA' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lineas.map(doblarLinea).join('\r\n')}\r\n`;
}
