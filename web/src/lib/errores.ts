// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/**
 * Reparte los errores de validación entre los campos que tienen control propio y una alerta general
 * para que ningún fallo (como «horarios.0.finMin» o «inicio») se pierda en silencio.
 */
export function separarErroresCampo(
  mapa: Record<string, string>,
  camposConControl: readonly string[],
): { campos: Record<string, string>; general: string | null } {
  const permitidos = new Set(camposConControl);
  const campos: Record<string, string> = {};
  const generales: string[] = [];

  for (const [clave, mensaje] of Object.entries(mapa)) {
    if (!mensaje) continue;
    if (permitidos.has(clave)) {
      campos[clave] = mensaje;
    } else if (!generales.includes(mensaje)) {
      generales.push(mensaje);
    }
  }

  return {
    campos,
    general: generales.length > 0 ? generales.join(' ') : null,
  };
}
