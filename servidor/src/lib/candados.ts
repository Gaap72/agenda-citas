// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Tx } from '../bd.ts';

/**
 * Orden único de candados dentro de una transacción para evitar interbloqueos en PostgreSQL:
 *
 * 1. Fila de la cita (`FOR UPDATE`), si la operación modifica una cita existente.
 *    (En reservas nuevas no hay cita previa: la fila del cliente se bloquea antes de la agenda y
 *    ninguna operación toma `FOR UPDATE` sobre `Cliente` después de bloquear la agenda.)
 * 2. Candado global de agenda (espacio 1, clave 0):
 *    - Exclusivo para bloqueos de todo el negocio (`bloquearAgendaGlobal`).
 *    - Compartido para operaciones de uno o más profesionales (`bloquearAgendaProfesionales`).
 * 3. Candados exclusivos de profesional (espacio 2, `hashtext(profesionalId)`), siempre ordenados
 *    por `id` y sin duplicados.
 *
 * Todas las comprobaciones de disponibilidad, bloqueos, estado y relaciones se ejecutan después
 * de adquirir estos candados.
 */
const ESPACIO_GLOBAL = 1;
const CLAVE_GLOBAL = 0;
const ESPACIO_PROFESIONAL = 2;

export async function bloquearCitaPorId(tx: Tx, id: string): Promise<boolean> {
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Cita" WHERE "id" = ${id}::uuid FOR UPDATE
  `;
  return filas.length > 0;
}

export async function bloquearCitaPorToken(tx: Tx, tokenHash: string): Promise<string | null> {
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Cita" WHERE "tokenHash" = ${tokenHash} FOR UPDATE
  `;
  return filas[0]?.id ?? null;
}

export async function bloquearAgendaGlobal(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ESPACIO_GLOBAL}, ${CLAVE_GLOBAL})`;
}

export async function bloquearAgendaProfesionales(tx: Tx, profesionalIds: readonly string[]): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(${ESPACIO_GLOBAL}, ${CLAVE_GLOBAL})`;
  const ordenados = [...new Set(profesionalIds)].sort();
  for (const id of ordenados) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ESPACIO_PROFESIONAL}, hashtext(${id}))`;
  }
}

export async function bloquearProfesional(tx: Tx, id: string): Promise<boolean> {
  await bloquearAgendaProfesionales(tx, [id]);
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Profesional" WHERE "id" = ${id}::uuid FOR UPDATE
  `;
  return filas.length > 0;
}

/**
 * Bloqueo compartido de lectura sobre un servicio (después de los candados de agenda) para
 * serializarse con su desactivación sin competir con otras reservas del mismo servicio.
 */
export async function bloquearServicioLectura(tx: Tx, id: string): Promise<boolean> {
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Servicio" WHERE "id" = ${id}::uuid FOR SHARE
  `;
  return filas.length > 0;
}
