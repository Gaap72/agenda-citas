// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import estilos from './Dialogo.module.css';
import { IconoCerrar } from './Iconos.tsx';

export interface PropiedadesDialogo {
  abierto: boolean;
  titulo: string;
  alCerrar: () => void;
  ancho?: boolean;
  children: ReactNode;
}

/**
 * Diálogo modal basado en el elemento nativo <dialog>, con devolución de foco en la limpieza del
 * efecto (funciona al cambiar `abierto` o al desmontarse) y cierre solo si el clic empezó en el fondo.
 */
export function Dialogo({ abierto, titulo, alCerrar, ancho = false, children }: PropiedadesDialogo) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const idTitulo = useId();

  useEffect(() => {
    if (!abierto) return;
    const el = ref.current;
    if (!el) return;

    const focoPrevio = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) {
      if (typeof el.showModal === 'function') {
        el.showModal();
      } else {
        el.setAttribute('open', '');
      }
    }

    return () => {
      if (el.open) {
        if (typeof el.close === 'function') {
          el.close();
        } else {
          el.removeAttribute('open');
        }
      }
      if (focoPrevio && focoPrevio.isConnected) {
        focoPrevio.focus();
      }
    };
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const el = ref.current;
    if (!el) return;

    let empezoEnFondo = false;

    const alCancelar = (evento: Event) => {
      evento.preventDefault();
      alCerrar();
    };
    const alPresionar = (evento: MouseEvent) => {
      empezoEnFondo = evento.target === el;
    };
    const alClickFondo = (evento: MouseEvent) => {
      if (empezoEnFondo && evento.target === el) {
        alCerrar();
      }
      empezoEnFondo = false;
    };

    el.addEventListener('cancel', alCancelar);
    el.addEventListener('mousedown', alPresionar);
    el.addEventListener('click', alClickFondo);
    return () => {
      el.removeEventListener('cancel', alCancelar);
      el.removeEventListener('mousedown', alPresionar);
      el.removeEventListener('click', alClickFondo);
    };
  }, [abierto, alCerrar]);

  if (!abierto) return null;

  return (
    <dialog
      ref={ref}
      className={`${estilos.dialogo} ${ancho ? estilos.ancho : ''}`}
      aria-labelledby={idTitulo}
    >
      <div className={estilos.encabezado}>
        <h2 id={idTitulo} className={estilos.titulo}>
          {titulo}
        </h2>
        <button type="button" className={estilos.cerrar} onClick={alCerrar} aria-label="Cerrar ventana">
          <IconoCerrar tam={20} />
        </button>
      </div>
      <div className={estilos.cuerpo}>{children}</div>
    </dialog>
  );
}
