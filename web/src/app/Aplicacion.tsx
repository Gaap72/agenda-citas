// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo } from 'react';
import { RouterProvider, createBrowserRouter, createHashRouter } from 'react-router';
import { ErrorApi } from '../api/api.ts';
import type { Api } from '../api/api.ts';
import { ProveedorApi } from '../api/contexto.tsx';
import { ProveedorAvisos } from '../componentes/Avisos.tsx';
import { limpiarCachePrivada } from '../lib/cache.ts';
import { crearRutas } from './rutas.tsx';

export function crearClienteConsultas(): QueryClient {
  let cliente: QueryClient;

  const manejarErrorSesion = (error: unknown) => {
    if (error instanceof ErrorApi && error.codigo === 'SIN_SESION') {
      cliente.setQueryData(['sesion'], null);
      limpiarCachePrivada(cliente);
    }
  };

  cliente = new QueryClient({
    queryCache: new QueryCache({ onError: manejarErrorSesion }),
    mutationCache: new MutationCache({ onError: manejarErrorSesion }),
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        staleTime: 30_000,
      },
      mutations: {
        retry: false,
      },
    },
  });

  return cliente;
}

export interface PropiedadesAplicacion {
  api: Api;
  esDemo?: boolean;
  reiniciarDemo?: () => Promise<void>;
}

export function Aplicacion({ api, esDemo = false, reiniciarDemo }: PropiedadesAplicacion) {
  const cliente = useMemo(() => crearClienteConsultas(), []);
  const enrutador = useMemo(() => {
    const rutas = crearRutas();
    return esDemo ? createHashRouter(rutas) : createBrowserRouter(rutas);
  }, [esDemo]);

  return (
    <QueryClientProvider client={cliente}>
      <ProveedorApi api={api} esDemo={esDemo} reiniciarDemo={reiniciarDemo}>
        <ProveedorAvisos>
          <RouterProvider router={enrutador} />
        </ProveedorAvisos>
      </ProveedorApi>
    </QueryClientProvider>
  );
}
