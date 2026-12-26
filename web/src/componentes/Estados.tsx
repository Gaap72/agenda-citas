// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { EstadoCita } from '@agenda/compartido';
import type { ReactNode } from 'react';
import { NOMBRE_ESTADO } from '../lib/formato.ts';
import { Boton } from './Boton.tsx';
import estilos from './Estados.module.css';
import { IconoAlerta, IconoReiniciar } from './Iconos.tsx';

export function Esqueleto({ alto = 20, ancho = '100%' }: { alto?: number; ancho?: string }) {
  return <span className={estilos.esqueleto} style={{ height: `${alto}px`, width: ancho }} aria-hidden="true" />;
}

export function EstadoVacio({
  titulo,
  descripcion,
  accion,
}: {
  titulo: string;
  descripcion: string;
  accion?: ReactNode;
}) {
  return (
    <div className={estilos.cajaEstado}>
      <h2 className={estilos.tituloEstado}>{titulo}</h2>
      <p className={estilos.textoEstado}>{descripcion}</p>
      {accion}
    </div>
  );
}

export function EstadoError({
  titulo = 'No pudimos cargar la información',
  mensaje,
  alReintentar,
}: {
  titulo?: string;
  mensaje: string;
  alReintentar?: () => void;
}) {
  return (
    <div className={`${estilos.cajaEstado} ${estilos.cajaError}`} role="alert">
      <h2 className={estilos.tituloEstado}>
        <IconoAlerta tam={20} />
        {titulo}
      </h2>
      <p className={estilos.textoEstado}>{mensaje}</p>
      {alReintentar ? (
        <Boton variante="secundario" onClick={alReintentar}>
          <IconoReiniciar tam={16} />
          Reintentar
        </Boton>
      ) : null}
    </div>
  );
}

export function InsigniaEstado({ estado }: { estado: EstadoCita }) {
  return <span className={`${estilos.insignia} ${estilos[estado]}`}>{NOMBRE_ESTADO[estado]}</span>;
}

export function Alerta({
  tipo,
  children,
}: {
  tipo: 'error' | 'exito' | 'aviso';
  children: ReactNode;
}) {
  const clase =
    tipo === 'error' ? estilos.alertaError : tipo === 'exito' ? estilos.alertaExito : estilos.alertaAviso;
  return (
    <div className={`${estilos.alerta} ${clase}`} role={tipo === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
