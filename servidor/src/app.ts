// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { Router } from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import type { Bd } from './bd.ts';
import type { Config } from './config.ts';
import { manejadorErrores, noEncontrado, recordarRutaBase } from './errores.ts';
import { crearCargarSesion } from './middlewares/autenticacion.ts';
import { crearMiddlewareCsrf } from './middlewares/csrf.ts';
import { crearLimitadores } from './middlewares/limites.ts';
import { crearRutasAuditoria } from './modulos/auditoria/rutas.ts';
import { crearRutasBloqueos } from './modulos/bloqueos/rutas.ts';
import { crearRutasCitas } from './modulos/citas/rutas.ts';
import { crearRutasClientes } from './modulos/clientes/rutas.ts';
import { crearRutasNegocioAdmin, crearRutasNegocioPanel } from './modulos/negocio/rutas.ts';
import { crearRutasProfesionalesAdmin, crearRutasProfesionalesPanel } from './modulos/profesionales/rutas.ts';
import { crearRutasPublico } from './modulos/publico/rutas.ts';
import { crearRutasResumen } from './modulos/resumen/rutas.ts';
import { crearRutasServiciosAdmin, crearRutasServiciosPanel } from './modulos/servicios/rutas.ts';
import { crearRutasSesion } from './modulos/sesion/rutas.ts';
import { crearRutasUsuarios } from './modulos/usuarios/rutas.ts';
import type { Reloj } from './tipos.ts';

export interface OpcionesApp {
  prisma: Bd;
  config: Config;
  reloj?: Reloj;
}

export function crearApp({ prisma, config, reloj = () => new Date() }: OpcionesApp): Express {
  const app = express();
  app.disable('x-powered-by');
  if (config.proxiesConfiables > 0) {
    app.set('trust proxy', config.proxiesConfiables);
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          // Cuando se sirve por HTTP (p. ej. docker compose local), forzar HTTPS rompe la carga de estáticos.
          ...(config.cookieSegura ? {} : { upgradeInsecureRequests: null }),
        },
      },
    }),
  );

  app.use(express.json({ limit: '50kb' }));

  const limites = crearLimitadores(config);
  const api = Router();

  api.get('/salud', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ estado: 'ok' });
    } catch {
      res.status(503).json({ estado: 'error' });
    }
  });

  api.use(crearMiddlewareCsrf(config));
  api.use(crearCargarSesion(prisma, reloj));

  api.use('/publico', recordarRutaBase, crearRutasPublico(prisma, config, reloj, limites));
  api.use('/sesion', recordarRutaBase, crearRutasSesion(prisma, config, reloj, limites));

  const panel = Router();
  panel.use('/', recordarRutaBase, crearRutasCitas(prisma, reloj));
  panel.use('/clientes', recordarRutaBase, crearRutasClientes(prisma, reloj));
  panel.use('/bloqueos', recordarRutaBase, crearRutasBloqueos(prisma, reloj));
  panel.use('/resumen', recordarRutaBase, crearRutasResumen(prisma));
  panel.use('/servicios', recordarRutaBase, crearRutasServiciosPanel(prisma, reloj));
  panel.use('/profesionales', recordarRutaBase, crearRutasProfesionalesPanel(prisma, reloj));
  panel.use('/negocio', recordarRutaBase, crearRutasNegocioPanel(prisma, reloj));
  api.use('/panel', panel);

  const admin = Router();
  admin.use('/servicios', recordarRutaBase, crearRutasServiciosAdmin(prisma, reloj));
  admin.use('/profesionales', recordarRutaBase, crearRutasProfesionalesAdmin(prisma, reloj));
  admin.use('/negocio', recordarRutaBase, crearRutasNegocioAdmin(prisma, reloj));
  admin.use('/usuarios', recordarRutaBase, crearRutasUsuarios(prisma, config, reloj));
  admin.use('/auditoria', recordarRutaBase, crearRutasAuditoria(prisma));
  api.use('/admin', admin);

  api.use((_req, _res, next) => {
    next(noEncontrado('Ruta no encontrada'));
  });

  app.use('/api', api);

  const indexHtml = join(config.carpetaWeb, 'index.html');
  if (config.entorno === 'production' && existsSync(indexHtml)) {
    const carpetaAssets = join(config.carpetaWeb, 'assets');
    if (existsSync(carpetaAssets)) {
      app.use(
        '/assets',
        express.static(carpetaAssets, {
          immutable: true,
          maxAge: '1y',
        }),
      );
      app.use('/assets', (_req, res) => {
        res.status(404).end();
      });
    }

    app.use(
      express.static(config.carpetaWeb, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, rutaArchivo) => {
          if (rutaArchivo === indexHtml) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    app.get('/{*ruta}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  }

  app.use(manejadorErrores);
  return app;
}
