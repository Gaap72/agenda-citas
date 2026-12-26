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
 * Diálogo modal basado en el elemento nativo <dialog>, con devolución de foco al cerrar
 * y respaldo compatible con jsdom en pruebas.
 */
export function Dialogo({ abierto, titulo, alCerrar, ancho = false, children }: PropiedadesDialogo) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const focoPrevio = useRef<HTMLElement | null>(null);
  const idTitulo = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (abierto) {
      focoPrevio.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!el.open) {
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
      }
    } else if (el.open) {
      if (typeof el.close === 'function') {
        el.close();
      } else {
        el.removeAttribute('open');
      }
      focoPrevio.current?.focus();
    }
  }, [abierto]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const alCancelar = (evento: Event) => {
      evento.preventDefault();
      alCerrar();
    };
    const alClickFondo = (evento: MouseEvent) => {
      if (evento.target === el) alCerrar();
    };
    el.addEventListener('cancel', alCancelar);
    el.addEventListener('click', alClickFondo);
    return () => {
      el.removeEventListener('cancel', alCancelar);
      el.removeEventListener('click', alClickFondo);
    };
  }, [alCerrar]);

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
