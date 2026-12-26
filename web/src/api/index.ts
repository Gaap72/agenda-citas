// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Api } from './api.ts';
import { crearApiHttp } from './http.ts';

export type ApiConDemo = Api & { reiniciar?: () => Promise<void> };

export const esModoDemo = import.meta.env.MODE === 'demo';

/**
 * Carga la implementación de la API según el modo de compilación.
 * El import dinámico evita que el código de demostración se empaquete en producción.
 */
export async function cargarApi(): Promise<ApiConDemo> {
  if (import.meta.env.MODE === 'demo') {
    const modulo = await import('./demo/index.ts');
    return modulo.crearApiDemo();
  }
  return crearApiHttp();
}
