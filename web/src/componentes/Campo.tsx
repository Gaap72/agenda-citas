// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import estilos from './Campo.module.css';

interface BaseCampo {
  id: string;
  etiqueta: string;
  opcional?: boolean;
  ayuda?: string;
  error?: string;
}

export function EnvolturaCampo({
  id,
  etiqueta,
  opcional,
  ayuda,
  error,
  children,
}: BaseCampo & { children: ReactNode }) {
  return (
    <div className={estilos.campo}>
      <label className={estilos.etiqueta} htmlFor={id}>
        {etiqueta}
        {opcional ? <span className={estilos.opcional}>(opcional)</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className={estilos.error} role="alert">
          {error}
        </p>
      ) : ayuda ? (
        <p id={`${id}-ayuda`} className={estilos.ayuda}>
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

export function CampoTexto({
  id,
  etiqueta,
  opcional,
  ayuda,
  error,
  className = '',
  ...resto
}: BaseCampo & Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>) {
  const descrito = error ? `${id}-error` : ayuda ? `${id}-ayuda` : undefined;
  return (
    <EnvolturaCampo id={id} etiqueta={etiqueta} opcional={opcional} ayuda={ayuda} error={error}>
      <input
        id={id}
        className={`${estilos.control} ${error ? estilos.controlInvalido : ''} ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={descrito}
        {...resto}
      />
    </EnvolturaCampo>
  );
}

export function CampoArea({
  id,
  etiqueta,
  opcional,
  ayuda,
  error,
  className = '',
  ...resto
}: BaseCampo & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'>) {
  const descrito = error ? `${id}-error` : ayuda ? `${id}-ayuda` : undefined;
  return (
    <EnvolturaCampo id={id} etiqueta={etiqueta} opcional={opcional} ayuda={ayuda} error={error}>
      <textarea
        id={id}
        className={`${estilos.control} ${error ? estilos.controlInvalido : ''} ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={descrito}
        {...resto}
      />
    </EnvolturaCampo>
  );
}

export function CampoSelector({
  id,
  etiqueta,
  opcional,
  ayuda,
  error,
  className = '',
  children,
  ...resto
}: BaseCampo & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'>) {
  const descrito = error ? `${id}-error` : ayuda ? `${id}-ayuda` : undefined;
  return (
    <EnvolturaCampo id={id} etiqueta={etiqueta} opcional={opcional} ayuda={ayuda} error={error}>
      <select
        id={id}
        className={`${estilos.control} ${error ? estilos.controlInvalido : ''} ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={descrito}
        {...resto}
      >
        {children}
      </select>
    </EnvolturaCampo>
  );
}
