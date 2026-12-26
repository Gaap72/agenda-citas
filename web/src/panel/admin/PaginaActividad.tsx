// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { useQuery } from '@tanstack/react-query';
import { usarApi } from '../../api/contexto.tsx';
import { Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import { describirAuditoria } from '../../lib/auditoria.ts';
import { formatearFechaHoraConAnio } from '../../lib/fechas.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Admin.module.css';

export function PaginaActividad() {
  const api = usarApi();
  const { negocio } = usarPanel();
  usarTituloPagina(`Actividad · ${negocio.nombre}`);

  const consulta = useQuery({
    queryKey: ['admin', 'auditoria'],
    queryFn: () => api.admin.auditoria(),
  });

  const entradas = consulta.data ?? [];

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <div>
          <h1 className={estilos.titulo}>Actividad reciente</h1>
          <p className={estilos.subtitulo}>Historial de cambios hechos por el equipo y por los clientes.</p>
        </div>
      </div>

      {consulta.error ? (
        <EstadoError
          mensaje={consulta.error instanceof Error ? consulta.error.message : 'No pudimos cargar la actividad.'}
          alReintentar={() => void consulta.refetch()}
        />
      ) : consulta.isLoading ? (
        <div className={estilos.lista} aria-label="Cargando actividad">
          <Esqueleto alto={52} />
          <Esqueleto alto={52} />
          <Esqueleto alto={52} />
        </div>
      ) : entradas.length === 0 ? (
        <EstadoVacio
          titulo="Sin actividad registrada"
          descripcion="Los cambios en citas, servicios, horarios y cuentas aparecerán aquí conforme ocurran."
        />
      ) : (
        <ol className={estilos.lineaActividad} style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {entradas.map((entrada) => (
            <li key={entrada.id} className={estilos.itemActividad}>
              <span className={estilos.fraseActividad}>{describirAuditoria(entrada)}</span>
              <time className={`${estilos.fechaActividad} cifras`} dateTime={entrada.fecha}>
                {formatearFechaHoraConAnio(entrada.fecha, negocio.zonaHoraria)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
