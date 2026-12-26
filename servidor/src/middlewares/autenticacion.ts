// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { UsuarioSesion } from '@agenda/compartido';
import type { RequestHandler, Response } from 'express';
import type { Bd } from '../bd.ts';
import { sinPermiso, sinSesion } from '../errores.ts';
import { mapUsuarioSesion } from '../lib/mapeadores.ts';
import { NOMBRE_COOKIE_SESION, hashToken, leerCookie } from '../lib/seguridad.ts';
import type { ContextoSesion, Reloj } from '../tipos.ts';

const contextosSesion = new WeakMap<Response, ContextoSesion>();

export function obtenerContextoSesion(res: Response): ContextoSesion {
  return contextosSesion.get(res) ?? { usuario: null, sesionId: null };
}

export function obtenerUsuarioActual(res: Response): UsuarioSesion {
  const { usuario } = obtenerContextoSesion(res);
  if (!usuario) throw sinSesion();
  return usuario;
}

/** Revalida la cookie de sesión contra la base en cada petición (expiración y usuario activo). */
export function crearCargarSesion(prisma: Bd, reloj: Reloj): RequestHandler {
  return async (req, res, next) => {
    const token = leerCookie(req.headers.cookie, NOMBRE_COOKIE_SESION);
    if (!token) {
      contextosSesion.set(res, { usuario: null, sesionId: null });
      next();
      return;
    }

    const sesion = await prisma.sesion.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { usuario: true },
    });

    if (!sesion || sesion.expiraEn <= reloj() || !sesion.usuario.activo) {
      contextosSesion.set(res, { usuario: null, sesionId: null });
      next();
      return;
    }

    contextosSesion.set(res, {
      usuario: mapUsuarioSesion(sesion.usuario),
      sesionId: sesion.id,
    });
    next();
  };
}

export const requiereSesion: RequestHandler = (_req, res, next) => {
  const { usuario } = obtenerContextoSesion(res);
  if (!usuario) {
    next(sinSesion());
    return;
  }
  next();
};

export const requiereAdmin: RequestHandler = (_req, res, next) => {
  const { usuario } = obtenerContextoSesion(res);
  if (!usuario) {
    next(sinSesion());
    return;
  }
  if (usuario.rol !== 'ADMIN') {
    next(sinPermiso('Solo un administrador puede realizar esta acción'));
    return;
  }
  next();
};
