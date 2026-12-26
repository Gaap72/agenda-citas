// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { AHORA_BASE, describirReglas } from '../../../pruebas-comunes/reglas-api.ts';
import type { Entorno } from '../../../pruebas-comunes/reglas-api.ts';
import type { AlmacenDemo } from './demo/estado.ts';
import { crearApiDemo } from './demo/index.ts';

function crearAlmacenMemoria(): AlmacenDemo {
  const datos = new Map<string, string>();
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
}

describirReglas('API demo (memoria)', async (): Promise<Entorno> => {
  const almacen = crearAlmacenMemoria();
  let actual = new Date(AHORA_BASE.getTime());
  const ahora = () => new Date(actual.getTime());

  const crearCliente = () => crearApiDemo({ almacen, ahora, retardoMs: 0, sesionAislada: true });

  return {
    api: crearCliente(),
    otroNavegador: crearCliente,
    reloj: {
      actual: ahora,
      fijar: (fecha) => {
        actual = new Date(fecha.getTime());
      },
      avanzarMs: (ms) => {
        actual = new Date(actual.getTime() + ms);
      },
    },
    modoDemo: true,
    limpiar: async () => {},
  };
});
