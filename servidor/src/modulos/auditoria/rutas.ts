// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { requiereAdmin } from '../../middlewares/autenticacion.ts';
import { crearServicioAuditoria } from './servicio.ts';

export function crearRutasAuditoria(prisma: Bd): Router {
  const router = Router();
  const servicio = crearServicioAuditoria(prisma);

  router.use(requiereAdmin);

  router.get('/', async (_req, res) => {
    res.json(await servicio.ultimas());
  });

  return router;
}
