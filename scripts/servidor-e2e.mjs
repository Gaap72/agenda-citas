// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

/**
 * Servidor de producción con datos de ejemplo recién cargados, para las pruebas de principio a fin.
 * Lo arranca Playwright. Con `DATABASE_URL_PRUEBAS` usa esa base; si no, enciende una temporal.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { encenderBd, puertoLibre } from './bd-local.mjs';

const raiz = resolve(import.meta.dirname, '..');
const puerto = process.env.PUERTO ?? '3200';
let bd = null;
let url = process.env.DATABASE_URL_PRUEBAS;
if (!url) {
  bd = await encenderBd({ carpeta: join(mkdtempSync(join(tmpdir(), 'agenda-e2e-')), 'datos'), puerto: await puertoLibre() });
  url = bd.url;
}
const env = {
  ...process.env,
  DATABASE_URL: url,
  NODE_ENV: 'production',
  PUERTO: puerto,
  ORIGEN_PUBLICO: `http://localhost:${puerto}`,
  COOKIE_SEGURA: 'false',
};
const cwd = join(raiz, 'servidor');
const preparar = [
  [join(raiz, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
  [join(raiz, 'node_modules/tsx/dist/cli.mjs'), 'prisma/semilla.ts', '--reiniciar'],
];
for (const args of preparar) {
  const { status } = spawnSync(process.execPath, args, { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] });
  if (status !== 0) {
    await bd?.apagar();
    process.exit(status ?? 1);
  }
}
const servidor = spawn(process.execPath, ['--enable-source-maps', 'servidor/dist/index.js'], { cwd: raiz, env, stdio: 'inherit' });
for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, () => {
    servidor.kill();
    void Promise.resolve(bd?.apagar()).then(() => process.exit(0));
  });
}
