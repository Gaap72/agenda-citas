// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { Api } from './api.ts';

export interface EntornoApi {
  api: Api;
  esDemo: boolean;
  reiniciarDemo?: () => Promise<void>;
}

const ContextoApi = createContext<EntornoApi | null>(null);

export interface PropiedadesProveedorApi {
  api: Api;
  esDemo?: boolean;
  reiniciarDemo?: () => Promise<void>;
  children: ReactNode;
}

export function ProveedorApi({ api, esDemo = false, reiniciarDemo, children }: PropiedadesProveedorApi) {
  return <ContextoApi.Provider value={{ api, esDemo, reiniciarDemo }}>{children}</ContextoApi.Provider>;
}

export function usarEntornoApi(): EntornoApi {
  const valor = useContext(ContextoApi);
  if (!valor) {
    throw new Error('usarEntornoApi debe usarse dentro de ProveedorApi');
  }
  return valor;
}

export function usarApi(): Api {
  return usarEntornoApi().api;
}
