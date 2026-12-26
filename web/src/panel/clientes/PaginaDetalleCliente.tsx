// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  camposConError,
  esquemaEditarCliente,
  formatearPrecio,
  formatearTelefono,
} from '@agenda/compartido';
import type { ClienteDetalle } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoArea, CampoTexto } from '../../componentes/Campo.tsx';
import { Alerta, Esqueleto, EstadoError, EstadoVacio, InsigniaEstado } from '../../componentes/Estados.tsx';
import { IconoIzquierda } from '../../componentes/Iconos.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { separarErroresCampo } from '../../lib/errores.ts';
import { formatearFechaHoraConAnio, formatearFechaYAnio } from '../../lib/fechas.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Clientes.module.css';

const CONTROLES_CLIENTE = ['nombre', 'correo', 'notas'] as const;

interface EstadoVolver {
  volverA?: string;
}

function FormularioCliente({ cliente }: { cliente: ClienteDetalle }) {
  const api = usarApi();
  const consultas = useQueryClient();
  const { notificar } = usarAvisos();

  const [nombre, setNombre] = useState(cliente.nombre);
  const [correo, setCorreo] = useState(cliente.correo ?? '');
  const [notas, setNotas] = useState(cliente.notas);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacion = useMutation({
    mutationFn: (datos: Parameters<typeof api.panel.editarCliente>[1]) =>
      api.panel.editarCliente(cliente.id, datos),
    onSuccess: (actualizado) => {
      consultas.setQueryData(['panel', 'cliente', cliente.id], actualizado);
      void invalidarPorCambio(consultas, 'cliente');
      notificar('Ficha del cliente guardada.');
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        const separados = separarErroresCampo(err.campos, CONTROLES_CLIENTE);
        setErrores(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudieron guardar los datos.');
    },
  });

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const entrada = { nombre, correo, notas };
    const validacion = esquemaEditarCliente.safeParse(entrada);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_CLIENTE);
      setErrores(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }
    setErrores({});
    setErrorGeneral(null);
    mutacion.mutate(entrada);
  }

  return (
    <form className={estilos.tarjeta} onSubmit={manejarEnvio} noValidate>
      <h2>Datos y notas</h2>
      {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

      <CampoTexto
        id="cliente-nombre"
        etiqueta="Nombre"
        required
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        error={errores.nombre}
      />

      <CampoTexto
        id="cliente-telefono"
        etiqueta="Teléfono"
        value={formatearTelefono(cliente.telefono)}
        disabled
        ayuda="El teléfono identifica la ficha del cliente."
      />

      <CampoTexto
        id="cliente-correo"
        etiqueta="Correo electrónico"
        type="email"
        opcional
        value={correo}
        onChange={(e) => setCorreo(e.target.value)}
        error={errores.correo}
      />

      <CampoArea
        id="cliente-notas"
        etiqueta="Notas internas"
        opcional
        placeholder="Preferencias, alergias o recordatorios del equipo"
        value={notas}
        onChange={(e) => setNotas(e.target.value)}
        error={errores.notas}
      />

      <Boton type="submit" variante="primario" cargando={mutacion.isPending} textoCargando="Guardando…">
        Guardar cambios
      </Boton>
    </form>
  );
}

export function PaginaDetalleCliente() {
  const { id = '' } = useParams();
  const ubicacion = useLocation();
  const estado = (ubicacion.state as EstadoVolver | null) ?? null;
  const destinoVolver = estado?.volverA && estado.volverA.startsWith('/panel/clientes') ? estado.volverA : '/panel/clientes';
  const api = usarApi();
  const { negocio } = usarPanel();

  const consulta = useQuery({
    queryKey: ['panel', 'cliente', id],
    enabled: Boolean(id),
    queryFn: () => api.panel.cliente(id),
  });

  const cliente = consulta.data;
  usarTituloPagina(cliente ? `${cliente.nombre} · Clientes` : 'Cliente');

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <div>
          <Link to={destinoVolver} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--tam-sm)' }}>
            <IconoIzquierda tam={16} />
            Volver a clientes
          </Link>
          <h1 className={estilos.titulo} style={{ marginTop: 4 }}>
            {cliente ? cliente.nombre : 'Ficha de cliente'}
          </h1>
          {cliente ? (
            <p className={estilos.metaItem}>
              Registrado el {formatearFechaYAnio(cliente.creadoEn, negocio.zonaHoraria)}
            </p>
          ) : null}
        </div>
      </div>

      {consulta.error ? (
        <EstadoError
          mensaje={consulta.error instanceof Error ? consulta.error.message : 'No pudimos cargar al cliente.'}
          alReintentar={() => void consulta.refetch()}
        />
      ) : consulta.isLoading || !cliente ? (
        <div className={estilos.pagina} aria-label="Cargando ficha de cliente">
          <Esqueleto alto={180} />
          <Esqueleto alto={240} />
        </div>
      ) : (
        <div className={estilos.fichaDoble}>
          <FormularioCliente key={cliente.id} cliente={cliente} />

          <section className={estilos.tarjeta} aria-labelledby="historial-citas">
            <h2 id="historial-citas">Historial de citas ({cliente.citas.length})</h2>
            {cliente.citas.length === 0 ? (
              <EstadoVacio
                titulo="Sin citas registradas"
                descripcion="Cuando este cliente tenga citas aparecerán aquí en orden cronológico."
              />
            ) : (
              <div className={estilos.listaHistorial}>
                {cliente.citas.map((cita) => (
                  <article key={cita.id} className={estilos.itemHistorial}>
                    <div className={estilos.detalleItem}>
                      <strong>
                        #{cita.folio} · {cita.servicio.nombre}
                      </strong>
                      <span className={`${estilos.metaItem} cifras`}>
                        {formatearFechaHoraConAnio(cita.inicio, negocio.zonaHoraria)} · {cita.profesional.nombre} ·{' '}
                        {formatearPrecio(cita.precioCentavos)}
                      </span>
                      {cita.notas ? (
                        <span className={estilos.metaItem}>Nota del cliente: {cita.notas}</span>
                      ) : null}
                      {cita.notasInternas ? (
                        <span className={estilos.metaItem}>Nota interna: {cita.notasInternas}</span>
                      ) : null}
                    </div>
                    <InsigniaEstado estado={cita.estado} />
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
