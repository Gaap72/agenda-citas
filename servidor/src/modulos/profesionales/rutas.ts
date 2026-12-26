// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaProfesional } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereAdmin, requiereSesion } from '../../middlewares/autenticacion.ts';
import { validarCuerpo, validarUuid } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioProfesionales } from './servicio.ts';

export function crearRutasProfesionalesPanel(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioProfesionales(prisma, reloj);

  router.use(requiereSesion);

  router.get('/', async (_req, res) => {
    const usuario = obtenerUsuarioActual(res);
    res.json(await servicio.listar(usuario));
  });

  return router;
}

export function crearRutasProfesionalesAdmin(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioProfesionales(prisma, reloj);

  router.use(requiereAdmin);

  router.post('/', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const datos = validarCuerpo(esquemaProfesional, req.body);
    res.status(201).json(await servicio.crear(usuario, datos));
  });

  router.put('/:id', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    const datos = validarCuerpo(esquemaProfesional, req.body);
    res.json(await servicio.editar(usuario, id, datos));
  });

  return router;
}
