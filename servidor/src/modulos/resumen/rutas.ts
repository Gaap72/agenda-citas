// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaRangoCitas } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereSesion } from '../../middlewares/autenticacion.ts';
import { validarConsulta } from '../../middlewares/validar.ts';
import { crearServicioResumen } from './servicio.ts';

export function crearRutasResumen(prisma: Bd): Router {
  const router = Router();
  const servicio = crearServicioResumen(prisma);

  router.use(requiereSesion);

  router.get('/', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const rango = validarConsulta(esquemaRangoCitas, req.query);
    res.json(await servicio.calcular(usuario, rango));
  });

  return router;
}
