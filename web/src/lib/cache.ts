// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { QueryClient } from '@tanstack/react-query';

export type TipoCambioCache =
  | 'reservaPublica'
  | 'citaPanel'
  | 'bloqueo'
  | 'cliente'
  | 'servicio'
  | 'profesional'
  | 'negocio'
  | 'usuario';

const FAMILIAS_POR_CAMBIO: Readonly<Record<TipoCambioCache, readonly (readonly string[])[]>> = {
  reservaPublica: [
    ['publico', 'disponibilidad'],
    ['publico', 'disponibilidad-cambio'],
    ['panel', 'agenda'],
    ['panel', 'clientes'],
    ['panel', 'cliente'],
    ['panel', 'resumen'],
    ['admin', 'auditoria'],
  ],
  citaPanel: [
    ['panel', 'agenda'],
    ['panel', 'clientes'],
    ['panel', 'cliente'],
    ['panel', 'resumen'],
    ['admin', 'auditoria'],
    ['publico', 'disponibilidad'],
    ['publico', 'disponibilidad-cambio'],
  ],
  bloqueo: [
    ['panel', 'agenda'],
    ['panel', 'resumen'],
    ['admin', 'auditoria'],
    ['publico', 'disponibilidad'],
    ['publico', 'disponibilidad-cambio'],
  ],
  cliente: [
    ['panel', 'clientes'],
    ['panel', 'cliente'],
    ['panel', 'agenda'],
    ['admin', 'auditoria'],
  ],
  servicio: [
    ['panel', 'servicios'],
    ['panel', 'agenda'],
    ['panel', 'resumen'],
    ['publico', 'servicios'],
    ['publico', 'disponibilidad'],
    ['admin', 'auditoria'],
  ],
  profesional: [
    ['panel', 'profesionales'],
    ['panel', 'agenda'],
    ['panel', 'resumen'],
    ['publico', 'servicios'],
    ['publico', 'disponibilidad'],
    ['admin', 'auditoria'],
  ],
  negocio: [
    ['panel', 'negocio'],
    ['publico', 'negocio'],
    ['publico', 'disponibilidad'],
    ['admin', 'auditoria'],
  ],
  usuario: [
    ['admin', 'usuarios'],
    ['admin', 'auditoria'],
  ],
};

/** Único punto que decide qué familias de caché se invalidan tras cada mutación. */
export function invalidarPorCambio(consultas: QueryClient, cambio: TipoCambioCache): Promise<void> {
  const claves = FAMILIAS_POR_CAMBIO[cambio];
  return Promise.all(claves.map((queryKey) => consultas.invalidateQueries({ queryKey }))).then(() => undefined);
}

/** Limpia toda la caché privada al cambiar de sesión o caducar la actual. */
export function limpiarCachePrivada(consultas: QueryClient): void {
  consultas.removeQueries({ queryKey: ['panel'] });
  consultas.removeQueries({ queryKey: ['admin'] });
}
