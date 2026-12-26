// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaServicio } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereAdmin, requiereSesion } from '../../middlewares/autenticacion.ts';
import { validarCuerpo, validarUuid } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioServicios } from './servicio.ts';

export function crearRutasServiciosPanel(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioServicios(prisma, reloj);

  router.use(requiereSesion);

  router.get('/', async (_req, res) => {
    res.json(await servicio.listar());
  });

  return router;
}

export function crearRutasServiciosAdmin(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioServicios(prisma, reloj);

  router.use(requiereAdmin);

  router.post('/', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const datos = validarCuerpo(esquemaServicio, req.body);
    res.status(201).json(await servicio.crear(usuario, datos));
  });

  router.put('/:id', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    const datos = validarCuerpo(esquemaServicio, req.body);
    res.json(await servicio.editar(usuario, id, datos));
  });

  return router;
}
