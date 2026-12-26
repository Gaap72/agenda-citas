// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaEntrar } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import type { Config } from '../../config.ts';
import { DURACION_SESION_MS, NOMBRE_COOKIE_SESION } from '../../lib/seguridad.ts';
import { obtenerContextoSesion } from '../../middlewares/autenticacion.ts';
import type { Limitadores } from '../../middlewares/limites.ts';
import { validarCuerpo } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioSesion } from './servicio.ts';

export function crearRutasSesion(prisma: Bd, config: Config, reloj: Reloj, limites: Limitadores): Router {
  const router = Router();
  const servicio = crearServicioSesion(prisma, reloj);

  const opcionesCookie = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.cookieSegura,
    path: '/',
  };

  router.get('/', (_req, res) => {
    const { usuario } = obtenerContextoSesion(res);
    res.json({ usuario });
  });

  router.post('/', limites.sesion, async (req, res) => {
    const datos = validarCuerpo(esquemaEntrar, req.body);
    const { usuario, token } = await servicio.entrar(datos);
    res.cookie(NOMBRE_COOKIE_SESION, token, { ...opcionesCookie, maxAge: DURACION_SESION_MS });
    res.json({ usuario });
  });

  router.delete('/', async (_req, res) => {
    const { sesionId } = obtenerContextoSesion(res);
    await servicio.salir(sesionId);
    res.clearCookie(NOMBRE_COOKIE_SESION, opcionesCookie);
    res.status(204).end();
  });

  return router;
}
