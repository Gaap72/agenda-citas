// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from './generado/prisma/client.ts';

export type Bd = PrismaClient;
export type Tx = Prisma.TransactionClient;

export function crearPrisma(url: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString: url });
  return new PrismaClient({ adapter });
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

/**
 * Extrae el código SQLSTATE de PostgreSQL que llega envuelto por Prisma 7 + @prisma/adapter-pg.
 * El adaptador convierte 40001/40P01 a P2034 y envuelve errores no mapeados (como 23P01) dentro
 * de `meta.driverAdapterError.cause` (o `cause` directo).
 */
export function codigoSql(error: unknown): string | null {
  const visitados = new Set<unknown>();
  const cola: unknown[] = [error];

  while (cola.length > 0) {
    const actual = cola.shift();
    if (!actual || visitados.has(actual)) continue;
    visitados.add(actual);

    if (!esRegistro(actual)) continue;

    for (const clave of ['originalCode', 'code'] as const) {
      const val = actual[clave];
      if (typeof val === 'string' && /^[0-9A-Z]{5}$/.test(val) && !val.startsWith('P')) {
        return val;
      }
    }

    if ('cause' in actual && actual.cause) cola.push(actual.cause);
    if ('meta' in actual && actual.meta) cola.push(actual.meta);
    if ('driverAdapterError' in actual && actual.driverAdapterError) cola.push(actual.driverAdapterError);
  }
  return null;
}

/** Comprueba si el error proviene de la restricción de exclusión `Cita_sin_solapes` (SQLSTATE 23P01). */
export function esErrorSolapeCita(error: unknown): boolean {
  if (codigoSql(error) === '23P01') return true;
  if (error instanceof Error && error.message.includes('Cita_sin_solapes')) return true;
  return false;
}

/** Error transitorio de serialización o interbloqueo (SQLSTATE 40001/40P01 → Prisma P2034). */
export function esErrorConflictoTransaccion(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') return true;
  const sql = codigoSql(error);
  return sql === '40001' || sql === '40P01';
}

/** Violación de índice único (Prisma P2002 / SQLSTATE 23505), opcionalmente sobre un campo concreto. */
export function esErrorUnico(error: unknown, campo?: string): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    if (!campo) return true;
    const meta = esRegistro(error.meta) ? error.meta : null;
    const target = meta?.target;
    if (Array.isArray(target) && target.some((t) => String(t).includes(campo))) return true;
    if (typeof target === 'string' && target.includes(campo)) return true;

    const dae = esRegistro(meta?.driverAdapterError) ? meta.driverAdapterError : null;
    const causa = esRegistro(dae?.cause) ? dae.cause : null;
    const constraint = esRegistro(causa?.constraint) ? causa.constraint : null;
    if (Array.isArray(constraint?.fields) && constraint.fields.some((f) => String(f).includes(campo))) {
      return true;
    }
    if (typeof constraint?.index === 'string' && constraint.index.includes(campo)) return true;
    return error.message.includes(campo);
  }
  return codigoSql(error) === '23505' && (!campo || (error instanceof Error && error.message.includes(campo)));
}

export function esErrorNoEncontradoPrisma(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}

export function esErrorClaveForanea(error: unknown): boolean {
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') ||
    codigoSql(error) === '23503'
  );
}

/** Reintenta una operación hasta `maxIntentos` veces ante interbloqueo (40P01) o conflicto (40001). */
export async function conReintentos<T>(fn: () => Promise<T>, maxIntentos = 3): Promise<T> {
  let ultimoError: unknown;
  for (let intento = 1; intento <= maxIntentos; intento += 1) {
    try {
      return await fn();
    } catch (error) {
      if (!esErrorConflictoTransaccion(error) || intento === maxIntentos) throw error;
      ultimoError = error;
      // Espera breve con un poco de variación para romper la contención entre peticiones simultáneas.
      await new Promise((r) => setTimeout(r, 15 * intento + Math.floor(Math.random() * 20)));
    }
  }
  throw ultimoError;
}
