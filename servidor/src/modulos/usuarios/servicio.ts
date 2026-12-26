// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type {
  UsuarioPanel,
  UsuarioSesion,
  Validado,
  esquemaCrearUsuario,
  esquemaEditarUsuario,
} from '@agenda/compartido';
import { conReintentos, esErrorUnico } from '../../bd.ts';
import type { Bd } from '../../bd.ts';
import { conflicto, noEncontrado, sinPermiso, sinSesion } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { mapUsuarioPanel } from '../../lib/mapeadores.ts';
import { hashClave } from '../../lib/seguridad.ts';
import type { Reloj } from '../../tipos.ts';

export function crearServicioUsuarios(prisma: Bd, reloj: Reloj) {
  return {
    async listar(): Promise<UsuarioPanel[]> {
      const lista = await prisma.usuario.findMany({
        orderBy: [{ creadoEn: 'asc' }, { nombre: 'asc' }],
      });
      return lista.map(mapUsuarioPanel);
    },

    async crear(actor: UsuarioSesion, datos: Validado<typeof esquemaCrearUsuario>): Promise<UsuarioPanel> {
      const ahora = reloj();
      if (datos.profesionalId !== null) {
        const prof = await prisma.profesional.findUnique({
          where: { id: datos.profesionalId },
          select: { id: true },
        });
        if (!prof) throw noEncontrado('Profesional no encontrado');
      }

      const claveHash = await hashClave(datos.clave);

      try {
        const creado = await prisma.$transaction(async (tx) => {
          const u = await tx.usuario.create({
            data: {
              correo: datos.correo,
              nombre: datos.nombre,
              claveHash,
              rol: datos.rol,
              activo: true,
              profesionalId: datos.profesionalId,
              creadoEn: ahora,
            },
          });

          await registrarAuditoria(tx, {
            usuarioId: actor.id,
            accion: 'USUARIO_CREADO',
            entidadId: u.id,
            asunto: u.nombre,
            fecha: ahora,
          });

          return u;
        });

        return mapUsuarioPanel(creado);
      } catch (error) {
        if (esErrorUnico(error, 'correo')) {
          throw conflicto('YA_EXISTE', 'Ya existe una cuenta con ese correo');
        }
        if (esErrorUnico(error, 'profesionalId')) {
          throw conflicto('EN_USO', 'Ese profesional ya está ligado a otro usuario');
        }
        throw error;
      }
    },

    async editar(
      actor: UsuarioSesion,
      id: string,
      cambios: Validado<typeof esquemaEditarUsuario>,
    ): Promise<UsuarioPanel> {
      const ahora = reloj();
      const claveHash = cambios.clave !== undefined ? await hashClave(cambios.clave) : undefined;

      return conReintentos(async () => {
        try {
          const actualizado = await prisma.$transaction(async (tx) => {
            // Bloquea en orden por id a los ADMIN activos, al actor y al objetivo para evitar que
            // dos administradores se desactiven mutuamente dejando el sistema sin ningún ADMIN.
            await tx.$queryRaw<{ id: string }[]>`
              SELECT "id"
              FROM "Usuario"
              WHERE ("rol" = 'ADMIN' AND "activo" = true)
                 OR "id" = ${id}::uuid
                 OR "id" = ${actor.id}::uuid
              ORDER BY "id"
              FOR UPDATE
            `;

            const actorActual = await tx.usuario.findUnique({
              where: { id: actor.id },
              select: { rol: true, activo: true },
            });
            const objetivo = await tx.usuario.findUnique({ where: { id } });

            if (!actorActual || !actorActual.activo) {
              throw sinSesion('Tu sesión ya no es válida');
            }
            if (actorActual.rol !== 'ADMIN') {
              throw sinPermiso('Solo un administrador puede realizar esta acción');
            }
            if (!objetivo) throw noEncontrado('Usuario no encontrado');

            if (objetivo.id === actor.id) {
              if (cambios.activo === false) {
                throw conflicto('CAMBIO_NO_PERMITIDO', 'No puedes desactivar tu propia cuenta');
              }
              if (cambios.rol !== undefined && cambios.rol !== 'ADMIN') {
                throw conflicto('CAMBIO_NO_PERMITIDO', 'No puedes quitarte el rol de administrador');
              }
            }

            const dejaDeSerAdminActivo =
              objetivo.rol === 'ADMIN' &&
              objetivo.activo &&
              (cambios.activo === false || (cambios.rol !== undefined && cambios.rol !== 'ADMIN'));

            if (dejaDeSerAdminActivo) {
              const adminsActivos = await tx.usuario.count({
                where: { rol: 'ADMIN', activo: true },
              });
              if (adminsActivos <= 1) {
                throw conflicto('CAMBIO_NO_PERMITIDO', 'Debe quedar al menos un administrador activo');
              }
            }

            if (cambios.profesionalId !== undefined && cambios.profesionalId !== null) {
              const prof = await tx.profesional.findUnique({
                where: { id: cambios.profesionalId },
                select: { id: true },
              });
              if (!prof) throw noEncontrado('Profesional no encontrado');
            }

            const u = await tx.usuario.update({
              where: { id: objetivo.id },
              data: {
                ...(cambios.nombre !== undefined ? { nombre: cambios.nombre } : {}),
                ...(claveHash !== undefined ? { claveHash } : {}),
                ...(cambios.rol !== undefined ? { rol: cambios.rol } : {}),
                ...(cambios.activo !== undefined ? { activo: cambios.activo } : {}),
                ...(cambios.profesionalId !== undefined ? { profesionalId: cambios.profesionalId } : {}),
              },
            });

            const cerrarSesiones =
              claveHash !== undefined ||
              (cambios.rol !== undefined && cambios.rol !== objetivo.rol) ||
              cambios.activo === false;

            if (cerrarSesiones) {
              await tx.sesion.deleteMany({ where: { usuarioId: objetivo.id } });
            }

            await registrarAuditoria(tx, {
              usuarioId: actor.id,
              accion: 'USUARIO_EDITADO',
              entidadId: u.id,
              asunto: u.nombre,
              fecha: ahora,
            });

            return u;
          });

          return mapUsuarioPanel(actualizado);
        } catch (error) {
          if (esErrorUnico(error, 'profesionalId')) {
            throw conflicto('EN_USO', 'Ese profesional ya está ligado a otro usuario');
          }
          throw error;
        }
      });
    },
  };
}
