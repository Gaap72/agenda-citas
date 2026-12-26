// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { CuerpoError } from '@agenda/compartido';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Config, LimiteTasa } from '../config.ts';

function crearLimitador(limite: LimiteTasa, opciones?: { skipSuccessfulRequests?: boolean }): RequestHandler {
  return rateLimit({
    windowMs: limite.ventanaMs,
    limit: limite.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: opciones?.skipSuccessfulRequests ?? false,
    handler: (_req, res) => {
      const cuerpo: CuerpoError = {
        error: {
          codigo: 'DEMASIADOS_INTENTOS',
          mensaje: 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.',
        },
      };
      res.status(429).json(cuerpo);
    },
  });
}

export interface Limitadores {
  sesion: RequestHandler;
  reservas: RequestHandler;
  publico: RequestHandler;
}

export function crearLimitadores(config: Config): Limitadores {
  return {
    sesion: crearLimitador(config.limites.sesion, { skipSuccessfulRequests: true }),
    reservas: crearLimitador(config.limites.reservas),
    publico: crearLimitador(config.limites.publico),
  };
}
