// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { NegocioCompleto, UsuarioSesion } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useLayoutEffect, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { usarApi } from '../api/contexto.tsx';
import { Boton } from '../componentes/Boton.tsx';
import { Esqueleto, EstadoError, EstadoVacio } from '../componentes/Estados.tsx';
import { limpiarCachePrivada } from '../lib/cache.ts';
import {
  IconoActividad,
  IconoAjustes,
  IconoCalendario,
  IconoGrafica,
  IconoLlave,
  IconoSalir,
  IconoTijeras,
  IconoUsuario,
  IconoUsuarios,
} from '../componentes/Iconos.tsx';
import estilos from './MarcoPanel.module.css';

interface ContextoPanelValor {
  usuario: UsuarioSesion;
  negocio: NegocioCompleto;
}

const ContextoPanel = createContext<ContextoPanelValor | null>(null);

export function usarPanel(): ContextoPanelValor {
  const ctx = useContext(ContextoPanel);
  if (!ctx) throw new Error('usarPanel debe usarse dentro de MarcoPanel');
  return ctx;
}

interface EnlaceMenu {
  ruta: string;
  etiqueta: string;
  Icono: ComponentType<{ tam?: number }>;
  soloAdmin?: boolean;
}

const ENLACES_PRINCIPALES: readonly EnlaceMenu[] = [
  { ruta: '/panel/agenda', etiqueta: 'Agenda', Icono: IconoCalendario },
  { ruta: '/panel/clientes', etiqueta: 'Clientes', Icono: IconoUsuarios },
  { ruta: '/panel/resumen', etiqueta: 'Resumen', Icono: IconoGrafica },
];

const ENLACES_ADMIN: readonly EnlaceMenu[] = [
  { ruta: '/panel/servicios', etiqueta: 'Servicios', Icono: IconoTijeras, soloAdmin: true },
  { ruta: '/panel/equipo', etiqueta: 'Equipo', Icono: IconoUsuario, soloAdmin: true },
  { ruta: '/panel/negocio', etiqueta: 'Negocio', Icono: IconoAjustes, soloAdmin: true },
  { ruta: '/panel/usuarios', etiqueta: 'Usuarios', Icono: IconoLlave, soloAdmin: true },
  { ruta: '/panel/actividad', etiqueta: 'Actividad', Icono: IconoActividad, soloAdmin: true },
];

export function MarcoPanel() {
  const api = usarApi();
  const consultas = useQueryClient();
  const ubicacion = useLocation();
  const navegar = useNavigate();
  const [masAbierto, setMasAbierto] = useState(false);

  const consultaSesion = useQuery({
    queryKey: ['sesion'],
    queryFn: () => api.sesion.actual(),
  });

  // Los datos del negocio se borran cuando el panel desaparece, sea por salir o porque caducó la sesión.
  // Hacerlo antes no basta: mientras sigue en pantalla, sus consultas volverían a crearse.
  useLayoutEffect(() => () => limpiarCachePrivada(consultas), [consultas]);

  const usuario = consultaSesion.data;

  const consultaNegocio = useQuery({
    queryKey: ['panel', 'negocio'],
    enabled: Boolean(usuario),
    queryFn: () => api.panel.negocio(),
  });

  const mutacionSalir = useMutation({
    mutationFn: () => api.sesion.salir(),
    onSuccess: () => {
      consultas.setQueryData(['sesion'], null);
      navegar('/entrar', { replace: true });
    },
  });

  if (consultaSesion.isLoading) {
    return (
      <div className={estilos.cargando} aria-label="Verificando sesión">
        <Esqueleto alto={36} ancho="40%" />
        <Esqueleto alto={280} />
      </div>
    );
  }

  if (consultaSesion.error) {
    return (
      <div className={estilos.cargando}>
        <EstadoError
          mensaje={consultaSesion.error instanceof Error ? consultaSesion.error.message : 'Error al validar sesión.'}
          alReintentar={() => void consultaSesion.refetch()}
        />
      </div>
    );
  }

  if (!usuario) {
    return <Navigate to="/entrar" state={{ desde: ubicacion.pathname + ubicacion.search }} replace />;
  }

  if (consultaNegocio.isLoading) {
    return (
      <div className={estilos.cargando} aria-label="Cargando configuración del panel">
        <Esqueleto alto={36} ancho="35%" />
        <Esqueleto alto={320} />
      </div>
    );
  }

  if (consultaNegocio.error || !consultaNegocio.data) {
    return (
      <div className={estilos.cargando}>
        <EstadoError
          mensaje={
            consultaNegocio.error instanceof Error
              ? consultaNegocio.error.message
              : 'No se pudo cargar la configuración del negocio.'
          }
          alReintentar={() => void consultaNegocio.refetch()}
        />
      </div>
    );
  }

  const negocio = consultaNegocio.data;
  const esAdmin = usuario.rol === 'ADMIN';

  return (
    <ContextoPanel.Provider value={{ usuario, negocio }}>
      <div className={estilos.marco}>
        <aside className={estilos.barraLateral} aria-label="Menú del panel">
          <div>
            <div className={estilos.marca}>
              <p className={estilos.nombreNegocio}>{negocio.nombre}</p>
              <p className={estilos.rolUsuario}>
                {usuario.nombre} · {esAdmin ? 'Administración' : 'Empleado'}
              </p>
            </div>

            <nav className={estilos.navegacion} aria-label="Secciones del panel">
              {ENLACES_PRINCIPALES.map(({ ruta, etiqueta, Icono }) => (
                <NavLink
                  key={ruta}
                  to={ruta}
                  className={({ isActive }) =>
                    `${estilos.enlaceNav} ${isActive ? estilos.enlaceNavActivo : ''}`
                  }
                >
                  <Icono tam={18} />
                  {etiqueta}
                </NavLink>
              ))}

              {esAdmin ? (
                <>
                  <hr className={estilos.separadorNav} />
                  {ENLACES_ADMIN.map(({ ruta, etiqueta, Icono }) => (
                    <NavLink
                      key={ruta}
                      to={ruta}
                      className={({ isActive }) =>
                        `${estilos.enlaceNav} ${isActive ? estilos.enlaceNavActivo : ''}`
                      }
                    >
                      <Icono tam={18} />
                      {etiqueta}
                    </NavLink>
                  ))}
                </>
              ) : null}
            </nav>
          </div>

          <div className={estilos.pieLateral}>
            <Link to="/" className={estilos.enlacePublico}>
              Ver página de reservas
            </Link>
            <Boton
              variante="fantasma"
              anchoCompleto
              onClick={() => mutacionSalir.mutate()}
              cargando={mutacionSalir.isPending}
              style={{ justifyContent: 'flex-start' }}
            >
              <IconoSalir tam={18} />
              Cerrar sesión
            </Boton>
          </div>
        </aside>

        <div className={estilos.areaContenido}>
          <header className={estilos.cabeceraMovil}>
            <div>
              <p className={estilos.nombreNegocio}>{negocio.nombre}</p>
              <p className={estilos.rolUsuario}>{usuario.nombre}</p>
            </div>
            <Boton
              variante="fantasma"
              compacto
              onClick={() => mutacionSalir.mutate()}
              cargando={mutacionSalir.isPending}
              aria-label="Cerrar sesión"
            >
              <IconoSalir tam={18} />
              Salir
            </Boton>
          </header>

          <main id="contenido-principal" tabIndex={-1} className={estilos.contenido}>
            <Outlet />
          </main>
        </div>

        <nav className={estilos.barraInferior} aria-label="Navegación móvil">
          {ENLACES_PRINCIPALES.map(({ ruta, etiqueta, Icono }) => (
            <NavLink
              key={ruta}
              to={ruta}
              onClick={() => setMasAbierto(false)}
              className={({ isActive }) =>
                `${estilos.itemMovil} ${isActive ? estilos.itemMovilActivo : ''}`
              }
            >
              <Icono tam={20} />
              <span>{etiqueta}</span>
            </NavLink>
          ))}
          {esAdmin ? (
            <button
              type="button"
              className={`${estilos.itemMovil} ${masAbierto ? estilos.itemMovilActivo : ''}`}
              aria-expanded={masAbierto}
              onClick={() => setMasAbierto((v) => !v)}
            >
              <IconoAjustes tam={20} />
              <span>Gestión</span>
            </button>
          ) : null}
        </nav>

        {esAdmin && masAbierto ? (
          <nav className={estilos.menuMas} aria-label="Más secciones de administración">
            {ENLACES_ADMIN.map(({ ruta, etiqueta, Icono }) => (
              <NavLink
                key={ruta}
                to={ruta}
                onClick={() => setMasAbierto(false)}
                className={({ isActive }) =>
                  `${estilos.enlaceNav} ${isActive ? estilos.enlaceNavActivo : ''}`
                }
              >
                <Icono tam={18} />
                {etiqueta}
              </NavLink>
            ))}
          </nav>
        ) : null}
      </div>
    </ContextoPanel.Provider>
  );
}

export function RutaAdmin({ children }: { children: ReactNode }) {
  const { usuario } = usarPanel();
  if (usuario.rol !== 'ADMIN') {
    return (
      <EstadoVacio
        titulo="Sección reservada para administración"
        descripcion="Tu cuenta tiene rol de empleado y solo puede consultar la agenda, los clientes y el resumen."
        accion={
          <Link to="/panel/agenda" style={{ fontWeight: 600 }}>
            Volver a la agenda
          </Link>
        }
      />
    );
  }
  return <>{children}</>;
}
