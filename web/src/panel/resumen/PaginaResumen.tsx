import { formatearPrecio, sumarDias } from '@agenda/compartido';
import type { FechaLocal } from '@agenda/compartido';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { usarApi } from '../../api/contexto.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoTexto } from '../../componentes/Campo.tsx';
import { Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import {
  formatearFechaCorta,
  hoyEnZona,
  mesAnterior,
  primerDiaMes,
} from '../../lib/fechas.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './PaginaResumen.module.css';

export function PaginaResumen() {
  const api = usarApi();
  const { negocio } = usarPanel();
  const zona = negocio.zonaHoraria;
  const hoy = useMemo(() => hoyEnZona(zona), [zona]);

  usarTituloPagina(`Resumen · ${negocio.nombre}`);

  const [desde, setDesde] = useState<FechaLocal>(() => sumarDias(hoy, -29));
  const [hasta, setHasta] = useState<FechaLocal>(hoy);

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

  function aplicarAtajo(nuevoDesde: FechaLocal, nuevoHasta: FechaLocal) {
    setDesde(nuevoDesde);
    setHasta(nuevoHasta);
  }

  const maxPorDia = useMemo(
    () => Math.max(1, ...(datos?.porDia.map((d) => d.citas) ?? [1])),
    [datos],
  );
  const maxPorServicio = useMemo(
    () => Math.max(1, ...(datos?.porServicio.map((s) => s.citas) ?? [1])),
    [datos],
  );

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <h1 className={estilos.titulo}>Resumen</h1>
      </div>

      <section className={estilos.barraRango} aria-label="Selector de fechas">
        <div className={estilos.atajos}>
          <Boton variante="secundario" compacto onClick={() => aplicarAtajo(sumarDias(hoy, -6), hoy)}>
            Últimos 7 días
          </Boton>
          <Boton variante="secundario" compacto onClick={() => aplicarAtajo(sumarDias(hoy, -29), hoy)}>
            Últimos 30 días
          </Boton>
          <Boton variante="secundario" compacto onClick={() => aplicarAtajo(primerDiaMes(hoy), hoy)}>
            Este mes
          </Boton>
          <Boton
            variante="secundario"
            compacto
            onClick={() => {
              const ant = mesAnterior(hoy);
              aplicarAtajo(ant.desde, ant.hasta);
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
              if (e.target.value) setDesde(e.target.value);
            }}
          />
          <CampoTexto
            id="resumen-hasta"
            etiqueta="Hasta"
            type="date"
            value={hasta}
            error={!rangoValido ? 'Debe ser igual o posterior a «Desde»' : undefined}
            onChange={(e) => {
              if (e.target.value) setHasta(e.target.value);
            }}
          />
        </div>
      </section>

      {consulta.error ? (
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
                    viewBox="0 0 480 200"
                    role="img"
                    aria-label="Gráfica de barras de citas por día"
                  >
                    <line x1="36" y1="168" x2="468" y2="168" stroke="var(--color-borde-fuerte)" strokeWidth="1" />
                    {datos.porDia.map((punto, idx) => {
                      const anchoArea = 424;
                      const paso = anchoArea / datos.porDia.length;
                      const anchoBarra = Math.max(4, Math.min(28, paso * 0.68));
                      const alto = (punto.citas / maxPorDia) * 140;
                      const x = 40 + idx * paso + (paso - anchoBarra) / 2;
                      const y = 168 - alto;
                      const mostrarEtiqueta =
                        datos.porDia.length <= 10 ||
                        idx === 0 ||
                        idx === datos.porDia.length - 1 ||
                        idx % Math.ceil(datos.porDia.length / 6) === 0;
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
                              {formatearFechaCorta(punto.fecha, zona)}: {punto.citas} citas
                            </title>
                          </rect>
                          {mostrarEtiqueta ? (
                            <text
                              x={x + anchoBarra / 2}
                              y="186"
                              textAnchor="middle"
                              fontSize="10"
                              fill="var(--color-texto-suave)"
                            >
                              {punto.fecha.slice(5)}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                    <text x="30" y="34" textAnchor="end" fontSize="10" fill="var(--color-texto-tenue)">
                      {maxPorDia}
                    </text>
                    <text x="30" y="170" textAnchor="end" fontSize="10" fill="var(--color-texto-tenue)">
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
                          <td>{formatearFechaCorta(punto.fecha, zona)}</td>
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
                <>
                  <svg
                    className={estilos.svgGrafica}
                    viewBox={`0 0 480 ${Math.max(120, datos.porServicio.length * 42 + 16)}`}
                    role="img"
                    aria-label="Gráfica horizontal de citas e ingresos por servicio"
                  >
                    {datos.porServicio.map((item, idx) => {
                      const y = 12 + idx * 42;
                      const ancho = (item.citas / maxPorServicio) * 260;
                      return (
                        <g key={item.servicioId}>
                          <text x="0" y={y + 13} fontSize="12" fontWeight="600" fill="var(--color-texto)">
                            {item.nombre}
                          </text>
                          <rect
                            x="0"
                            y={y + 19}
                            width={Math.max(ancho, 4)}
                            height="12"
                            rx="3"
                            fill="var(--color-acento)"
                          />
                          <text
                            x={Math.max(ancho, 4) + 8}
                            y={y + 29}
                            fontSize="11"
                            fill="var(--color-texto-suave)"
                          >
                            {item.citas} citas · {formatearPrecio(item.ingresosCentavos)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {/* Tabla equivalente para lectores de pantalla */}
                  <table className="sr-only">
                    <caption>Citas e ingresos por servicio</caption>
                    <thead>
                      <tr>
                        <th>Servicio</th>
                        <th>Citas</th>
                        <th>Ingresos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {datos.porServicio.map((item) => (
                        <tr key={item.servicioId}>
                          <td>{item.nombre}</td>
                          <td>{item.citas}</td>
                          <td>{formatearPrecio(item.ingresosCentavos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
