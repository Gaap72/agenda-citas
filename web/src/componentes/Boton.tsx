// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { ButtonHTMLAttributes } from 'react';
import estilos from './Boton.module.css';

export type VarianteBoton = 'primario' | 'secundario' | 'hoja' | 'fantasma' | 'peligro';

export interface PropiedadesBoton extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBoton;
  compacto?: boolean;
  anchoCompleto?: boolean;
  cargando?: boolean;
  textoCargando?: string;
}

export function Boton({
  variante = 'secundario',
  compacto = false,
  anchoCompleto = false,
  cargando = false,
  textoCargando,
  disabled,
  type = 'button',
  className = '',
  children,
  ...resto
}: PropiedadesBoton) {
  const clases = [
    estilos.boton,
    estilos[variante],
    compacto ? estilos.compacto : '',
    anchoCompleto ? estilos.anchoCompleto : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={clases}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      {...resto}
    >
      {cargando ? <span className={estilos.indicador} aria-hidden="true" /> : null}
      {cargando && textoCargando ? textoCargando : children}
    </button>
  );
}
