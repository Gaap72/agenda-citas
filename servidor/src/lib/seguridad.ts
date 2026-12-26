// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export const NOMBRE_COOKIE_SESION = 'agenda_sesion';
export const DURACION_SESION_MS = 7 * 24 * 60 * 60 * 1000;

const SCRYPT_N = 32_768; // 2^15
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const LONGITUD_CLAVE = 64;
const LONGITUD_SAL = 16;
const MAX_MEMORIA_SCRYPT = 64 * 1024 * 1024;
const SAL_FICTICIA = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');

function derivarScrypt(clave: string, sal: Buffer, n: number, r: number, p: number, longitud: number): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    scrypt(
      clave,
      sal,
      longitud,
      { N: n, r, p, maxmem: Math.max(MAX_MEMORIA_SCRYPT, 256 * n * r) },
      (err, derivada) => {
        if (err) rechazar(err);
        else resolver(derivada);
      },
    );
  });
}

/** Genera un hash scrypt con sus parámetros para permitir migraciones futuras sin romper cuentas. */
export async function hashClave(clave: string): Promise<string> {
  const sal = randomBytes(LONGITUD_SAL);
  const derivada = await derivarScrypt(clave, sal, SCRYPT_N, SCRYPT_R, SCRYPT_P, LONGITUD_CLAVE);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${sal.toString('hex')}$${derivada.toString('hex')}`;
}

export async function verificarClave(clave: string, hashGuardado: string): Promise<boolean> {
  const partes = hashGuardado.split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const n = Number(partes[1]);
  const r = Number(partes[2]);
  const p = Number(partes[3]);
  const salHex = partes[4] ?? '';
  const esperadaHex = partes[5] ?? '';

  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || n < 1024 || r < 1 || p < 1) {
    return false;
  }
  const sal = Buffer.from(salHex, 'hex');
  const esperada = Buffer.from(esperadaHex, 'hex');
  if (sal.length === 0 || esperada.length === 0) return false;

  const actual = await derivarScrypt(clave, sal, n, r, p, esperada.length);
  return actual.length === esperada.length && timingSafeEqual(actual, esperada);
}

/** Se ejecuta cuando el correo no existe para que el tiempo de respuesta no delate cuentas válidas. */
export async function simularVerificacionClave(clave: string): Promise<void> {
  await derivarScrypt(clave, SAL_FICTICIA, SCRYPT_N, SCRYPT_R, SCRYPT_P, LONGITUD_CLAVE);
}

/** 32 bytes aleatorios en base64url para enlaces de citas y cookies de sesión. */
export function generarToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function leerCookie(cabecera: string | undefined, nombre: string): string | null {
  if (!cabecera) return null;
  for (const parte of cabecera.split(';')) {
    const idx = parte.indexOf('=');
    if (idx === -1) continue;
    const clave = parte.slice(0, idx).trim();
    if (clave !== nombre) continue;
    const valor = parte.slice(idx + 1).trim();
    try {
      return decodeURIComponent(valor);
    } catch {
      return valor;
    }
  }
  return null;
}
