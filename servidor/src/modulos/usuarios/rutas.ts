// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaCrearUsuario, esquemaEditarUsuario } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import type { Config } from '../../config.ts';
import { sinPermiso } from '../../errores.ts';
import { obtenerUsuarioActual, requiereAdmin } from '../../middlewares/autenticacion.ts';
import { validarCuerpo, validarUuid } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioUsuarios } from './servicio.ts';

const MENSAJE_DEMO_USUARIOS = 'En la demostración no se pueden cambiar los usuarios';

export function crearRutasUsuarios(prisma: Bd, config: Config, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioUsuarios(prisma, reloj);

  router.use(requiereAdmin);

  router.get('/', async (_req, res) => {
    res.json(await servicio.listar());
  });

  router.post('/', async (req, res) => {
    if (config.modoDemo) throw sinPermiso(MENSAJE_DEMO_USUARIOS);
    const actor = obtenerUsuarioActual(res);
    const datos = validarCuerpo(esquemaCrearUsuario, req.body);
    res.status(201).json(await servicio.crear(actor, datos));
  });

  router.patch('/:id', async (req, res) => {
    if (config.modoDemo) throw sinPermiso(MENSAJE_DEMO_USUARIOS);
    const actor = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    const cambios = validarCuerpo(esquemaEditarUsuario, req.body);
    res.json(await servicio.editar(actor, id, cambios));
  });

  return router;
}
