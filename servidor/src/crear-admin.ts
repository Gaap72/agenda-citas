// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esquemaCrearUsuario } from '@agenda/compartido';
import { crearPrisma, esErrorUnico } from './bd.ts';
import type { Bd } from './bd.ts';
import { hashClave } from './lib/seguridad.ts';

export interface DatosPrimerAdmin {
  correo: string;
  nombre?: string;
  clave: string;
}

const NEGOCIO_INICIAL = {
  id: 1,
  nombre: 'Mi Negocio',
  direccion: '',
  telefono: '+529995550100',
  zonaHoraria: 'America/Merida',
  intervaloMin: 15,
  antelacionMinimaMin: 60,
  diasMaximos: 30,
  horasCancelacion: 3,
} as const;

export async function crearPrimerAdmin(prisma: Bd, entrada: DatosPrimerAdmin): Promise<{ id: string; correo: string }> {
  const validado = esquemaCrearUsuario.parse({
    correo: entrada.correo,
    nombre: entrada.nombre ?? 'Administrador',
    clave: entrada.clave,
    rol: 'ADMIN',
    profesionalId: null,
  });

  const claveHash = await hashClave(validado.clave);

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.negocio.upsert({
        where: { id: 1 },
        create: NEGOCIO_INICIAL,
        update: {},
      });

      const usuario = await tx.usuario.create({
        data: {
          correo: validado.correo,
          nombre: validado.nombre,
          claveHash,
          rol: 'ADMIN',
          activo: true,
          profesionalId: null,
        },
        select: { id: true, correo: true },
      });

      return usuario;
    });
  } catch (error) {
    if (esErrorUnico(error, 'correo')) {
      throw new Error(`Ya existe un usuario registrado con el correo ${validado.correo}.`, { cause: error });
    }
    throw error;
  }
}

function preguntarClaveOculta(pregunta: string): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const entrada = process.stdin;
    const salida = process.stdout;
    if (!entrada.isTTY) {
      rechazar(new Error('Define la variable de entorno CLAVE_ADMIN en entornos no interactivos.'));
      return;
    }

    salida.write(pregunta);
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding('utf8');

    let texto = '';
    const limpiar = () => {
      entrada.setRawMode(false);
      entrada.pause();
      entrada.removeListener('data', alEscribir);
      salida.write('\n');
    };

    const alEscribir = (trozo: string) => {
      for (const ch of trozo) {
        if (ch === '\u0003') {
          limpiar();
          rechazar(new Error('Operación cancelada por el usuario.'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          limpiar();
          resolver(texto);
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          texto = texto.slice(0, -1);
          continue;
        }
        texto += ch;
      }
    };

    entrada.on('data', alEscribir);
  });
}

async function principal(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('Falta la variable DATABASE_URL.');
    process.exitCode = 1;
    return;
  }

  const correo = process.argv[2]?.trim();
  const nombre = process.argv[3]?.trim() || 'Administrador';
  if (!correo) {
    console.error('Uso: tsx src/crear-admin.ts <correo> [nombre]');
    process.exitCode = 1;
    return;
  }

  const prisma = crearPrisma(url);
  try {
    const clave = process.env.CLAVE_ADMIN ?? (await preguntarClaveOculta('Contraseña del administrador: '));
    const creado = await crearPrimerAdmin(prisma, { correo, nombre, clave });
    console.log(`Administrador creado: ${creado.correo}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'No se pudo crear el administrador.');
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
