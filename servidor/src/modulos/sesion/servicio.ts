// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { UsuarioSesion, Validado, esquemaEntrar } from '@agenda/compartido';
import { conReintentos } from '../../bd.ts';
import type { Bd } from '../../bd.ts';
import { credencialesInvalidas } from '../../errores.ts';
import { mapUsuarioSesion } from '../../lib/mapeadores.ts';
import {
  DURACION_SESION_MS,
  generarToken,
  hashToken,
  simularVerificacionClave,
  verificarClave,
} from '../../lib/seguridad.ts';
import type { Reloj } from '../../tipos.ts';

export function crearServicioSesion(prisma: Bd, reloj: Reloj) {
  return {
    async entrar(datos: Validado<typeof esquemaEntrar>): Promise<{ usuario: UsuarioSesion; token: string }> {
      const ahora = reloj();
      const usuario = await prisma.usuario.findUnique({ where: { correo: datos.correo } });

      if (!usuario || !usuario.activo) {
        // Se ejecuta scrypt aunque no exista la cuenta para igualar tiempos de respuesta.
        await simularVerificacionClave(datos.clave);
        throw credencialesInvalidas();
      }

      const valida = await verificarClave(datos.clave, usuario.claveHash);
      if (!valida) throw credencialesInvalidas();

      const token = generarToken();
      const expiraEn = new Date(ahora.getTime() + DURACION_SESION_MS);

      const usuarioActual = await conReintentos(() =>
        prisma.$transaction(async (tx) => {
          // Bloquea el usuario y revalida claveHash/activo para que una sesión no sobreviva a un cambio
          // de contraseña o desactivación simultáneo.
          const filas = await tx.$queryRaw<{ claveHash: string; activo: boolean }[]>`
            SELECT "claveHash", "activo" FROM "Usuario" WHERE "id" = ${usuario.id}::uuid FOR UPDATE
          `;
          const actual = filas[0];
          if (!actual || !actual.activo || actual.claveHash !== usuario.claveHash) {
            throw credencialesInvalidas();
          }

          const fresco = await tx.usuario.findUnique({ where: { id: usuario.id } });
          if (!fresco || !fresco.activo) throw credencialesInvalidas();

          await tx.sesion.deleteMany({
            where: { usuarioId: usuario.id, expiraEn: { lte: ahora } },
          });
          await tx.sesion.create({
            data: {
              tokenHash: hashToken(token),
              usuarioId: usuario.id,
              creadaEn: ahora,
              expiraEn,
            },
          });

          return fresco;
        }),
      );

      return { usuario: mapUsuarioSesion(usuarioActual), token };
    },

    async salir(sesionId: string | null): Promise<void> {
      if (!sesionId) return;
      await prisma.sesion.deleteMany({ where: { id: sesionId } });
    },
  };
}
