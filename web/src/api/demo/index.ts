// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Api } from '../api.ts';
import { crearAdmin } from './admin.ts';
import { crearContexto } from './estado.ts';
import type { OpcionesApiDemo } from './estado.ts';
import { crearPanel } from './panel.ts';
import { crearPublico } from './publico.ts';
import { crearSesion } from './sesion.ts';

export type { OpcionesApiDemo } from './estado.ts';

/**
 * Implementación completa de la API para el modo demo en el navegador (GitHub Pages),
 * con las mismas reglas de negocio que el servidor y persistencia en localStorage.
 */
export function crearApiDemo(opciones?: OpcionesApiDemo): Api & { reiniciar(): Promise<void> } {
  const ctx = crearContexto(opciones);

  return {
    publico: crearPublico(ctx),
    sesion: crearSesion(ctx),
    panel: crearPanel(ctx),
    admin: crearAdmin(ctx),
    reiniciar: () => ctx.reiniciar(),
  };
}
