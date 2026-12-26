// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/**
 * Calcula un color de texto legible (blanco o tinta oscura) sobre cualquier color hex de profesional,
 * siguiendo la fórmula de luminancia relativa de WCAG 2.1.
 */
function canalLineal(canal8: number): number {
  const s = canal8 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminanciaRelativa(hex: string): number {
  const limpio = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(limpio)) return 0.2;
  const r = parseInt(limpio.slice(0, 2), 16);
  const g = parseInt(limpio.slice(2, 4), 16);
  const b = parseInt(limpio.slice(4, 6), 16);
  return 0.2126 * canalLineal(r) + 0.7152 * canalLineal(g) + 0.0722 * canalLineal(b);
}

/** Devuelve '#ffffff' o '#141816' eligiendo el de mayor contraste sobre el color dado. */
export function textoContraste(hex: string): '#ffffff' | '#141816' {
  const lum = luminanciaRelativa(hex);
  const contrasteBlanco = 1.05 / (lum + 0.05);
  const contrasteOscuro = (lum + 0.05) / 0.064;
  return contrasteBlanco >= contrasteOscuro ? '#ffffff' : '#141816';
}

export const COLORES_EQUIPO_SUGERIDOS = [
  '#b03a6b',
  '#1f6f8b',
  '#5b7f2a',
  '#a6531c',
  '#3f5c8a',
  '#7d4968',
  '#236b5b',
  '#8c3b2b',
] as const;
