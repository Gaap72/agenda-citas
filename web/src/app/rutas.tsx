import { Suspense, lazy } from 'react';
import type { ReactNode } from 'react';
import { Link, Navigate, Outlet } from 'react-router';
import type { RouteObject } from 'react-router';
import { Esqueleto, EstadoVacio } from '../componentes/Estados.tsx';
import { FranjaDemo } from '../componentes/FranjaDemo.tsx';
import { usarTituloPagina } from '../lib/titulo.ts';
import { MarcoPublico } from '../publico/MarcoPublico.tsx';
import { PaginaCitaPublica } from '../publico/PaginaCitaPublica.tsx';
import { PaginaReservar } from '../publico/PaginaReservar.tsx';

// El panel se carga bajo demanda para que quienes solo reservan no descarguen su código.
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
  return (
    <>
      <a href="#contenido-principal" className="enlace-saltar">
        Ir al contenido principal
      </a>
      <FranjaDemo />
      <Outlet />
    </>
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
      children: [
        { index: true, element: <PaginaReservar /> },
        { path: 'cita/:token', element: <PaginaCitaPublica /> },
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
