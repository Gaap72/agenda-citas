// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { resolve } from 'node:path';
import { z } from 'zod';

export interface LimiteTasa {
  ventanaMs: number;
  max: number;
}

export interface Config {
  entorno: 'development' | 'production' | 'test';
  urlBd: string;
  puerto: number;
  origenPublico: string | null;
  proxiesConfiables: number;
  cookieSegura: boolean;
  modoDemo: boolean;
  carpetaWeb: string;
  limites: {
    sesion: LimiteTasa;
    reservas: LimiteTasa;
    publico: LimiteTasa;
  };
}

const booleanoEnv = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === 'true' || v === '1'));

const origenUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v.replace(/\/+$/, '') : undefined))
  .refine(
    (v) => {
      if (!v) return true;
      try {
        const u = new URL(v);
        return (u.protocol === 'http:' || u.protocol === 'https:') && u.origin === v;
      } catch {
        return false;
      }
    },
    'Debe ser un origen válido sin ruta ni barra final (ejemplo: https://mi-sitio.example)',
  );

const esquemaEnv = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z
    .string({ error: 'Falta DATABASE_URL (cadena de conexión a PostgreSQL)' })
    .trim()
    .min(1, 'Falta DATABASE_URL (cadena de conexión a PostgreSQL)')
    .refine(
      (v) => v.startsWith('postgres://') || v.startsWith('postgresql://'),
      'DATABASE_URL debe empezar con postgresql:// o postgres://',
    ),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  PUERTO: z.coerce.number().int().min(1).max(65535).optional(),
  ORIGEN_PUBLICO: origenUrl,
  RENDER_EXTERNAL_URL: origenUrl,
  PROXIES_CONFIABLES: z.coerce
    .number({ error: 'PROXIES_CONFIABLES debe ser un entero entre 0 y 10' })
    .int('PROXIES_CONFIABLES debe ser un entero entre 0 y 10')
    .min(0, 'PROXIES_CONFIABLES no puede ser negativo')
    .max(10, 'PROXIES_CONFIABLES no puede ser mayor que 10')
    .default(0),
  COOKIE_SEGURA: booleanoEnv,
  MODO_DEMO: booleanoEnv,
}).refine((d) => d.NODE_ENV !== 'production' || Boolean(d.ORIGEN_PUBLICO || d.RENDER_EXTERNAL_URL), {
  path: ['ORIGEN_PUBLICO'],
  message: 'En producción debes definir ORIGEN_PUBLICO o RENDER_EXTERNAL_URL',
});

export const LIMITES_POR_DEFECTO: Config['limites'] = {
  sesion: { ventanaMs: 15 * 60_000, max: 10 },
  reservas: { ventanaMs: 60 * 60_000, max: 20 },
  publico: { ventanaMs: 5 * 60_000, max: 300 },
};

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const resultado = esquemaEnv.safeParse(env);
  if (!resultado.success) {
    const detalles = resultado.error.issues
      .map((i) => `- ${i.path.join('.') || 'entorno'}: ${i.message}`)
      .join('\n');
    throw new Error(`Configuración del servidor no válida:\n${detalles}`);
  }
  const d = resultado.data;
  const origenPublico =
    d.ORIGEN_PUBLICO ??
    d.RENDER_EXTERNAL_URL ??
    (d.NODE_ENV === 'development' ? 'http://localhost:5173' : null);

  return {
    entorno: d.NODE_ENV,
    urlBd: d.DATABASE_URL,
    puerto: d.PORT ?? d.PUERTO ?? 3000,
    origenPublico,
    proxiesConfiables: d.PROXIES_CONFIABLES,
    cookieSegura: d.COOKIE_SEGURA ?? d.NODE_ENV === 'production',
    modoDemo: d.MODO_DEMO ?? false,
    carpetaWeb: resolve(import.meta.dirname, '../../web/dist'),
    limites: {
      sesion: { ...LIMITES_POR_DEFECTO.sesion },
      reservas: { ...LIMITES_POR_DEFECTO.reservas },
      publico: { ...LIMITES_POR_DEFECTO.publico },
    },
  };
}
