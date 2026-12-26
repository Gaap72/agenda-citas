// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { z } from 'zod';
import { errorValidacion } from '../errores.ts';

const esquemaUuid = z.uuid('Identificador no válido');

export function validarCuerpo<T extends z.ZodType>(esquema: T, cuerpo: unknown): z.output<T> {
  return esquema.parse(cuerpo);
}

export function validarConsulta<T extends z.ZodType>(esquema: T, consulta: unknown): z.output<T> {
  return esquema.parse(consulta);
}

export function validarUuid(valor: string | string[] | undefined, nombre = 'id'): string {
  const texto = Array.isArray(valor) ? valor[0] : valor;
  const r = esquemaUuid.safeParse(texto);
  if (!r.success) throw errorValidacion({ [nombre]: 'Identificador no válido' });
  return r.data;
}

export function leerParametro(valor: string | string[] | undefined): string {
  return (Array.isArray(valor) ? valor[0] : valor) ?? '';
}
