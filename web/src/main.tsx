// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { cargarApi, esModoDemo } from './api/index.ts';
import { Aplicacion } from './app/Aplicacion.tsx';
import './estilos/tokens.css';
import './estilos/base.css';

async function iniciar() {
  const raiz = document.getElementById('raiz');
  if (!raiz) return;
  const api = await cargarApi();
  createRoot(raiz).render(
    <StrictMode>
      <Aplicacion api={api} esDemo={esModoDemo} reiniciarDemo={api.reiniciar} />
    </StrictMode>,
  );
}

void iniciar();

// Crédito de autoría en la consola.
console.info('agenda-citas · © 2026 Gaap72 · https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315');
