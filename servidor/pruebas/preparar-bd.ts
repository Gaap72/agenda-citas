// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/**
 * Antes de las pruebas del servidor: una base PostgreSQL de verdad, con las migraciones aplicadas.
 * Sirve de molde: `bd-por-archivo.ts` hace una copia para cada archivo, y así corren en paralelo.
 * Con `DATABASE_URL_PRUEBAS` usa esa (así corre en CI); si no, enciende una temporal.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { TestProject } from 'vitest/node';
import { encenderBd, puertoLibre } from '../../scripts/bd-local.mjs';

declare module 'vitest' {
  export interface ProvidedContext {
    urlBd: string;
  }
}

export default async function preparar(proyecto: TestProject): Promise<() => Promise<void>> {
  let url = process.env.DATABASE_URL_PRUEBAS;
  let limpiar = async (): Promise<void> => {};
  if (!url) {
    const carpeta = mkdtempSync(join(tmpdir(), 'agenda-pruebas-'));
    const bd = await encenderBd({ carpeta: join(carpeta, 'datos'), puerto: await puertoLibre() });
    url = bd.url;
    limpiar = async () => {
      await bd.apagar();
      rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    };
  }
  const raiz = resolve(import.meta.dirname, '../..');
  execFileSync(process.execPath, [join(raiz, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: join(raiz, 'servidor'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
  proyecto.provide('urlBd', url);
  return limpiar;
}
