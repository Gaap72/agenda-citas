// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaBuscarClientes, esquemaEditarCliente } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereSesion } from '../../middlewares/autenticacion.ts';
import { validarConsulta, validarCuerpo, validarUuid } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioClientes } from './servicio.ts';

export function crearRutasClientes(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioClientes(prisma, reloj);

  router.use(requiereSesion);

  router.get('/', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const consulta = validarConsulta(esquemaBuscarClientes, req.query);
    res.json(await servicio.listar(usuario, consulta));
  });

  router.get('/:id', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    res.json(await servicio.detalle(usuario, id));
  });

  router.patch('/:id', async (req, res) => {
    const usuario = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    const datos = validarCuerpo(esquemaEditarCliente, req.body);
    res.json(await servicio.editar(usuario, id, datos));
  });

  return router;
}
