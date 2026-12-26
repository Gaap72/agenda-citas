// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { camposConError, esquemaEntrar } from '@agenda/compartido';
import type { Rol } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ErrorApi } from '../api/api.ts';
import { usarEntornoApi } from '../api/contexto.tsx';
import { Boton } from '../componentes/Boton.tsx';
import { CampoTexto } from '../componentes/Campo.tsx';
import { Alerta } from '../componentes/Estados.tsx';
import { limpiarCachePrivada } from '../lib/cache.ts';
import { separarErroresCampo } from '../lib/errores.ts';
import { usarTituloPagina } from '../lib/titulo.ts';
import estilos from './PaginaEntrar.module.css';

interface EstadoOrigen {
  desde?: string;
}

interface UsuarioDemoItem {
  readonly correo: string;
  readonly clave: string;
  readonly nombre: string;
  readonly rol: Rol;
}

const CONTROLES_ENTRAR = ['correo', 'clave'] as const;

export function PaginaEntrar() {
  const { api, esDemo } = usarEntornoApi();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const origen = (ubicacion.state as EstadoOrigen | null)?.desde;
  const destino = origen && origen.startsWith('/panel') ? origen : '/panel/agenda';

  usarTituloPagina('Iniciar sesión · Panel');

  const consultaSesion = useQuery({
    queryKey: ['sesion'],
    queryFn: () => api.sesion.actual(),
  });

  // Asegura que no quede caché privada de una sesión caducada al mostrar el acceso.
  useEffect(() => {
    if (!consultaSesion.data) {
      limpiarCachePrivada(consultas);
    }
  }, [consultaSesion.data, consultas]);

  const consultaNegocioPublico = useQuery({
    queryKey: ['publico', 'negocio'],
    enabled: !esDemo,
    queryFn: () => api.publico.negocio(),
  });

  const mostrarDemo = esDemo || Boolean(consultaNegocioPublico.data?.modoDemo);
  const [usuariosDemo, setUsuariosDemo] = useState<readonly UsuarioDemoItem[]>([]);

  // Carga USUARIOS_DEMO solo bajo demanda para no arrastrar la semilla al paquete principal.
  useEffect(() => {
    if (!mostrarDemo) return;
    let cancelado = false;
    void import('@agenda/compartido').then((mod) => {
      if (!cancelado) setUsuariosDemo(mod.USUARIOS_DEMO);
    });
    return () => {
      cancelado = true;
    };
  }, [mostrarDemo]);

  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacionEntrar = useMutation({
    mutationFn: api.sesion.entrar,
    onSuccess: (usuario) => {
      limpiarCachePrivada(consultas);
      consultas.setQueryData(['sesion'], usuario);
      navegar(destino, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        const separados = separarErroresCampo(err.campos, CONTROLES_ENTRAR);
        setErroresCampo(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No pudimos iniciar sesión.');
    },
  });

  if (consultaSesion.data) {
    return <Navigate to={destino} replace />;
  }

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const entrada = { correo, clave };
    const validacion = esquemaEntrar.safeParse(entrada);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_ENTRAR);
      setErroresCampo(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }
    setErroresCampo({});
    setErrorGeneral(null);
    mutacionEntrar.mutate(entrada);
  }

  function usarAccesoDemo(correoDemo: string, claveDemo: string) {
    setCorreo(correoDemo);
    setClave(claveDemo);
    setErroresCampo({});
    setErrorGeneral(null);
    mutacionEntrar.mutate({ correo: correoDemo, clave: claveDemo });
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className={estilos.pagina}>
      <section className={estilos.tarjeta} aria-labelledby="titulo-entrar">
        <div className={estilos.encabezado}>
          <h1 id="titulo-entrar" className={estilos.titulo}>
            Panel de administración
          </h1>
          <p className={estilos.subtitulo}>Ingresa con tu correo y contraseña del equipo.</p>
        </div>

        {mostrarDemo && usuariosDemo.length > 0 ? (
          <section className={estilos.cajaDemo} aria-label="Accesos de demostración">
            <h2 className={estilos.tituloDemo}>Prueba el panel con un clic</h2>
            {usuariosDemo.map((u) => (
              <div key={u.correo} className={estilos.filaDemo}>
                <div className={estilos.datosDemo}>
                  <strong>
                    {u.nombre} ({u.rol === 'ADMIN' ? 've todo' : 've solo su agenda'})
                  </strong>
                </div>
                <Boton
                  variante="secundario"
                  compacto
                  disabled={mutacionEntrar.isPending}
                  onClick={() => usarAccesoDemo(u.correo, u.clave)}
                >
                  Entrar como {u.nombre.split(' ')[0]}
                </Boton>
              </div>
            ))}
          </section>
        ) : null}

        <form className={estilos.formulario} onSubmit={manejarEnvio} noValidate>
          {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

          <CampoTexto
            id="entrar-correo"
            etiqueta="Correo electrónico"
            type="email"
            autoComplete="username"
            required
            value={correo}
            onChange={(e) => {
              setCorreo(e.target.value);
              if (erroresCampo.correo) setErroresCampo((p) => ({ ...p, correo: '' }));
            }}
            error={erroresCampo.correo || undefined}
          />

          <CampoTexto
            id="entrar-clave"
            etiqueta="Contraseña"
            type="password"
            autoComplete="current-password"
            required
            value={clave}
            onChange={(e) => {
              setClave(e.target.value);
              if (erroresCampo.clave) setErroresCampo((p) => ({ ...p, clave: '' }));
            }}
            error={erroresCampo.clave || undefined}
          />

          <Boton
            type="submit"
            variante="primario"
            anchoCompleto
            cargando={mutacionEntrar.isPending}
            textoCargando="Entrando…"
          >
            Entrar al panel
          </Boton>
        </form>

        <p className={estilos.volver}>
          <Link to="/">Volver a la página de reservas</Link>
        </p>
      </section>
    </main>
  );
}
