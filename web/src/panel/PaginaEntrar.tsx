import { USUARIOS_DEMO, camposConError, esquemaEntrar } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ErrorApi } from '../api/api.ts';
import { usarEntornoApi } from '../api/contexto.tsx';
import { Boton } from '../componentes/Boton.tsx';
import { CampoTexto } from '../componentes/Campo.tsx';
import { Alerta } from '../componentes/Estados.tsx';
import { usarTituloPagina } from '../lib/titulo.ts';
import estilos from './PaginaEntrar.module.css';

interface EstadoOrigen {
  desde?: string;
}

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

  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacionEntrar = useMutation({
    mutationFn: api.sesion.entrar,
    onSuccess: (usuario) => {
      consultas.setQueryData(['sesion'], usuario);
      navegar(destino, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        setErroresCampo(err.campos);
        setErrorGeneral(null);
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
      setErroresCampo(camposConError(validacion.error));
      setErrorGeneral(null);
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
    <main id="contenido-principal" className={estilos.pagina}>
      <section className={estilos.tarjeta} aria-labelledby="titulo-entrar">
        <div className={estilos.encabezado}>
          <h1 id="titulo-entrar" className={estilos.titulo}>
            Panel de administración
          </h1>
          <p className={estilos.subtitulo}>Ingresa con tu correo y contraseña del equipo.</p>
        </div>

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

        {esDemo ? (
          <section className={estilos.cajaDemo} aria-label="Accesos de demostración">
            <h2 className={estilos.tituloDemo}>Accesos de demostración</h2>
            {USUARIOS_DEMO.map((u) => (
              <div key={u.correo} className={estilos.filaDemo}>
                <div className={estilos.datosDemo}>
                  <strong>
                    {u.nombre} ({u.rol === 'ADMIN' ? 'Administración' : 'Empleado'})
                  </strong>
                  <span>{u.correo}</span>
                </div>
                <Boton
                  variante="secundario"
                  compacto
                  disabled={mutacionEntrar.isPending}
                  onClick={() => usarAccesoDemo(u.correo, u.clave)}
                >
                  Usar acceso
                </Boton>
              </div>
            ))}
          </section>
        ) : null}

        <p className={estilos.volver}>
          <Link to="/">Volver a la página de reservas</Link>
        </p>
      </section>
    </main>
  );
}
