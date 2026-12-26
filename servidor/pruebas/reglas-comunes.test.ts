// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll } from 'vitest';
import { AHORA_BASE, describirReglas } from '../../pruebas-comunes/reglas-api.ts';
import type { Entorno } from '../../pruebas-comunes/reglas-api.ts';
import { crearApiHttp } from '../../web/src/api/http.ts';
import { crearApp } from '../src/app.ts';
import { crearPrisma } from '../src/bd.ts';
import { cargarSemilla } from '../src/lib/semilla-bd.ts';
import { configPruebas, crearReloj, limpiarBd } from './ayudantes.ts';

const prisma = crearPrisma(process.env.URL_BD_PRUEBA!);

afterAll(async () => {
  await prisma.$disconnect();
});

function crearFetchConCookies(origen: string): typeof fetch {
  const cookies = new Map<string, string>();

  const actualizarCookies = (headers: Headers) => {
    const lista = headers.getSetCookie();
    for (const cabecera of lista) {
      const partes = cabecera.split(';').map((p) => p.trim());
      const [par, ...atributos] = partes;
      if (!par) continue;
      const eq = par.indexOf('=');
      if (eq === -1) continue;
      const nombre = par.slice(0, eq).trim();
      const valor = par.slice(eq + 1).trim();

      const expira = atributos.some((a) => {
        const lower = a.toLowerCase();
        if (lower === 'max-age=0') return true;
        if (lower.startsWith('expires=')) {
          const fecha = Date.parse(a.slice('expires='.length));
          return !Number.isNaN(fecha) && fecha <= Date.now();
        }
        return false;
      });

      if (expira || valor === '') {
        cookies.delete(nombre);
      } else {
        cookies.set(nombre, valor);
      }
    }
  };

  return async (entrada, init) => {
    const encabezados = new Headers(init?.headers);
    encabezados.set('Origin', origen);
    if (cookies.size > 0) {
      const linea = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
      encabezados.set('Cookie', linea);
    }

    const respuesta = await globalThis.fetch(entrada, { ...init, headers: encabezados });
    actualizarCookies(respuesta.headers);
    return respuesta;
  };
}

describirReglas('servidor real + http.ts', async (): Promise<Entorno> => {
  const reloj = crearReloj(AHORA_BASE);
  await limpiarBd(prisma);
  await cargarSemilla(prisma, { reiniciar: true, ahora: AHORA_BASE });

  const app = crearApp({
    prisma,
    reloj,
    config: configPruebas({
      modoDemo: false,
      limites: {
        sesion: { ventanaMs: 60_000, max: 100_000 },
        reservas: { ventanaMs: 60_000, max: 100_000 },
        publico: { ventanaMs: 60_000, max: 100_000 },
      },
    }),
  });

  const servidor = createServer(app);
  await new Promise<void>((resolver) => {
    servidor.listen(0, '127.0.0.1', () => resolver());
  });
  const direccion = servidor.address() as AddressInfo;
  const origen = `http://127.0.0.1:${direccion.port}`;
  const base = `${origen}/api`;

  const crearCliente = () => crearApiHttp({ base, fetch: crearFetchConCookies(origen) });

  return {
    api: crearCliente(),
    otroNavegador: crearCliente,
    reloj: {
      actual: () => reloj(),
      fijar: (fecha) => reloj.fijar(fecha),
      avanzarMs: (ms) => reloj.avanzarMs(ms),
    },
    modoDemo: false,
    limpiar: () =>
      new Promise<void>((resolver, rechazar) => {
        servidor.closeAllConnections();
        servidor.close((err) => (err ? rechazar(err) : resolver()));
      }),
  };
});
