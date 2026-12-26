// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { camposConError, esquemaCrearUsuario, esquemaEditarUsuario } from '@agenda/compartido';
import type { ProfesionalPanel, Rol, UsuarioPanel } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoSelector, CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta, Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import { IconoMas } from '../../componentes/Iconos.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { separarErroresCampo } from '../../lib/errores.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Admin.module.css';

const CONTROLES_USUARIO = ['nombre', 'correo', 'clave', 'rol', 'profesionalId'] as const;

function DialogoUsuario({
  usuario,
  profesionales,
  alCerrar,
}: {
  usuario: UsuarioPanel | null;
  profesionales: readonly ProfesionalPanel[];
  alCerrar: () => void;
}) {
  const api = usarApi();
  const consultas = useQueryClient();
  const { notificar } = usarAvisos();

  const [correo, setCorreo] = useState(usuario?.correo ?? '');
  const [nombre, setNombre] = useState(usuario?.nombre ?? '');
  const [clave, setClave] = useState('');
  const [rol, setRol] = useState<Rol>(usuario?.rol ?? 'EMPLEADO');
  const [profesionalId, setProfesionalId] = useState(usuario?.profesionalId ?? '');
  const [activo, setActivo] = useState(usuario?.activo ?? true);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacionCrear = useMutation({
    mutationFn: api.admin.crearUsuario,
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'usuario');
      notificar('Usuario creado.');
      alCerrar();
    },
    onError: manejarError,
  });

  const mutacionEditar = useMutation({
    mutationFn: (cambios: Parameters<typeof api.admin.editarUsuario>[1]) =>
      api.admin.editarUsuario(usuario!.id, cambios),
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'usuario');
      notificar('Usuario actualizado.');
      alCerrar();
    },
    onError: manejarError,
  });

  function manejarError(err: unknown) {
    if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
      const separados = separarErroresCampo(err.campos, CONTROLES_USUARIO);
      setErrores(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }
    setErrorGeneral(err instanceof Error ? err.message : 'No se pudo guardar el usuario.');
  }

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!usuario) {
      const entrada = { correo, nombre, clave, rol, profesionalId: profesionalId || null };
      const validacion = esquemaCrearUsuario.safeParse(entrada);
      if (!validacion.success) {
        const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_USUARIO);
        setErrores(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrores({});
      setErrorGeneral(null);
      mutacionCrear.mutate(entrada);
      return;
    }

    const cambios: Parameters<typeof api.admin.editarUsuario>[1] = {
      nombre,
      rol,
      activo,
      profesionalId: profesionalId || null,
    };
    if (clave.trim()) {
      cambios.clave = clave;
    }
    const validacion = esquemaEditarUsuario.safeParse(cambios);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_USUARIO);
      setErrores(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }
    setErrores({});
    setErrorGeneral(null);
    mutacionEditar.mutate(cambios);
  }

  const guardando = mutacionCrear.isPending || mutacionEditar.isPending;

  return (
    <Dialogo abierto titulo={usuario ? 'Editar usuario' : 'Nuevo usuario'} alCerrar={alCerrar}>
      <form className={estilos.formulario} onSubmit={manejarEnvio} noValidate>
        {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

        <CampoTexto
          id="usuario-nombre"
          etiqueta="Nombre"
          required
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          error={errores.nombre}
        />

        <CampoTexto
          id="usuario-correo"
          etiqueta="Correo electrónico"
          type="email"
          required
          disabled={Boolean(usuario)}
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          error={errores.correo}
        />

        <CampoTexto
          id="usuario-clave"
          etiqueta={usuario ? 'Nueva contraseña' : 'Contraseña'}
          opcional={Boolean(usuario)}
          type="password"
          autoComplete="new-password"
          ayuda={
            usuario
              ? 'Déjala en blanco si no quieres cambiarla (mínimo 10 caracteres si escribes una nueva).'
              : 'Mínimo 10 caracteres.'
          }
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          error={errores.clave}
        />

        <div className={estilos.filaDoble}>
          <CampoSelector
            id="usuario-rol"
            etiqueta="Rol"
            value={rol}
            onChange={(e) => setRol(e.target.value as Rol)}
            error={errores.rol}
          >
            <option value="EMPLEADO">Empleado</option>
            <option value="ADMIN">Administración</option>
          </CampoSelector>

          <CampoSelector
            id="usuario-profesional"
            etiqueta="Profesional vinculado"
            opcional
            value={profesionalId}
            onChange={(e) => setProfesionalId(e.target.value)}
            error={errores.profesionalId}
          >
            <option value="">Ninguno</option>
            {profesionales.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </CampoSelector>
        </div>

        {usuario ? (
          <label className={estilos.casilla}>
            <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
            Cuenta activa
          </label>
        ) : null}

        <div className={estilos.pieDialogo}>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" variante="primario" cargando={guardando} textoCargando="Guardando…">
            Guardar usuario
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}

export function PaginaUsuarios() {
  const api = usarApi();
  const { negocio } = usarPanel();
  usarTituloPagina(`Usuarios · ${negocio.nombre}`);

  const [editando, setEditando] = useState<UsuarioPanel | 'nuevo' | null>(null);

  const consultaUsuarios = useQuery({
    queryKey: ['admin', 'usuarios'],
    queryFn: () => api.admin.usuarios(),
  });

  const consultaProf = useQuery({
    queryKey: ['panel', 'profesionales'],
    queryFn: () => api.panel.profesionales(),
  });

  const usuarios = consultaUsuarios.data ?? [];
  const profesionales = consultaProf.data ?? [];

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <div>
          <h1 className={estilos.titulo}>Usuarios</h1>
          <p className={estilos.subtitulo}>Cuentas con acceso al panel y sus permisos.</p>
        </div>
        <Boton variante="primario" onClick={() => setEditando('nuevo')}>
          <IconoMas tam={16} />
          Nuevo usuario
        </Boton>
      </div>

      {consultaUsuarios.error ? (
        <EstadoError
          mensaje={
            consultaUsuarios.error instanceof Error
              ? consultaUsuarios.error.message
              : 'No pudimos cargar los usuarios.'
          }
          alReintentar={() => void consultaUsuarios.refetch()}
        />
      ) : consultaUsuarios.isLoading ? (
        <div className={estilos.lista} aria-label="Cargando usuarios">
          <Esqueleto alto={72} />
          <Esqueleto alto={72} />
        </div>
      ) : usuarios.length === 0 ? (
        <EstadoVacio
          titulo="No hay usuarios registrados"
          descripcion="Crea cuentas para el equipo según su rol."
        />
      ) : (
        <div className={estilos.lista}>
          {usuarios.map((u) => {
            const prof = profesionales.find((p) => p.id === u.profesionalId);
            return (
              <article key={u.id} className={`${estilos.tarjeta} ${!u.activo ? estilos.tarjetaInactiva : ''}`}>
                <div className={estilos.info}>
                  <div className={estilos.filaTitulo}>
                    <h2 className={estilos.nombre}>{u.nombre}</h2>
                    <span className={estilos.etiquetaInactiva}>
                      {u.rol === 'ADMIN' ? 'Administración' : 'Empleado'}
                    </span>
                    {!u.activo ? <span className={estilos.etiquetaInactiva}>Inactivo</span> : null}
                  </div>
                  <p className={estilos.meta}>
                    {u.correo}
                    {prof ? ` · Vinculado a ${prof.nombre}` : ''}
                  </p>
                </div>
                <Boton variante="secundario" compacto onClick={() => setEditando(u)}>
                  Editar
                </Boton>
              </article>
            );
          })}
        </div>
      )}

      {editando !== null ? (
        <DialogoUsuario
          usuario={editando === 'nuevo' ? null : editando}
          profesionales={profesionales}
          alCerrar={() => setEditando(null)}
        />
      ) : null}
    </div>
  );
}
