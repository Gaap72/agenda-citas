// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { RequestHandler } from 'express';
import type { Config } from '../config.ts';
import { sinPermiso } from '../errores.ts';

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizarOrigen(valor: string): string | null {
  try {
    const u = new URL(valor);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * Protección CSRF para métodos que modifican datos: exige `Origin` del propio sitio
 * (o `Sec-Fetch-Site: same-origin` si `Origin` no viene presente).
 */
export function crearMiddlewareCsrf(config: Config): RequestHandler {
  return (req, _res, next) => {
    if (METODOS_SEGUROS.has(req.method)) {
      next();
      return;
    }

    const secFetchSite = req.get('sec-fetch-site')?.toLowerCase();
    if (secFetchSite === 'cross-site') {
      next(sinPermiso('Origen de la petición no permitido'));
      return;
    }

    const originHeader = req.get('origin');
    const host = req.get('host');
    const origenesPermitidos = new Set<string>();
    if (config.origenPublico) origenesPermitidos.add(config.origenPublico);
    if (host) origenesPermitidos.add(`${req.protocol}://${host}`);

    if (originHeader !== undefined) {
      const normalizado = normalizarOrigen(originHeader);
      if (normalizado && origenesPermitidos.has(normalizado)) {
        next();
        return;
      }
      next(sinPermiso('Origen de la petición no permitido'));
      return;
    }

    if (secFetchSite === 'same-origin') {
      next();
      return;
    }

    next(sinPermiso('Origen de la petición no permitido'));
  };
}
