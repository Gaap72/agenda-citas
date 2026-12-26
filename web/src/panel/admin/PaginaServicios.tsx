// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  camposConError,
  esquemaServicio,
  formatearDuracion,
  formatearPrecio,
} from '@agenda/compartido';
import type { ServicioPanel } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoArea, CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta, Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import { IconoMas } from '../../componentes/Iconos.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { separarErroresCampo } from '../../lib/errores.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Admin.module.css';

const CONTROLES_SERVICIO = ['nombre', 'descripcion', 'duracionMin', 'precioCentavos', 'orden'] as const;

function DialogoServicio({
  servicio,
  siguienteOrden,
  alCerrar,
}: {
  servicio: ServicioPanel | null;
  siguienteOrden: number;
  alCerrar: () => void;
}) {
  const api = usarApi();
  const consultas = useQueryClient();
  const { notificar } = usarAvisos();

  const [nombre, setNombre] = useState(servicio?.nombre ?? '');
  const [descripcion, setDescripcion] = useState(servicio?.descripcion ?? '');
  const [duracionMin, setDuracionMin] = useState(String(servicio?.duracionMin ?? 45));
  const [precioPesos, setPrecioPesos] = useState(
    servicio ? (servicio.precioCentavos / 100).toFixed(2) : '250.00',
  );
  const [orden, setOrden] = useState(String(servicio?.orden ?? siguienteOrden));
  const [activo, setActivo] = useState(servicio?.activo ?? true);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacion = useMutation({
    mutationFn: (datos: Parameters<typeof api.admin.crearServicio>[0]) =>
      servicio ? api.admin.editarServicio(servicio.id, datos) : api.admin.crearServicio(datos),
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'servicio');
      notificar(servicio ? 'Servicio actualizado.' : 'Servicio creado.');
      alCerrar();
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        const separados = separarErroresCampo(err.campos, CONTROLES_SERVICIO);
        setErrores(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo guardar el servicio.');
    },
  });

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const pesos = Number(precioPesos.replace(',', '.'));
    const entrada = {
      nombre,
      descripcion,
      duracionMin: Number(duracionMin),
      precioCentavos: Number.isFinite(pesos) ? Math.round(pesos * 100) : -1,
      orden: Number(orden),
      activo,
    };
    const validacion = esquemaServicio.safeParse(entrada);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_SERVICIO);
      setErrores(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }
    setErrores({});
    setErrorGeneral(null);
    mutacion.mutate(entrada);
  }

  return (
    <Dialogo abierto titulo={servicio ? 'Editar servicio' : 'Nuevo servicio'} alCerrar={alCerrar}>
      <form className={estilos.formulario} onSubmit={manejarEnvio} noValidate>
        {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

        <CampoTexto
          id="servicio-nombre"
          etiqueta="Nombre"
          required
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          error={errores.nombre}
        />

        <CampoArea
          id="servicio-desc"
          etiqueta="Descripción"
          opcional
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          error={errores.descripcion}
        />

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="servicio-duracion"
            etiqueta="Duración (minutos)"
            type="number"
            min={5}
            max={600}
            required
            value={duracionMin}
            onChange={(e) => setDuracionMin(e.target.value)}
            error={errores.duracionMin}
          />
          <CampoTexto
            id="servicio-precio"
            etiqueta="Precio (MXN)"
            type="number"
            step="0.01"
            min={0}
            required
            value={precioPesos}
            onChange={(e) => setPrecioPesos(e.target.value)}
            error={errores.precioCentavos}
          />
        </div>

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="servicio-orden"
            etiqueta="Orden"
            type="number"
            min={0}
            max={999}
            value={orden}
            onChange={(e) => setOrden(e.target.value)}
            error={errores.orden}
          />
          <label className={estilos.casilla} style={{ alignSelf: 'end' }}>
            <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
            Visible para reservar
          </label>
        </div>

        <div className={estilos.pieDialogo}>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" variante="primario" cargando={mutacion.isPending} textoCargando="Guardando…">
            Guardar servicio
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}

export function PaginaServicios() {
  const api = usarApi();
  const { negocio } = usarPanel();
  usarTituloPagina(`Servicios · ${negocio.nombre}`);

  const [editando, setEditando] = useState<ServicioPanel | 'nuevo' | null>(null);

  const consulta = useQuery({
    queryKey: ['panel', 'servicios'],
    queryFn: () => api.panel.servicios(),
  });

  const servicios = consulta.data ?? [];

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <div>
          <h1 className={estilos.titulo}>Servicios</h1>
          <p className={estilos.subtitulo}>Catálogo que pueden elegir los clientes al reservar.</p>
        </div>
        <Boton variante="primario" onClick={() => setEditando('nuevo')}>
          <IconoMas tam={16} />
          Nuevo servicio
        </Boton>
      </div>

      {consulta.error ? (
        <EstadoError
          mensaje={consulta.error instanceof Error ? consulta.error.message : 'No pudimos cargar los servicios.'}
          alReintentar={() => void consulta.refetch()}
        />
      ) : consulta.isLoading ? (
        <div className={estilos.lista} aria-label="Cargando servicios">
          <Esqueleto alto={76} />
          <Esqueleto alto={76} />
          <Esqueleto alto={76} />
        </div>
      ) : servicios.length === 0 ? (
        <EstadoVacio
          titulo="Todavía no hay servicios"
          descripcion="Crea el primer servicio con su duración y precio para abrir las reservas."
          accion={
            <Boton variante="primario" onClick={() => setEditando('nuevo')}>
              Crear primer servicio
            </Boton>
          }
        />
      ) : (
        <div className={estilos.lista}>
          {servicios.map((s) => (
            <article key={s.id} className={`${estilos.tarjeta} ${!s.activo ? estilos.tarjetaInactiva : ''}`}>
              <div className={estilos.info}>
                <div className={estilos.filaTitulo}>
                  <h2 className={estilos.nombre}>{s.nombre}</h2>
                  {!s.activo ? <span className={estilos.etiquetaInactiva}>Inactivo</span> : null}
                </div>
                {s.descripcion ? <p className={estilos.meta}>{s.descripcion}</p> : null}
                <p className={`${estilos.meta} cifras`}>
                  {formatearDuracion(s.duracionMin)} · {formatearPrecio(s.precioCentavos)}
                </p>
              </div>
              <Boton variante="secundario" compacto onClick={() => setEditando(s)}>
                Editar
              </Boton>
            </article>
          ))}
        </div>
      )}

      {editando !== null ? (
        <DialogoServicio
          servicio={editando === 'nuevo' ? null : editando}
          siguienteOrden={servicios.length}
          alCerrar={() => setEditando(null)}
        />
      ) : null}
    </div>
  );
}
