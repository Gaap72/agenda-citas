// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/** Minúsculas y sin acentos, para comparar lo que se escribe al buscar: «SOFÍA» → «sofia». */
export function normalizarBusqueda(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Texto en el que se busca a un cliente. El teléfono va también sin prefijo ni espacios. */
export function textoBusquedaCliente(c: { nombre: string; telefono: string; correo: string | null }): string {
  return normalizarBusqueda(`${c.nombre} ${c.telefono} ${c.correo ?? ''}`);
}

/** Si alguien busca «999 555 01», se compara como «99955501». */
export function terminoBusqueda(buscar: string): string {
  const texto = normalizarBusqueda(buscar);
  return /^[+\d\s().-]+$/.test(texto) ? texto.replace(/[^\d+]/g, '') : texto;
}
