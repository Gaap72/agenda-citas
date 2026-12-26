// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  esquemaDisponibilidad,
  esquemaDisponibilidadCambio,
  esquemaReprogramar,
  esquemaReservar,
} from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import type { Config } from '../../config.ts';
import type { Limitadores } from '../../middlewares/limites.ts';
import { leerParametro, validarConsulta, validarCuerpo } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioPublico } from './servicio.ts';

export function crearRutasPublico(
  prisma: Bd,
  config: Config,
  reloj: Reloj,
  limites: Limitadores,
): Router {
  const router = Router();
  const servicio = crearServicioPublico(prisma, reloj, config.modoDemo);

  router.use(limites.publico);

  router.get('/negocio', async (_req, res) => {
    res.json(await servicio.negocio());
  });

  router.get('/servicios', async (_req, res) => {
    res.json(await servicio.servicios());
  });

  router.get('/disponibilidad', async (req, res) => {
    const consulta = validarConsulta(esquemaDisponibilidad, req.query);
    res.json(await servicio.disponibilidad(consulta));
  });

  router.post('/citas', limites.reservas, async (req, res) => {
    const datos = validarCuerpo(esquemaReservar, req.body);
    res.status(201).json(await servicio.reservar(datos));
  });

  router.get('/citas/:token', async (req, res) => {
    res.json(await servicio.citaPorToken(leerParametro(req.params.token)));
  });

  router.get('/citas/:token/disponibilidad', async (req, res) => {
    const consulta = validarConsulta(esquemaDisponibilidadCambio, req.query);
    res.json(await servicio.disponibilidadCambio(leerParametro(req.params.token), consulta));
  });

  router.post('/citas/:token/cancelar', async (req, res) => {
    res.json(await servicio.cancelar(leerParametro(req.params.token)));
  });

  router.post('/citas/:token/reprogramar', async (req, res) => {
    const datos = validarCuerpo(esquemaReprogramar, req.body);
    res.json(await servicio.reprogramar(leerParametro(req.params.token), datos));
  });

  router.get('/citas/:token/calendario.ics', async (req, res) => {
    const { folio, contenido } = await servicio.calendarioIcs(leerParametro(req.params.token));
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cita-${folio}.ics"`);
    res.send(contenido);
  });

  return router;
}
