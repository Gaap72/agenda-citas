// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { NegocioPublico } from '@agenda/compartido';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { IconoTelefono, IconoUbicacion } from '../componentes/Iconos.tsx';
import { ciudadDeZona } from '../lib/fechas.ts';
import { formatearTelefono } from '../lib/formato.ts';
import estilos from './MarcoPublico.module.css';

export function MarcoPublico({
  negocio,
  children,
}: {
  negocio?: NegocioPublico;
  children: ReactNode;
}) {
  return (
    <div className={estilos.pagina}>
      <header className={estilos.encabezado}>
        <div className={estilos.contenidoEncabezado}>
          <p className={estilos.nombre}>
            <Link to="/" className={estilos.enlaceMarca}>
              {negocio ? negocio.nombre : 'Agenda de citas'}
            </Link>
          </p>
          {negocio ? (
            <div className={estilos.detalles}>
              {negocio.direccion ? (
                <span className={estilos.detalle}>
                  <IconoUbicacion tam={15} />
                  {negocio.direccion}
                </span>
              ) : null}
              <span className={estilos.detalle}>
                <IconoTelefono tam={15} />
                <a href={`tel:${negocio.telefono}`} className="cifras">
                  {formatearTelefono(negocio.telefono)}
                </a>
              </span>
            </div>
          ) : null}
        </div>
      </header>

      <div className={estilos.columna}>
        <main id="contenido-principal" tabIndex={-1} className={estilos.principal}>
          {children}
        </main>

        <footer className={estilos.pie}>
          <div className={estilos.contenidoPie}>
            <span>
              {negocio
                ? `${negocio.nombre} · Horarios en hora de ${ciudadDeZona(negocio.zonaHoraria)}`
                : 'Reserva en línea'}
            </span>
            <Link to="/entrar" className={estilos.enlacePanel}>
              Acceso del equipo
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
