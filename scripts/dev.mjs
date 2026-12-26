// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

/**
 * Todo lo necesario para desarrollar con un comando y sin instalar PostgreSQL:
 * enciende la base local, aplica migraciones, carga los datos de ejemplo y arranca servidor y web.
 *
 *   npm run dev                      usa la base local (carpeta .pg)
 *   DATABASE_URL=… npm run dev       usa la tuya
 */
import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { encenderBd } from './bd-local.mjs';

const enWindows = process.platform === 'win32';
let bd = null;
let url = process.env.DATABASE_URL;
if (!url) {
  console.log('Encendiendo PostgreSQL local…');
  bd = await encenderBd({ carpeta: resolve('.pg'), puerto: Number(process.env.PUERTO_BD ?? 5433), persistente: true });
  url = bd.url;
}
const entorno = { ...process.env, DATABASE_URL: url, ORIGEN_PUBLICO: process.env.ORIGEN_PUBLICO ?? 'http://localhost:5173' };
const npm = (...args) => [enWindows ? 'npm.cmd' : 'npm', args, { env: entorno, stdio: 'inherit', shell: enWindows }];

const procesos = [];
let cerrando = false;
async function cerrar(codigo) {
  if (cerrando) return;
  cerrando = true;
  for (const p of procesos) p.kill();
  await bd?.apagar();
  process.exit(codigo);
}
for (const senal of ['SIGINT', 'SIGTERM']) process.on(senal, () => void cerrar(0));

for (const tarea of ['migrar', 'semilla']) {
  const { status } = spawnSync(...npm('run', '--silent', tarea));
  if (status !== 0) await cerrar(status ?? 1);
}
for (const tarea of ['dev:servidor', 'dev:web']) {
  const p = spawn(...npm('run', '--silent', tarea));
  p.on('exit', (codigo) => void cerrar(codigo ?? 0));
  procesos.push(p);
}
