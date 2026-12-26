// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaNegocio } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereAdmin, requiereSesion } from '../../middlewares/autenticacion.ts';
import { validarCuerpo } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioNegocio } from './servicio.ts';

export function crearRutasNegocioPanel(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioNegocio(prisma, reloj);

  router.use(requiereSesion);

  router.get('/', async (_req, res) => {
    res.json(await servicio.obtener());
  });

  return router;
}

export function crearRutasNegocioAdmin(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioNegocio(prisma, reloj);

  router.use(requiereAdmin);

  router.put('/', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const datos = validarCuerpo(esquemaNegocio, req.body);
    res.json(await servicio.guardar(usuario, datos));
  });

  return router;
}
