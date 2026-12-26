// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { SVGProps } from 'react';

type PropIcono = SVGProps<SVGSVGElement> & { tam?: number };

function IconoBase({ tam = 20, children, ...props }: PropIcono) {
  return (
    <svg
      width={tam}
      height={tam}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function IconoCalendario(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </IconoBase>
  );
}

export function IconoReloj(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </IconoBase>
  );
}

export function IconoUsuario(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />
    </IconoBase>
  );
}

export function IconoUsuarios(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c1-3 3.5-4.5 6.5-4.5s5.5 1.5 6.5 4.5" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M17.5 15.5c2 .4 3.5 1.7 4 4.5" />
    </IconoBase>
  );
}

export function IconoGrafica(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </IconoBase>
  );
}

export function IconoTijeras(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4 8.2 15.8M14.5 14.5 20 20M8.2 8.2 12 12" />
    </IconoBase>
  );
}

export function IconoAjustes(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </IconoBase>
  );
}

export function IconoActividad(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M3 12h4l3-7 4 14 3-7h4" />
    </IconoBase>
  );
}

export function IconoLlave(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12 20 3M16 7l3 3M18 5l2 2" />
    </IconoBase>
  );
}

export function IconoSalir(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
    </IconoBase>
  );
}

export function IconoMas(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M12 5v14M5 12h14" />
    </IconoBase>
  );
}

export function IconoCerrar(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M18 6 6 18M6 6l12 12" />
    </IconoBase>
  );
}

export function IconoIzquierda(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="m15 18-6-6 6-6" />
    </IconoBase>
  );
}

export function IconoDerecha(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="m9 18 6-6-6-6" />
    </IconoBase>
  );
}

export function IconoPaloma(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="m5 12 5 5L20 7" />
    </IconoBase>
  );
}

export function IconoCopiar(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </IconoBase>
  );
}

export function IconoDescargar(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </IconoBase>
  );
}

export function IconoTelefono(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
    </IconoBase>
  );
}

export function IconoUbicacion(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </IconoBase>
  );
}

export function IconoBloqueo(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.6 5.6 12.8 12.8" />
    </IconoBase>
  );
}

export function IconoAlerta(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M12 9v4M12 17h.01" />
      <path d="M10.3 3.9 2.3 18a2 2 0 0 0 1.7 3h16a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    </IconoBase>
  );
}

export function IconoBasura(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" />
    </IconoBase>
  );
}

export function IconoReiniciar(props: PropIcono) {
  return (
    <IconoBase {...props}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </IconoBase>
  );
}
