import {
  NOMBRE_ESTADO,
  diaSemana,
  fechaEnZona,
  formatearHora,
  minutosAHora,
  sumarDias,
} from '@agenda/compartido';
import type { Bloqueo, CitaPanel, FechaLocal, ProfesionalPanel } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Esqueleto, EstadoError, EstadoVacio, InsigniaEstado } from '../../componentes/Estados.tsx';
import {
  IconoBasura,
  IconoBloqueo,
  IconoDerecha,
  IconoIzquierda,
  IconoMas,
} from '../../componentes/Iconos.tsx';
import { textoContraste } from '../../lib/color.ts';
import {
  formatearDiaLocal,
  formatearFechaCorta,
  formatearRangoHoras,
  hoyEnZona,
  lunesDeSemana,
  minutosEnZona,
} from '../../lib/fechas.ts';
import {
  calcularLimitesRejilla,
  colocarBloqueosEnRejilla,
  colocarEnRejilla,
  tramosFueraDeHorario,
} from '../../lib/rejilla.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import { DialogoBloqueo } from './DialogoBloqueo.tsx';
import { DialogoCita } from './DialogoCita.tsx';
import { DialogoNuevaCita } from './DialogoNuevaCita.tsx';
import estilos from './PaginaAgenda.module.css';

type VistaAgenda = 'dia' | 'semana';

interface HuecoSeleccionado {
  fecha: FechaLocal;
  hora: string;
  horaFin: string;
  profesionalId: string;
}

const PIXELES_POR_HORA = 64;

function usarEsMovil(): boolean {
  const [esMovil, setEsMovil] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const actualizar = () => setEsMovil(mq.matches);
    mq.addEventListener('change', actualizar);
    return () => mq.removeEventListener('change', actualizar);
  }, []);

  return esMovil;
}

export function PaginaAgenda() {
  const api = usarApi();
  const consultas = useQueryClient();
  const { negocio, usuario } = usarPanel();
  const { notificar } = usarAvisos();
  const esMovil = usarEsMovil();

  const zona = negocio.zonaHoraria;
  const hoy = useMemo(() => hoyEnZona(zona), [zona]);

  usarTituloPagina(`Agenda · ${negocio.nombre}`);

  const [vista, setVista] = useState<VistaAgenda>('dia');
  const [fechaBase, setFechaBase] = useState<FechaLocal>(hoy);
  const [profesionalSemanaId, setProfesionalSemanaId] = useState<string>(usuario.profesionalId ?? '');

  const [citaAbierta, setCitaAbierta] = useState<CitaPanel | null>(null);
  const [nuevaCitaConfig, setNuevaCitaConfig] = useState<{
    fecha: FechaLocal;
    hora: string;
    profesionalId?: string;
  } | null>(null);
  const [bloqueoConfig, setBloqueoConfig] = useState<{
    fecha: FechaLocal;
    horaInicio: string;
    horaFin: string;
    profesionalId: string | null;
  } | null>(null);
  const [huecoLibre, setHuecoLibre] = useState<HuecoSeleccionado | null>(null);

  const rango = useMemo(() => {
    if (vista === 'dia') return { desde: fechaBase, hasta: fechaBase };
    const lunes = lunesDeSemana(fechaBase);
    return { desde: lunes, hasta: sumarDias(lunes, 6) };
  }, [vista, fechaBase]);

  const consultaProfesionales = useQuery({
    queryKey: ['panel', 'profesionales'],
    queryFn: () => api.panel.profesionales(),
  });

  const consultaServicios = useQuery({
    queryKey: ['panel', 'servicios'],
    queryFn: () => api.panel.servicios(),
  });

  const profesionalesActivos = useMemo(
    () => (consultaProfesionales.data ?? []).filter((p) => p.activo),
    [consultaProfesionales.data],
  );

  const profesionalSemana: ProfesionalPanel | undefined = useMemo(() => {
    if (!profesionalesActivos.length) return undefined;
    return profesionalesActivos.find((p) => p.id === profesionalSemanaId) ?? profesionalesActivos[0];
  }, [profesionalesActivos, profesionalSemanaId]);

  const consultaAgenda = useQuery({
    queryKey: ['panel', 'agenda', rango.desde, rango.hasta, vista === 'semana' ? profesionalSemana?.id : 'todos'],
    queryFn: () =>
      api.panel.agenda({
        desde: rango.desde,
        hasta: rango.hasta,
        profesionalId: vista === 'semana' ? profesionalSemana?.id : undefined,
      }),
  });

  const mutacionBorrarBloqueo = useMutation({
    mutationFn: (id: string) => api.panel.borrarBloqueo(id),
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: ['panel', 'agenda'] });
      notificar('Bloqueo eliminado.');
    },
    onError: (err) => {
      notificar(err instanceof Error ? err.message : 'No se pudo eliminar el bloqueo.', 'error');
    },
  });

  const [ahora, setAhora] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const citas = useMemo(() => consultaAgenda.data?.citas ?? [], [consultaAgenda.data]);
  const bloqueos = useMemo(() => consultaAgenda.data?.bloqueos ?? [], [consultaAgenda.data]);

  const diasSemana = useMemo(
    () => Array.from({ length: 7 }, (_, i) => sumarDias(rango.desde, i)),
    [rango.desde],
  );

  const limites = useMemo(() => {
    const horarios =
      vista === 'semana'
        ? (profesionalSemana?.horarios ?? [])
        : profesionalesActivos.flatMap((p) => p.horarios);
    return calcularLimitesRejilla(citas, horarios, zona);
  }, [vista, profesionalSemana, profesionalesActivos, citas, zona]);

  const horasMarcas = useMemo(() => {
    const lista: number[] = [];
    for (let m = limites.inicioMin; m < limites.finMin; m += 60) lista.push(m);
    return lista;
  }, [limites]);

  const altoRejillaPx = ((limites.finMin - limites.inicioMin) / 60) * PIXELES_POR_HORA;
  const minutosActuales = minutosEnZona(ahora, zona);
  const topAhoraPorc =
    minutosActuales >= limites.inicioMin && minutosActuales <= limites.finMin
      ? ((minutosActuales - limites.inicioMin) / (limites.finMin - limites.inicioMin)) * 100
      : null;

  function moverFecha(delta: number) {
    setFechaBase((actual) => sumarDias(actual, vista === 'dia' ? delta : delta * 7));
  }

  function renderizarColumna(
    clave: string,
    fechaCol: FechaLocal,
    profesional: ProfesionalPanel,
    citasCol: readonly CitaPanel[],
    bloqueosCol: readonly Bloqueo[],
  ) {
    const colocadas = colocarEnRejilla(citasCol, fechaCol, zona, limites.inicioMin, limites.finMin);
    const bloqueosColocados = colocarBloqueosEnRejilla(bloqueosCol, fechaCol, zona, limites.inicioMin, limites.finMin);
    const fuera = tramosFueraDeHorario(profesional.horarios, diaSemana(fechaCol), limites.inicioMin, limites.finMin);
    const esHoy = fechaCol === hoy;

    return (
      <div key={clave} className={estilos.columna} style={{ height: `${altoRejillaPx}px` }}>
        {fuera.map((f, idx) => (
          <div
            key={idx}
            className={estilos.fueraHorario}
            style={{ top: `${f.topPorc}%`, height: `${f.altoPorc}%` }}
            aria-hidden="true"
          />
        ))}

        {horasMarcas.map((min) => {
          const topPorc = ((min - limites.inicioMin) / (limites.finMin - limites.inicioMin)) * 100;
          const altoPorc = (60 / (limites.finMin - limites.inicioMin)) * 100;
          const horaTxt = minutosAHora(min);
          const horaFinTxt = minutosAHora(Math.min(1440, min + 60));
          return (
            <button
              key={min}
              type="button"
              className={estilos.franjaHoraLibre}
              style={{ top: `${topPorc}%`, height: `${altoPorc}%` }}
              aria-label={`Horario libre con ${profesional.nombre} el ${formatearFechaCorta(fechaCol, zona)} a las ${horaTxt}`}
              onClick={() =>
                setHuecoLibre({
                  fecha: fechaCol,
                  hora: horaTxt,
                  horaFin: horaFinTxt,
                  profesionalId: profesional.id,
                })
              }
            />
          );
        })}

        {bloqueosColocados.map(({ bloqueo, topPorc, altoPorc }) => (
          <div
            key={`${bloqueo.id}-${fechaCol}`}
            className={estilos.bloqueo}
            style={{ top: `${topPorc}%`, height: `${Math.max(altoPorc, 3.5)}%` }}
            title={bloqueo.motivo || 'Horario bloqueado'}
          >
            <span className={estilos.textoBloqueo}>{bloqueo.motivo || 'Bloqueado'}</span>
            <button
              type="button"
              className={estilos.borrarBloqueo}
              aria-label={`Eliminar bloqueo ${bloqueo.motivo || ''}`.trim()}
              onClick={() => mutacionBorrarBloqueo.mutate(bloqueo.id)}
            >
              <IconoBasura tam={13} />
            </button>
          </div>
        ))}

        {colocadas.map(({ cita, topPorc, altoPorc, columna, totalColumnas }) => {
          const anchoPorc = 100 / totalColumnas;
          const izqPorc = columna * anchoPorc;
          const fondo = cita.profesional.color;
          const colorTexto = textoContraste(fondo);
          return (
            <button
              key={cita.id}
              type="button"
              className={`${estilos.citaBloque} ${cita.estado === 'CANCELADA' ? estilos.citaCancelada : ''}`}
              style={{
                top: `${topPorc}%`,
                height: `${altoPorc}%`,
                left: `calc(${izqPorc}% + 2px)`,
                width: `calc(${anchoPorc}% - 4px)`,
                backgroundColor: fondo,
                color: colorTexto,
              }}
              onClick={() => setCitaAbierta(cita)}
            >
              <span className={`${estilos.citaHora} cifras`}>
                {formatearHora(cita.inicio, zona)} · {NOMBRE_ESTADO[cita.estado]}
              </span>
              <span className={estilos.citaCliente}>{cita.cliente.nombre}</span>
              <span className={estilos.citaServicio}>{cita.servicio.nombre}</span>
            </button>
          );
        })}

        {esHoy && topAhoraPorc !== null ? (
          <div className={estilos.lineaAhora} style={{ top: `${topAhoraPorc}%` }} aria-hidden="true" />
        ) : null}
      </div>
    );
  }

  const cargando = consultaAgenda.isLoading || consultaProfesionales.isLoading || consultaServicios.isLoading;
  const errorCarga = consultaAgenda.error ?? consultaProfesionales.error ?? consultaServicios.error;

  const numColumnas = vista === 'dia' ? Math.max(profesionalesActivos.length, 1) : 7;
  const gridTemplate = `64px repeat(${numColumnas}, minmax(150px, 1fr))`;

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <h1 className={estilos.titulo}>Agenda</h1>
        <div className={estilos.accionesCabecera}>
          <Boton
            variante="secundario"
            onClick={() =>
              setBloqueoConfig({
                fecha: fechaBase,
                horaInicio: '13:00',
                horaFin: '14:00',
                profesionalId: null,
              })
            }
          >
            <IconoBloqueo tam={16} />
            Bloquear
          </Boton>
          <Boton
            variante="primario"
            disabled={!consultaServicios.data?.some((s) => s.activo) || profesionalesActivos.length === 0}
            onClick={() =>
              setNuevaCitaConfig({
                fecha: fechaBase,
                hora: '10:00',
                profesionalId: vista === 'semana' ? profesionalSemana?.id : profesionalesActivos[0]?.id,
              })
            }
          >
            <IconoMas tam={16} />
            Nueva cita
          </Boton>
        </div>
      </div>

      <div className={estilos.barraControles}>
        <div className={estilos.grupo}>
          <fieldset className={estilos.segmentos}>
            <legend className="sr-only">Tipo de vista</legend>
            <button
              type="button"
              className={`${estilos.segmento} ${vista === 'dia' ? estilos.segmentoActivo : ''}`}
              aria-pressed={vista === 'dia'}
              onClick={() => setVista('dia')}
            >
              Día
            </button>
            <button
              type="button"
              className={`${estilos.segmento} ${vista === 'semana' ? estilos.segmentoActivo : ''}`}
              aria-pressed={vista === 'semana'}
              onClick={() => setVista('semana')}
            >
              Semana
            </button>
          </fieldset>

          <Boton variante="secundario" compacto onClick={() => moverFecha(-1)} aria-label={vista === 'dia' ? 'Día anterior' : 'Semana anterior'}>
            <IconoIzquierda tam={16} />
          </Boton>
          <Boton variante="secundario" compacto onClick={() => setFechaBase(hoy)}>
            Hoy
          </Boton>
          <Boton variante="secundario" compacto onClick={() => moverFecha(1)} aria-label={vista === 'dia' ? 'Día siguiente' : 'Semana siguiente'}>
            <IconoDerecha tam={16} />
          </Boton>

          <label className="sr-only" htmlFor="agenda-fecha">
            Ir a fecha
          </label>
          <input
            id="agenda-fecha"
            type="date"
            className={estilos.selectorInline}
            value={fechaBase}
            onChange={(e) => {
              if (e.target.value) setFechaBase(e.target.value);
            }}
          />
        </div>

        <div className={estilos.grupo}>
          <span className={estilos.tituloFecha}>
            {vista === 'dia'
              ? formatearDiaLocal(fechaBase, zona)
              : `${formatearFechaCorta(rango.desde, zona)} – ${formatearFechaCorta(rango.hasta, zona)}`}
          </span>

          {vista === 'semana' && profesionalesActivos.length > 0 ? (
            <>
              <label className="sr-only" htmlFor="agenda-profesional-semana">
                Profesional de la semana
              </label>
              <select
                id="agenda-profesional-semana"
                className={estilos.selectorInline}
                value={profesionalSemana?.id ?? ''}
                onChange={(e) => setProfesionalSemanaId(e.target.value)}
              >
                {profesionalesActivos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </div>
      </div>

      {errorCarga ? (
        <EstadoError
          mensaje={errorCarga instanceof Error ? errorCarga.message : 'No pudimos cargar la agenda.'}
          alReintentar={() => {
            void consultaAgenda.refetch();
            void consultaProfesionales.refetch();
            void consultaServicios.refetch();
          }}
        />
      ) : cargando ? (
        <div className={estilos.listaMovil} aria-label="Cargando agenda">
          <Esqueleto alto={44} />
          <Esqueleto alto={380} />
        </div>
      ) : profesionalesActivos.length === 0 ? (
        <EstadoVacio
          titulo="Sin profesionales activos"
          descripcion="Activa o agrega al menos un profesional en la sección de Equipo para mostrar la agenda."
        />
      ) : esMovil ? (
        <div className={estilos.listaMovil}>
          {(vista === 'dia' ? [fechaBase] : diasSemana).map((dia) => {
            const citasDia = citas
              .filter((c) => fechaEnZona(new Date(c.inicio), zona) === dia)
              .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
            const bloqueosDia = bloqueos.filter((b) => {
              const ini = fechaEnZona(new Date(b.inicio), zona);
              const fin = fechaEnZona(new Date(Date.parse(b.fin) - 1), zona);
              return dia >= ini && dia <= fin;
            });

            return (
              <section key={dia} className={estilos.grupoDiaMovil}>
                <h2 className={estilos.tituloDiaMovil}>{formatearDiaLocal(dia, zona)}</h2>
                {bloqueosDia.map((b) => (
                  <div key={b.id} className={estilos.itemBloqueoMovil}>
                    <span>
                      <strong className="cifras">{formatearRangoHoras(b.inicio, b.fin, zona)}</strong> ·{' '}
                      {b.motivo || 'Bloqueo'}
                    </span>
                    <Boton
                      variante="fantasma"
                      compacto
                      aria-label={`Eliminar bloqueo ${b.motivo || ''}`.trim()}
                      onClick={() => mutacionBorrarBloqueo.mutate(b.id)}
                    >
                      <IconoBasura tam={16} />
                    </Boton>
                  </div>
                ))}
                {citasDia.length === 0 && bloqueosDia.length === 0 ? (
                  <p style={{ color: 'var(--color-texto-suave)', fontSize: 'var(--tam-sm)' }}>
                    Sin citas programadas.
                  </p>
                ) : (
                  citasDia.map((cita) => (
                    <button
                      key={cita.id}
                      type="button"
                      className={estilos.itemCitaMovil}
                      style={{ borderLeftColor: cita.profesional.color }}
                      onClick={() => setCitaAbierta(cita)}
                    >
                      <span className={estilos.infoMovil}>
                        <strong className="cifras">
                          {formatearRangoHoras(cita.inicio, cita.fin, zona)} · {cita.cliente.nombre}
                        </strong>
                        <span style={{ fontSize: 'var(--tam-xs)', color: 'var(--color-texto-suave)' }}>
                          {cita.servicio.nombre} · {cita.profesional.nombre}
                        </span>
                      </span>
                      <InsigniaEstado estado={cita.estado} />
                    </button>
                  ))
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className={estilos.contenedorRejilla}>
          <div className={estilos.cabeceraColumnas} style={{ gridTemplateColumns: gridTemplate }}>
            <div className={estilos.celdaEsquina}>Hora</div>
            {vista === 'dia'
              ? profesionalesActivos.map((p) => (
                  <div key={p.id} className={estilos.cabeceraColumna}>
                    <span className={estilos.puntoColumna} style={{ backgroundColor: p.color }} aria-hidden="true" />
                    <span>{p.nombre}</span>
                  </div>
                ))
              : diasSemana.map((dia) => (
                  <div key={dia} className={estilos.cabeceraColumna}>
                    <span style={{ textTransform: 'capitalize' }}>{formatearFechaCorta(dia, zona)}</span>
                  </div>
                ))}
          </div>

          <div className={estilos.cuerpoRejilla} style={{ gridTemplateColumns: gridTemplate }}>
            <div className={estilos.reglaHoras} style={{ height: `${altoRejillaPx}px` }} aria-hidden="true">
              {horasMarcas.map((min) => {
                const topPorc = ((min - limites.inicioMin) / (limites.finMin - limites.inicioMin)) * 100;
                return (
                  <div key={min} className={`${estilos.marcaHora} cifras`} style={{ top: `${topPorc}%` }}>
                    {minutosAHora(min)}
                  </div>
                );
              })}
            </div>

            {vista === 'dia'
              ? profesionalesActivos.map((prof) =>
                  renderizarColumna(
                    prof.id,
                    fechaBase,
                    prof,
                    citas.filter((c) => c.profesional.id === prof.id),
                    bloqueos.filter((b) => b.profesionalId === null || b.profesionalId === prof.id),
                  ),
                )
              : profesionalSemana
                ? diasSemana.map((dia) =>
                    renderizarColumna(
                      dia,
                      dia,
                      profesionalSemana,
                      citas.filter((c) => c.profesional.id === profesionalSemana.id),
                      bloqueos.filter((b) => b.profesionalId === null || b.profesionalId === profesionalSemana.id),
                    ),
                  )
                : null}
          </div>
        </div>
      )}

      {citaAbierta ? (
        <DialogoCita
          cita={citaAbierta}
          profesionales={consultaProfesionales.data ?? []}
          zona={zona}
          alCerrar={() => setCitaAbierta(null)}
        />
      ) : null}

      {nuevaCitaConfig && consultaServicios.data && consultaProfesionales.data ? (
        <DialogoNuevaCita
          fechaInicial={nuevaCitaConfig.fecha}
          horaInicial={nuevaCitaConfig.hora}
          profesionalInicialId={nuevaCitaConfig.profesionalId}
          servicios={consultaServicios.data}
          profesionales={consultaProfesionales.data}
          zona={zona}
          alCerrar={() => setNuevaCitaConfig(null)}
        />
      ) : null}

      {bloqueoConfig && consultaProfesionales.data ? (
        <DialogoBloqueo
          fechaInicial={bloqueoConfig.fecha}
          horaInicioInicial={bloqueoConfig.horaInicio}
          horaFinInicial={bloqueoConfig.horaFin}
          profesionalInicialId={bloqueoConfig.profesionalId}
          profesionales={consultaProfesionales.data}
          zona={zona}
          alCerrar={() => setBloqueoConfig(null)}
        />
      ) : null}

      <Dialogo
        abierto={Boolean(huecoLibre)}
        titulo="Horario libre"
        alCerrar={() => setHuecoLibre(null)}
      >
        {huecoLibre ? (
          <div className={estilos.accionesHueco}>
            <p>
              <strong>{formatearDiaLocal(huecoLibre.fecha, zona)}</strong> a las{' '}
              <strong className="cifras">{huecoLibre.hora}</strong>
            </p>
            <Boton
              variante="primario"
              onClick={() => {
                const sel = huecoLibre;
                setHuecoLibre(null);
                setNuevaCitaConfig({
                  fecha: sel.fecha,
                  hora: sel.hora,
                  profesionalId: sel.profesionalId,
                });
              }}
            >
              <IconoMas tam={16} />
              Crear cita en este horario
            </Boton>
            <Boton
              variante="secundario"
              onClick={() => {
                const sel = huecoLibre;
                setHuecoLibre(null);
                setBloqueoConfig({
                  fecha: sel.fecha,
                  horaInicio: sel.hora,
                  horaFin: sel.horaFin,
                  profesionalId: sel.profesionalId,
                });
              }}
            >
              <IconoBloqueo tam={16} />
              Bloquear este horario
            </Boton>
          </div>
        ) : null}
      </Dialogo>
    </div>
  );
}
