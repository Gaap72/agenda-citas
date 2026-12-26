// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaBloqueo } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereSesion } from '../../middlewares/autenticacion.ts';
import { validarCuerpo, validarUuid } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioBloqueos } from './servicio.ts';

export function crearRutasBloqueos(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioBloqueos(prisma, reloj);

  router.use(requiereSesion);

  router.post('/', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const datos = validarCuerpo(esquemaBloqueo, req.body);
    res.status(201).json(await servicio.crear(usuario, datos));
  });

  router.delete('/:id', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    await servicio.borrar(usuario, id);
    res.status(204).end();
  });

  return router;
}
