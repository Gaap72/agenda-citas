// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Accion, EntradaAuditoria } from '@agenda/compartido';

function fraseCita(asunto: string): string {
  const limpio = asunto.trim();
  if (!limpio) return 'una cita';
  if (/^cita\b/i.test(limpio)) return `la ${limpio}`;
  return `la cita ${limpio}`;
}

function fraseBloqueo(asunto: string): string {
  const limpio = asunto.trim();
  if (!limpio) return 'un bloqueo de horario';
  if (/^bloqueo\b/i.test(limpio)) return `el ${limpio}`;
  return `el bloqueo «${limpio}»`;
}

function fraseConComillas(asunto: string, articulo: string, sustantivo: string, generico: string): string {
  const limpio = asunto.trim();
  if (!limpio) return generico;
  return `${articulo} ${sustantivo} «${limpio}»`;
}

/**
 * Mapa exhaustivo por cada valor de ACCIONES: si se añade una nueva acción en el contrato,
 * TypeScript obliga a escribir aquí su frase en español.
 */
const FRASES_ACCION: Readonly<Record<Accion, (actor: string, asunto: string) => string>> = {
  CITA_CREADA: (actor, asunto) => `${actor} creó ${fraseCita(asunto)}.`,
  CITA_REPROGRAMADA: (actor, asunto) => `${actor} reprogramó ${fraseCita(asunto)}.`,
  CITA_CANCELADA: (actor, asunto) => `${actor} canceló ${fraseCita(asunto)}.`,
  CITA_ATENDIDA: (actor, asunto) => `${actor} marcó ${fraseCita(asunto)} como atendida.`,
  CITA_NO_ASISTIO: (actor, asunto) => `${actor} marcó ${fraseCita(asunto)} como no asistió.`,
  CITA_REABIERTA: (actor, asunto) => `${actor} volvió a confirmar ${fraseCita(asunto)}.`,
  CITA_ANOTADA: (actor, asunto) => `${actor} actualizó las notas internas de ${fraseCita(asunto)}.`,
  CLIENTE_EDITADO: (actor, asunto) =>
    `${actor} actualizó la ficha de ${asunto.trim() || 'un cliente'}.`,
  BLOQUEO_CREADO: (actor, asunto) => `${actor} registró ${fraseBloqueo(asunto)}.`,
  BLOQUEO_BORRADO: (actor, asunto) => `${actor} eliminó ${fraseBloqueo(asunto)}.`,
  SERVICIO_CREADO: (actor, asunto) =>
    `${actor} creó ${fraseConComillas(asunto, 'el', 'servicio', 'un servicio')}.`,
  SERVICIO_EDITADO: (actor, asunto) =>
    `${actor} actualizó ${fraseConComillas(asunto, 'el', 'servicio', 'un servicio')}.`,
  PROFESIONAL_CREADO: (actor, asunto) =>
    `${actor} agregó al profesional ${asunto.trim() || 'sin nombre'}.`,
  PROFESIONAL_EDITADO: (actor, asunto) =>
    `${actor} actualizó el perfil de ${asunto.trim() || 'un profesional'}.`,
  NEGOCIO_EDITADO: (actor, asunto) =>
    `${actor} actualizó la configuración${asunto.trim() ? ` de ${asunto.trim()}` : ' del negocio'}.`,
  USUARIO_CREADO: (actor, asunto) =>
    `${actor} creó la cuenta de ${asunto.trim() || 'un usuario'}.`,
  USUARIO_EDITADO: (actor, asunto) =>
    `${actor} actualizó la cuenta de ${asunto.trim() || 'un usuario'}.`,
};

/** Traduce una entrada de auditoría a una frase natural en español con actor, acción y asunto. */
export function describirAuditoria(entrada: EntradaAuditoria): string {
  const actor = entrada.usuario?.trim() || 'El cliente desde su enlace';
  return FRASES_ACCION[entrada.accion](actor, entrada.asunto);
}
