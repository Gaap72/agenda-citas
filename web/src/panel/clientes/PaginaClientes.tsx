// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { formatearTelefono } from '@agenda/compartido';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { usarApi } from '../../api/contexto.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoTexto } from '../../componentes/Campo.tsx';
import { Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import { IconoDerecha, IconoIzquierda } from '../../componentes/Iconos.tsx';
import { usarValorConEspera } from '../../lib/espera.ts';
import { formatearFechaYAnio } from '../../lib/fechas.ts';
import { usarConsultaMedios } from '../../lib/medios.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Clientes.module.css';

function leerPaginaUrl(valor: string | null): number {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export function PaginaClientes() {
  const api = usarApi();
  const { negocio } = usarPanel();
  const ubicacion = useLocation();
  const [parametros, setParametros] = useSearchParams();
  const esMovil = usarConsultaMedios('(max-width: 700px)');

  usarTituloPagina(`Clientes · ${negocio.nombre}`);

  const buscarUrl = parametros.get('buscar') ?? '';
  const pagina = leerPaginaUrl(parametros.get('pagina'));

  const [edicion, setEdicion] = useState<{ base: string; valor: string } | null>(null);
  const buscarInput = edicion && edicion.base === buscarUrl ? edicion.valor : buscarUrl;
  const buscarDiferido = usarValorConEspera(buscarInput, 300);

  // Refleja la búsqueda diferida en la URL (reiniciando a página 1 al cambiar el término).
  useEffect(() => {
    const limpio = buscarDiferido.trim();
    if (limpio === buscarUrl) return;
    const siguiente = new URLSearchParams(parametros);
    if (limpio) siguiente.set('buscar', limpio);
    else siguiente.delete('buscar');
    siguiente.delete('pagina');
    setParametros(siguiente, { replace: true });
  }, [buscarDiferido, buscarUrl, parametros, setParametros]);

  function cambiarPagina(nuevaPagina: number) {
    const siguiente = new URLSearchParams(parametros);
    if (nuevaPagina > 1) siguiente.set('pagina', String(nuevaPagina));
    else siguiente.delete('pagina');
    setParametros(siguiente, { replace: true });
  }

  const consulta = useQuery({
    queryKey: ['panel', 'clientes', buscarUrl, pagina],
    queryFn: () => api.panel.clientes({ buscar: buscarUrl, pagina }),
  });

  const datos = consulta.data;
  const totalPaginas = datos ? Math.max(1, Math.ceil(datos.total / datos.porPagina)) : 1;
  const rutaActual = `${ubicacion.pathname}${ubicacion.search}`;

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <h1 className={estilos.titulo}>Clientes</h1>
        <div className={estilos.buscador}>
          <CampoTexto
            id="buscar-clientes"
            etiqueta="Buscar por nombre o teléfono"
            type="search"
            placeholder="Ej. Sofía o 999 555"
            value={buscarInput}
            onChange={(e) => setEdicion({ base: buscarUrl, valor: e.target.value })}
          />
        </div>
      </div>

      {consulta.error ? (
        <EstadoError
          mensaje={consulta.error instanceof Error ? consulta.error.message : 'No pudimos cargar los clientes.'}
          alReintentar={() => void consulta.refetch()}
        />
      ) : consulta.isLoading ? (
        <div className={estilos.pagina} aria-label="Cargando clientes">
          <Esqueleto alto={44} />
          <Esqueleto alto={44} />
          <Esqueleto alto={44} />
        </div>
      ) : !datos || datos.clientes.length === 0 ? (
        <EstadoVacio
          titulo={buscarUrl ? 'Sin coincidencias' : 'Aún no hay clientes'}
          descripcion={
            buscarUrl
              ? `No encontramos clientes que coincidan con «${buscarUrl}». Prueba con otro nombre o número.`
              : 'Los clientes aparecerán aquí automáticamente cuando reserven en línea o los registres en una cita.'
          }
        />
      ) : (
        <>
          {esMovil ? (
            <ul className={estilos.listaMovil} aria-label="Lista de clientes">
              {datos.clientes.map((c) => (
                <li key={c.id} className={estilos.itemMovilCliente}>
                  <Link
                    to={`/panel/clientes/${c.id}`}
                    state={{ volverA: rutaActual }}
                    className={estilos.enlaceFilaMovil}
                  >
                    <span className={estilos.nombreMovil}>{c.nombre}</span>
                    <span className={`${estilos.metaMovilCliente} cifras`}>
                      <span>{formatearTelefono(c.telefono)}</span>
                      <span>
                        Última cita:{' '}
                        {c.ultimaCita ? formatearFechaYAnio(c.ultimaCita, negocio.zonaHoraria) : '—'}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className={estilos.tablaContenedor}>
              <table className={estilos.tabla}>
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Teléfono</th>
                    <th>Correo</th>
                    <th>Citas</th>
                    <th>Última cita</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.clientes.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link
                          to={`/panel/clientes/${c.id}`}
                          state={{ volverA: rutaActual }}
                          className={estilos.enlaceNombre}
                        >
                          {c.nombre}
                        </Link>
                      </td>
                      <td className="cifras">{formatearTelefono(c.telefono)}</td>
                      <td>{c.correo ?? '—'}</td>
                      <td className="cifras">{c.totalCitas}</td>
                      <td className="cifras">
                        {c.ultimaCita ? formatearFechaYAnio(c.ultimaCita, negocio.zonaHoraria) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <nav className={estilos.paginacion} aria-label="Paginación de clientes">
            <span className="cifras">
              Página {datos.pagina} de {totalPaginas} ({datos.total} en total)
            </span>
            <div className={estilos.controlesPagina}>
              <Boton
                variante="secundario"
                compacto
                disabled={datos.pagina <= 1}
                onClick={() => cambiarPagina(Math.max(1, pagina - 1))}
              >
                <IconoIzquierda tam={16} />
                Anterior
              </Boton>
              <Boton
                variante="secundario"
                compacto
                disabled={datos.pagina >= totalPaginas}
                onClick={() => cambiarPagina(Math.min(totalPaginas, pagina + 1))}
              >
                Siguiente
                <IconoDerecha tam={16} />
              </Boton>
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
