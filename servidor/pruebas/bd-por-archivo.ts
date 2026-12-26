// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/** Da a cada archivo de pruebas su propia base, copiada de la que ya tiene las migraciones. */
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, inject } from 'vitest';

const molde = new URL(inject('urlBd'));
const nombre = `prueba_${randomUUID().replaceAll('-', '')}`;
const propia = new URL(molde);
propia.pathname = `/${nombre}`;

async function administrar(sql: string): Promise<void> {
  const conexion = new URL(molde);
  // Copiar una base exige que nadie esté conectado a ella: se entra por otra.
  conexion.pathname = '/postgres';
  const cliente = new Client({ connectionString: conexion.href });
  await cliente.connect();
  try {
    // Dos copias a la vez del mismo molde chocan: van de una en una.
    await cliente.query('SELECT pg_advisory_lock(72)');
    await cliente.query(sql);
  } finally {
    await cliente.end();
  }
}

await administrar(`CREATE DATABASE ${nombre} TEMPLATE ${molde.pathname.slice(1)}`);
process.env.URL_BD_PRUEBA = propia.href;

afterAll(() => administrar(`DROP DATABASE IF EXISTS ${nombre} WITH (FORCE)`));
