// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { formatearPrecio } from '@agenda/compartido';
import type { FechaLocal } from '@agenda/compartido';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { usarApi } from '../../api/contexto.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoTexto } from '../../componentes/Campo.tsx';
import { Alerta, Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import {
  esFechaValida,
  formatearDiaMesCorto,
  formatearFechaCorta,
  hoyEnZona,
  mesAnterior,
  primerDiaMes,
  sumarDiasLocal,
} from '../../lib/fechas.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './PaginaResumen.module.css';

export function PaginaResumen() {
  const api = usarApi();
  const { negocio } = usarPanel();
  const [parametros, setParametros] = useSearchParams();
  const zona = negocio.zonaHoraria;
  const hoy = useMemo(() => hoyEnZona(zona), [zona]);

  usarTituloPagina(`Resumen · ${negocio.nombre}`);

  const desdeDefecto = useMemo(() => sumarDiasLocal(hoy, -29), [hoy]);
  const desdeParam = parametros.get('desde');
  const hastaParam = parametros.get('hasta');
  const desde: FechaLocal = desdeParam && esFechaValida(desdeParam) ? desdeParam : desdeDefecto;
  const hasta: FechaLocal = hastaParam && esFechaValida(hastaParam) ? hastaParam : hoy;

  function actualizarRango(nuevoDesde: FechaLocal, nuevoHasta: FechaLocal) {
    const siguiente = new URLSearchParams(parametros);
    if (nuevoDesde === desdeDefecto && nuevoHasta === hoy) {
      siguiente.delete('desde');
      siguiente.delete('hasta');
    } else {
      siguiente.set('desde', nuevoDesde);
      siguiente.set('hasta', nuevoHasta);
    }
    setParametros(siguiente, { replace: true });
  }

  const rangoValido = desde <= hasta;

  const consulta = useQuery({
    queryKey: ['panel', 'resumen', desde, hasta],
    enabled: rangoValido,
    queryFn: () => api.panel.resumen({ desde, hasta }),
  });

  const datos = consulta.data;
  const totalCitas = datos
    ? datos.citas.CONFIRMADA + datos.citas.ATENDIDA + datos.citas.NO_ASISTIO + datos.citas.CANCELADA
    : 0;

  const maxPorDia = useMemo(
    () => Math.max(1, ...(datos?.porDia.map((d) => d.citas) ?? [1])),
    [datos],
  );
  const maxPorServicio = useMemo(
    () => Math.max(1, ...(datos?.porServicio.map((s) => s.citas) ?? [1])),
    [datos],
  );

  const indicesEtiquetas = useMemo(() => {
    const total = datos?.porDia.length ?? 0;
    const set = new Set<number>();
    if (total === 0) return set;
    if (total <= 5) {
      for (let i = 0; i < total; i += 1) set.add(i);
      return set;
    }
    set.add(0);
    set.add(total - 1);
    const pasos = 4;
    for (let k = 1; k < pasos; k += 1) {
      set.add(Math.round((k * (total - 1)) / pasos));
    }
    return set;
  }, [datos?.porDia.length]);

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <h1 className={estilos.titulo}>Resumen</h1>
      </div>

      <section className={estilos.barraRango} aria-label="Selector de fechas">
        <div className={estilos.atajos}>
          <Boton variante="secundario" compacto onClick={() => actualizarRango(sumarDiasLocal(hoy, -6), hoy)}>
            Últimos 7 días
          </Boton>
          <Boton variante="secundario" compacto onClick={() => actualizarRango(sumarDiasLocal(hoy, -29), hoy)}>
            Últimos 30 días
          </Boton>
          <Boton variante="secundario" compacto onClick={() => actualizarRango(primerDiaMes(hoy), hoy)}>
            Este mes
          </Boton>
          <Boton
            variante="secundario"
            compacto
            onClick={() => {
              const ant = mesAnterior(hoy);
              actualizarRango(ant.desde, ant.hasta);
            }}
          >
            Mes pasado
          </Boton>
        </div>

        <div className={estilos.fechas}>
          <CampoTexto
            id="resumen-desde"
            etiqueta="Desde"
            type="date"
            value={desde}
            onChange={(e) => {
              if (e.target.value && esFechaValida(e.target.value)) {
                actualizarRango(e.target.value, hasta);
              }
            }}
          />
          <CampoTexto
            id="resumen-hasta"
            etiqueta="Hasta"
            type="date"
            value={hasta}
            error={!rangoValido ? 'Debe ser igual o posterior a «Desde»' : undefined}
            onChange={(e) => {
              if (e.target.value && esFechaValida(e.target.value)) {
                actualizarRango(desde, e.target.value);
              }
            }}
          />
        </div>
      </section>

      {!rangoValido ? (
        <Alerta tipo="aviso">
          La fecha «Hasta» debe ser igual o posterior a «Desde» para calcular el resumen.
        </Alerta>
      ) : consulta.error ? (
        <EstadoError
          mensaje={consulta.error instanceof Error ? consulta.error.message : 'No pudimos cargar el resumen.'}
          alReintentar={() => void consulta.refetch()}
        />
      ) : consulta.isLoading || !datos ? (
        <div className={estilos.indicadores} aria-label="Cargando indicadores">
          {Array.from({ length: 4 }, (_, i) => (
            <Esqueleto key={i} alto={108} />
          ))}
        </div>
      ) : (
        <>
          <section className={estilos.indicadores} aria-label="Indicadores principales">
            <article className={estilos.indicador}>
              <span className={estilos.etiquetaInd}>Citas en el periodo</span>
              <strong className={`${estilos.valorInd} cifras`}>{totalCitas}</strong>
              <div className={`${estilos.desgloseEstados} cifras`}>
                <span>Atendidas: {datos.citas.ATENDIDA}</span>
                <span>Confirmadas: {datos.citas.CONFIRMADA}</span>
                <span>No asistió: {datos.citas.NO_ASISTIO}</span>
                <span>Canceladas: {datos.citas.CANCELADA}</span>
              </div>
            </article>

            <article className={estilos.indicador}>
              <span className={estilos.etiquetaInd}>Ingresos cobrados</span>
              <strong className={`${estilos.valorInd} cifras`}>{formatearPrecio(datos.ingresosCentavos)}</strong>
              <span className={estilos.detalleInd}>Suma de citas atendidas</span>
            </article>

            <article className={estilos.indicador}>
              <span className={estilos.etiquetaInd}>Por cobrar</span>
              <strong className={`${estilos.valorInd} cifras`}>{formatearPrecio(datos.porCobrarCentavos)}</strong>
              <span className={estilos.detalleInd}>Citas confirmadas pendientes</span>
            </article>

            <article className={estilos.indicador}>
              <span className={estilos.etiquetaInd}>Ocupación</span>
              <strong className={`${estilos.valorInd} cifras`}>
                {datos.ocupacion !== null ? `${Math.round(datos.ocupacion * 100)} %` : 'Sin horario'}
              </strong>
              <span className={estilos.detalleInd}>
                Ausencias:{' '}
                <strong className="cifras">
                  {datos.tasaAusencias !== null ? `${Math.round(datos.tasaAusencias * 100)} %` : 'Sin datos'}
                </strong>
              </span>
            </article>
          </section>

          <div className={estilos.graficas}>
            <section className={estilos.tarjetaGrafica} aria-labelledby="grafica-por-dia">
              <h2 id="grafica-por-dia" className={estilos.tituloGrafica}>
                Citas por día
              </h2>
              {datos.porDia.length === 0 ? (
                <EstadoVacio
                  titulo="Sin actividad en este rango"
                  descripcion="Prueba seleccionar un periodo más amplio para ver el comportamiento diario."
                />
              ) : (
                <>
                  <svg
                    className={estilos.svgGrafica}
                    viewBox="0 0 360 190"
                    role="img"
                    aria-label="Gráfica de barras de citas por día"
                  >
                    <line x1="34" y1="156" x2="352" y2="156" stroke="var(--color-borde-fuerte)" strokeWidth="1" />
                    {datos.porDia.map((punto, idx) => {
                      const anchoArea = 310;
                      const paso = anchoArea / datos.porDia.length;
                      const anchoBarra = Math.max(4, Math.min(26, paso * 0.68));
                      const alto = (punto.citas / maxPorDia) * 126;
                      const x = 38 + idx * paso + (paso - anchoBarra) / 2;
                      const y = 156 - alto;
                      const mostrarEtiqueta = indicesEtiquetas.has(idx);
                      const ancla =
                        idx === 0 ? 'start' : idx === datos.porDia.length - 1 ? 'end' : 'middle';
                      const xTexto =
                        idx === 0 ? Math.max(36, x) : idx === datos.porDia.length - 1 ? Math.min(352, x + anchoBarra) : x + anchoBarra / 2;
                      return (
                        <g key={punto.fecha}>
                          <rect
                            x={x}
                            y={y}
                            width={anchoBarra}
                            height={Math.max(alto, 1)}
                            rx="3"
                            fill="var(--color-hoja)"
                          >
                            <title>
                              {formatearFechaCorta(punto.fecha)}: {punto.citas} citas
                            </title>
                          </rect>
                          {mostrarEtiqueta ? (
                            <text
                              x={xTexto}
                              y="176"
                              textAnchor={ancla}
                              fontSize="11.5"
                              fill="var(--color-texto-suave)"
                            >
                              {formatearDiaMesCorto(punto.fecha)}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                    <text x="28" y="34" textAnchor="end" fontSize="11" fill="var(--color-texto-tenue)">
                      {maxPorDia}
                    </text>
                    <text x="28" y="158" textAnchor="end" fontSize="11" fill="var(--color-texto-tenue)">
                      0
                    </text>
                  </svg>

                  {/* Tabla equivalente para lectores de pantalla */}
                  <table className="sr-only">
                    <caption>Citas por día del periodo seleccionado</caption>
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Citas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {datos.porDia.map((punto) => (
                        <tr key={punto.fecha}>
                          <td>{formatearFechaCorta(punto.fecha)}</td>
                          <td>{punto.citas}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </section>

            <section className={estilos.tarjetaGrafica} aria-labelledby="grafica-por-servicio">
              <h2 id="grafica-por-servicio" className={estilos.tituloGrafica}>
                Servicios más solicitados
              </h2>
              {datos.porServicio.length === 0 ? (
                <EstadoVacio
                  titulo="Sin citas por servicio"
                  descripcion="Cuando haya citas en el periodo elegido verás aquí el desglose por servicio."
                />
              ) : (
                <ul className={estilos.listaServicios}>
                  {datos.porServicio.map((item) => {
                    const anchoPorc = Math.max(4, Math.round((item.citas / maxPorServicio) * 100));
                    return (
                      <li key={item.servicioId} className={estilos.filaServicio}>
                        <div className={estilos.encabezadoServicio}>
                          <span className={estilos.nombreServicio}>{item.nombre}</span>
                          <span className={`${estilos.cifraServicio} cifras`}>
                            {item.citas} {item.citas === 1 ? 'cita' : 'citas'} ·{' '}
                            {formatearPrecio(item.ingresosCentavos)}
                          </span>
                        </div>
                        <div className={estilos.pistaBarra} aria-hidden="true">
                          <div className={estilos.rellenoBarra} style={{ width: `${anchoPorc}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
