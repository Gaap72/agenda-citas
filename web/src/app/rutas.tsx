// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { Suspense, lazy } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Link, Navigate, Outlet, isRouteErrorResponse, useRouteError } from 'react-router';
import type { RouteObject } from 'react-router';
import { Esqueleto, EstadoError, EstadoVacio } from '../componentes/Estados.tsx';
import { FranjaDemo } from '../componentes/FranjaDemo.tsx';
import { usarTituloPagina } from '../lib/titulo.ts';
import { MarcoPublico } from '../publico/MarcoPublico.tsx';
import { PaginaReservar } from '../publico/PaginaReservar.tsx';

// El panel y la vista de cita se cargan bajo demanda para mantener ligero el paquete inicial.
const PaginaCitaPublica = lazy(() =>
  import('../publico/PaginaCitaPublica.tsx').then((m) => ({ default: m.PaginaCitaPublica })),
);
const PaginaEntrar = lazy(() =>
  import('../panel/PaginaEntrar.tsx').then((m) => ({ default: m.PaginaEntrar })),
);
const MarcoPanel = lazy(() =>
  import('../panel/MarcoPanel.tsx').then((m) => ({ default: m.MarcoPanel })),
);
const RutaAdmin = lazy(() =>
  import('../panel/MarcoPanel.tsx').then((m) => ({ default: m.RutaAdmin })),
);
const PaginaAgenda = lazy(() =>
  import('../panel/agenda/PaginaAgenda.tsx').then((m) => ({ default: m.PaginaAgenda })),
);
const PaginaClientes = lazy(() =>
  import('../panel/clientes/PaginaClientes.tsx').then((m) => ({ default: m.PaginaClientes })),
);
const PaginaDetalleCliente = lazy(() =>
  import('../panel/clientes/PaginaDetalleCliente.tsx').then((m) => ({ default: m.PaginaDetalleCliente })),
);
const PaginaResumen = lazy(() =>
  import('../panel/resumen/PaginaResumen.tsx').then((m) => ({ default: m.PaginaResumen })),
);
const PaginaServicios = lazy(() =>
  import('../panel/admin/PaginaServicios.tsx').then((m) => ({ default: m.PaginaServicios })),
);
const PaginaEquipo = lazy(() =>
  import('../panel/admin/PaginaEquipo.tsx').then((m) => ({ default: m.PaginaEquipo })),
);
const PaginaNegocio = lazy(() =>
  import('../panel/admin/PaginaNegocio.tsx').then((m) => ({ default: m.PaginaNegocio })),
);
const PaginaUsuarios = lazy(() =>
  import('../panel/admin/PaginaUsuarios.tsx').then((m) => ({ default: m.PaginaUsuarios })),
);
const PaginaActividad = lazy(() =>
  import('../panel/admin/PaginaActividad.tsx').then((m) => ({ default: m.PaginaActividad })),
);

function EsperaDiferida({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div style={{ maxWidth: 960, margin: '2rem auto', padding: '0 1rem', display: 'grid', gap: '1rem' }}>
          <Esqueleto alto={36} ancho="40%" />
          <Esqueleto alto={240} />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

function MarcoRaiz() {
  function irAlContenido(evento: MouseEvent<HTMLAnchorElement>) {
    evento.preventDefault();
    const principal = document.getElementById('contenido-principal');
    if (principal) {
      principal.focus();
      if (typeof principal.scrollIntoView === 'function') {
        principal.scrollIntoView();
      }
    }
  }

  return (
    <>
      <a href="#contenido-principal" className="enlace-saltar" onClick={irAlContenido}>
        Ir al contenido principal
      </a>
      <FranjaDemo />
      <Outlet />
    </>
  );
}

function PantallaError() {
  const error = useRouteError();
  usarTituloPagina('Ocurrió un problema');

  let mensaje = 'No pudimos mostrar esta pantalla. Si acabamos de actualizar el sitio, recarga la página.';
  if (isRouteErrorResponse(error) && error.status === 404) {
    mensaje = 'La dirección que abriste no existe o cambió de lugar.';
  }

  return (
    <MarcoPublico>
      <div style={{ display: 'grid', gap: '1rem' }}>
        <EstadoError
          titulo="Algo salió mal al cargar esta página"
          mensaje={mensaje}
          alReintentar={() => window.location.reload()}
        />
        <div>
          <Link to="/" style={{ fontWeight: 600 }}>
            Volver al inicio
          </Link>
        </div>
      </div>
    </MarcoPublico>
  );
}

function PaginaNoEncontrada() {
  usarTituloPagina('Página no encontrada');
  return (
    <MarcoPublico>
      <EstadoVacio
        titulo="No encontramos esta página"
        descripcion="La dirección que abriste no existe o cambió de lugar."
        accion={
          <Link to="/" style={{ fontWeight: 600 }}>
            Ir a reservar una cita
          </Link>
        }
      />
    </MarcoPublico>
  );
}

export function crearRutas(): RouteObject[] {
  return [
    {
      path: '/',
      element: <MarcoRaiz />,
      errorElement: <PantallaError />,
      children: [
        { index: true, element: <PaginaReservar /> },
        {
          path: 'cita/:token',
          element: (
            <EsperaDiferida>
              <PaginaCitaPublica />
            </EsperaDiferida>
          ),
        },
        {
          path: 'entrar',
          element: (
            <EsperaDiferida>
              <PaginaEntrar />
            </EsperaDiferida>
          ),
        },
        {
          path: 'panel',
          element: (
            <EsperaDiferida>
              <MarcoPanel />
            </EsperaDiferida>
          ),
          children: [
            { index: true, element: <Navigate to="/panel/agenda" replace /> },
            {
              path: 'agenda',
              element: (
                <EsperaDiferida>
                  <PaginaAgenda />
                </EsperaDiferida>
              ),
            },
            {
              path: 'clientes',
              element: (
                <EsperaDiferida>
                  <PaginaClientes />
                </EsperaDiferida>
              ),
            },
            {
              path: 'clientes/:id',
              element: (
                <EsperaDiferida>
                  <PaginaDetalleCliente />
                </EsperaDiferida>
              ),
            },
            {
              path: 'resumen',
              element: (
                <EsperaDiferida>
                  <PaginaResumen />
                </EsperaDiferida>
              ),
            },
            {
              path: 'servicios',
              element: (
                <EsperaDiferida>
                  <RutaAdmin>
                    <PaginaServicios />
                  </RutaAdmin>
                </EsperaDiferida>
              ),
            },
            {
              path: 'equipo',
              element: (
                <EsperaDiferida>
                  <RutaAdmin>
                    <PaginaEquipo />
                  </RutaAdmin>
                </EsperaDiferida>
              ),
            },
            {
              path: 'negocio',
              element: (
                <EsperaDiferida>
                  <RutaAdmin>
                    <PaginaNegocio />
                  </RutaAdmin>
                </EsperaDiferida>
              ),
            },
            {
              path: 'usuarios',
              element: (
                <EsperaDiferida>
                  <RutaAdmin>
                    <PaginaUsuarios />
                  </RutaAdmin>
                </EsperaDiferida>
              ),
            },
            {
              path: 'actividad',
              element: (
                <EsperaDiferida>
                  <RutaAdmin>
                    <PaginaActividad />
                  </RutaAdmin>
                </EsperaDiferida>
              ),
            },
          ],
        },
        { path: '*', element: <PaginaNoEncontrada /> },
      ],
    },
  ];
}
