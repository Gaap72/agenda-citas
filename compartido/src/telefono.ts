// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/**
 * Normaliza un teléfono al formato internacional (+529991234567) o devuelve null si no es válido.
 * Diez dígitos sin prefijo se toman como de México. El antiguo «1» de celular (+52 1 …) se quita.
 */
export function normalizarTelefono(texto: string): string | null {
  const limpio = texto.trim();
  if (!/^\+?[\d\s().-]+$/.test(limpio)) return null;
  let digitos = limpio.replace(/\D/g, '');
  const internacional = limpio.startsWith('+') || digitos.startsWith('00');
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  if (!internacional && digitos.length === 10) return `+52${digitos}`;
  if (digitos.startsWith('521') && digitos.length === 13) digitos = `52${digitos.slice(3)}`;
  if (digitos.startsWith('52')) return digitos.length === 12 ? `+${digitos}` : null;
  return internacional && digitos.length >= 8 && digitos.length <= 15 ? `+${digitos}` : null;
}

/** +529991234567 → 999 123 4567. Los de otros países se dejan como están. */
export function formatearTelefono(telefono: string): string {
  const m = /^\+52(\d{3})(\d{3})(\d{4})$/.exec(telefono);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : telefono;
}
