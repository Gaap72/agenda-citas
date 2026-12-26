// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearPrisma } from '../src/bd.ts';
import { cargarSemilla } from '../src/lib/semilla-bd.ts';

async function principal(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('Falta la variable DATABASE_URL para cargar la semilla.');
    process.exitCode = 1;
    return;
  }

  const reiniciar = process.argv.includes('--reiniciar');
  const prisma = crearPrisma(url);

  try {
    const resultado = await cargarSemilla(prisma, { reiniciar });
    if (resultado === 'omitida') {
      console.log('La base ya tiene datos de ejemplo. Usa --reiniciar para recargarlos.');
    } else if (resultado === 'reiniciada') {
      console.log('Datos de ejemplo reiniciados correctamente.');
    } else {
      console.log('Datos de ejemplo cargados correctamente.');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'No se pudo cargar la semilla.');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

const esPrincipal =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (esPrincipal) {
  await principal();
}
