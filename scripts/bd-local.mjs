// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

/**
 * PostgreSQL local para desarrollo y pruebas, sin instalar nada: usa los binarios de `embedded-postgres`.
 *
 *   node scripts/bd-local.mjs            deja la base encendida (Ctrl+C para apagarla)
 *   import { encenderBd } from ...       la usan las pruebas, con una carpeta temporal
 */
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

/** Pide al sistema un puerto libre. */
export function puertoLibre() {
  return new Promise((bien, mal) => {
    const s = createServer();
    s.once('error', mal);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => bien(port));
    });
  });
}

/** Enciende PostgreSQL y devuelve su URL y la función para apagarlo. */
export async function encenderBd({ carpeta, puerto, base = 'agenda', persistente = false }) {
  const pg = new EmbeddedPostgres({
    databaseDir: carpeta,
    port: puerto,
    user: 'agenda',
    password: 'agenda',
    persistent: persistente,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: () => {},
  });
  const nueva = !existsSync(resolve(carpeta, 'PG_VERSION'));
  if (nueva) await pg.initialise();
  await pg.start();
  if (nueva) await pg.createDatabase(base);
  return { url: `postgresql://agenda:agenda@127.0.0.1:${puerto}/${base}`, apagar: () => pg.stop() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const puerto = Number(process.env.PUERTO_BD ?? 5433);
  const { url, apagar } = await encenderBd({ carpeta: resolve('.pg'), puerto, persistente: true });
  console.log(`PostgreSQL encendido. DATABASE_URL=${url}`);
  console.log('Ctrl+C para apagarlo.');
  for (const senal of ['SIGINT', 'SIGTERM']) process.on(senal, () => void apagar().then(() => process.exit(0)));
}
