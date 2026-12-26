// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaCrearCita, esquemaEditarCita, esquemaRangoCitas } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereSesion } from '../../middlewares/autenticacion.ts';
import { validarConsulta, validarCuerpo, validarUuid } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioCitas } from './servicio.ts';

export function crearRutasCitas(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioCitas(prisma, reloj);

  router.use(requiereSesion);

  router.get('/agenda', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const rango = validarConsulta(esquemaRangoCitas, req.query);
    res.json(await servicio.agenda(usuario, rango));
  });

  router.post('/citas', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const datos = validarCuerpo(esquemaCrearCita, req.body);
    res.status(201).json(await servicio.crear(usuario, datos));
  });

  router.patch('/citas/:id', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    const cambios = validarCuerpo(esquemaEditarCita, req.body);
    res.json(await servicio.editar(usuario, id, cambios));
  });

  return router;
}
