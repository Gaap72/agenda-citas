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
