import {
  formatearDia,
  formatearDuracion,
  formatearPrecio,
  formatearTelefono,
} from '@agenda/compartido';
import type { CitaPublica, FechaLocal } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../api/api.ts';
import { usarApi } from '../api/contexto.tsx';
import { usarAvisos } from '../componentes/Avisos.tsx';
import { Boton } from '../componentes/Boton.tsx';
import { Dialogo } from '../componentes/Dialogo.tsx';
import { Alerta, Esqueleto, EstadoError, InsigniaEstado } from '../componentes/Estados.tsx';
import { IconoCopiar, IconoDescargar, IconoPaloma, IconoTelefono } from '../componentes/Iconos.tsx';
import { descargarArchivo, formatearRangoHoras, hoyEnZona } from '../lib/fechas.ts';
import { usarTituloPagina } from '../lib/titulo.ts';
import { MarcoPublico } from './MarcoPublico.tsx';
import estilos from './PaginaCitaPublica.module.css';
import { SelectorHorario } from './SelectorHorario.tsx';

interface EstadoNavegacion {
  recienCreada?: boolean;
  cita?: CitaPublica;
}

export function PaginaCitaPublica() {
  const { token = '' } = useParams();
  const ubicacion = useLocation();
  const estadoNav = (ubicacion.state as EstadoNavegacion | null) ?? null;
  const api = usarApi();
  const consultas = useQueryClient();
  const { notificar } = usarAvisos();

  const consultaNegocio = useQuery({
    queryKey: ['publico', 'negocio'],
    queryFn: () => api.publico.negocio(),
  });

  const consultaCita = useQuery({
    queryKey: ['publico', 'cita', token],
    enabled: Boolean(token),
    initialData: estadoNav?.cita,
    queryFn: () => api.publico.cita(token),
  });

  const negocio = consultaNegocio.data;
  const cita = consultaCita.data;
  const zona = negocio?.zonaHoraria ?? 'America/Merida';
  const hoy = useMemo(() => hoyEnZona(zona), [zona]);

  usarTituloPagina(cita ? `Cita #${cita.folio} · ${negocio?.nombre ?? 'Agenda'}` : 'Tu cita');

  const [enlaceCopiado, setEnlaceCopiado] = useState(false);
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const [abiertoReprogramar, setAbiertoReprogramar] = useState(false);
  const [desde, setDesde] = useState<FechaLocal | null>(null);
  const [nuevoInicio, setNuevoInicio] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [descargandoIcs, setDescargandoIcs] = useState(false);

  const fechaConsulta = desde ?? hoy;

  const consultaDisponibilidad = useQuery({
    queryKey: ['publico', 'disponibilidad', cita?.servicio.id, cita?.profesional.id, fechaConsulta],
    enabled: Boolean(abiertoReprogramar && cita && negocio),
    queryFn: () =>
      api.publico.disponibilidad({
        servicioId: cita!.servicio.id,
        profesionalId: cita!.profesional.id,
        desde: fechaConsulta,
        dias: 7,
      }),
  });

  const mutacionCancelar = useMutation({
    mutationFn: () => api.publico.cancelar(token),
    onSuccess: (actualizada) => {
      consultas.setQueryData(['publico', 'cita', token], actualizada);
      setConfirmarCancelar(false);
      setErrorAccion(null);
      notificar('Tu cita fue cancelada.');
    },
    onError: (err) => {
      setErrorAccion(err instanceof Error ? err.message : 'No pudimos cancelar tu cita.');
    },
  });

  const mutacionReprogramar = useMutation({
    mutationFn: (inicioIso: string) =>
      api.publico.reprogramar(token, { inicio: inicioIso, profesionalId: cita?.profesional.id ?? null }),
    onSuccess: (actualizada) => {
      consultas.setQueryData(['publico', 'cita', token], actualizada);
      setAbiertoReprogramar(false);
      setNuevoInicio(null);
      setErrorAccion(null);
      notificar('Tu cita cambió de horario.');
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'HUECO_OCUPADO') {
        setNuevoInicio(null);
        setErrorAccion('Ese horario se acaba de ocupar. Elige otro disponible.');
        void consultaDisponibilidad.refetch();
        return;
      }
      setErrorAccion(err instanceof Error ? err.message : 'No pudimos cambiar el horario.');
    },
  });

  async function copiarEnlace() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setEnlaceCopiado(true);
      notificar('Enlace copiado al portapapeles.');
    } catch {
      notificar('Copia la dirección directamente desde tu navegador.', 'info');
    }
  }

  async function descargarCalendario() {
    if (!cita) return;
    setDescargandoIcs(true);
    try {
      const ics = await api.publico.calendario(token);
      descargarArchivo(`cita-${cita.folio}.ics`, ics, 'text/calendar;charset=utf-8');
    } catch (err) {
      notificar(err instanceof Error ? err.message : 'No se pudo descargar el archivo de calendario.', 'error');
    } finally {
      setDescargandoIcs(false);
    }
  }

  const esNoEncontrada = consultaCita.error instanceof ErrorApi && consultaCita.error.codigo === 'NO_ENCONTRADO';

  return (
    <MarcoPublico negocio={negocio}>
      {consultaCita.isLoading ? (
        <div className={estilos.pagina} aria-label="Cargando detalle de la cita">
          <Esqueleto alto={36} ancho="50%" />
          <Esqueleto alto={220} />
        </div>
      ) : consultaCita.error ? (
        <EstadoError
          titulo={esNoEncontrada ? 'No encontramos esta cita' : 'No pudimos cargar tu cita'}
          mensaje={
            esNoEncontrada
              ? 'El enlace no corresponde a ninguna cita registrada. Verifica que esté completo.'
              : consultaCita.error instanceof Error
                ? consultaCita.error.message
                : 'Ocurrió un error al consultar tu cita.'
          }
          alReintentar={esNoEncontrada ? undefined : () => void consultaCita.refetch()}
        />
      ) : cita ? (
        <div className={estilos.pagina}>
          {estadoNav?.recienCreada && cita.estado === 'CONFIRMADA' ? (
            <section className={estilos.avisoCreada} aria-label="Confirmación de reserva">
              <h1 className={estilos.tituloCreada}>
                <IconoPaloma tam={22} />
                ¡Tu cita quedó confirmada!
              </h1>
              <p className={estilos.textoCreada}>
                Guarda este enlace: desde aquí podrás consultar tu cita, añadirla a tu calendario, cambiar la hora o
                cancelarla.
              </p>
              <div className={estilos.accionesCreada}>
                <Boton variante="hoja" onClick={copiarEnlace}>
                  <IconoCopiar tam={16} />
                  {enlaceCopiado ? 'Enlace copiado' : 'Copiar enlace'}
                </Boton>
              </div>
            </section>
          ) : null}

          <article className={estilos.ficha}>
            <div className={estilos.encabezadoFicha}>
              <div>
                <p className={`${estilos.folio} cifras`}>Folio #{cita.folio}</p>
                {estadoNav?.recienCreada && cita.estado === 'CONFIRMADA' ? (
                  <h2 className={estilos.tituloServicio}>{cita.servicio.nombre}</h2>
                ) : (
                  <h1 className={estilos.tituloServicio}>{cita.servicio.nombre}</h1>
                )}
              </div>
              <InsigniaEstado estado={cita.estado} />
            </div>

            <dl className={estilos.rejillaDatos}>
              <div className={estilos.dato}>
                <dt>Fecha</dt>
                <dd>{formatearDia(cita.inicio, zona)}</dd>
              </div>
              <div className={estilos.dato}>
                <dt>Horario</dt>
                <dd className="cifras">
                  {formatearRangoHoras(cita.inicio, cita.fin, zona)} ({formatearDuracion(cita.servicio.duracionMin)})
                </dd>
              </div>
              <div className={estilos.dato}>
                <dt>Profesional</dt>
                <dd>
                  <span className={estilos.punto} style={{ backgroundColor: cita.profesional.color }} aria-hidden="true" />
                  {cita.profesional.nombre}
                </dd>
              </div>
              <div className={estilos.dato}>
                <dt>A nombre de</dt>
                <dd>{cita.nombre}</dd>
              </div>
              <div className={estilos.dato}>
                <dt>Precio</dt>
                <dd className="cifras">{formatearPrecio(cita.precioCentavos)}</dd>
              </div>
            </dl>

            {cita.notas ? (
              <p className={estilos.notas}>
                <strong>Nota:</strong> {cita.notas}
              </p>
            ) : null}

            {cita.estado === 'CONFIRMADA' && !cita.modificable ? (
              <output className={estilos.avisoPlazo}>
                <p>
                  Ya no es posible cambiar ni cancelar esta cita en línea porque está dentro del plazo límite de{' '}
                  {negocio ? `${negocio.horasCancelacion} horas` : 'antelación'} previas al inicio.
                </p>
                {negocio ? (
                  <p>
                    Si necesitas ayuda, llámanos al{' '}
                    <a href={`tel:${negocio.telefono}`} className={`${estilos.enlaceTelefono} cifras`}>
                      <IconoTelefono tam={16} />
                      {formatearTelefono(negocio.telefono)}
                    </a>
                  </p>
                ) : null}
              </output>
            ) : null}

            {cita.estado === 'CANCELADA' ? (
              <Alerta tipo="aviso">
                Esta cita fue cancelada. Si necesitas otro horario, puedes agendar una cita nueva.
              </Alerta>
            ) : null}

            <div className={estilos.acciones}>
              {cita.estado !== 'CANCELADA' ? (
                <Boton variante="secundario" onClick={descargarCalendario} cargando={descargandoIcs}>
                  <IconoDescargar tam={16} />
                  Añadir al calendario (.ics)
                </Boton>
              ) : null}

              {cita.estado === 'CONFIRMADA' && cita.modificable ? (
                <>
                  <Boton
                    variante="secundario"
                    onClick={() => {
                      setErrorAccion(null);
                      setNuevoInicio(null);
                      setDesde(hoy);
                      setAbiertoReprogramar(true);
                    }}
                  >
                    Cambiar de hora
                  </Boton>
                  <Boton
                    variante="peligro"
                    onClick={() => {
                      setErrorAccion(null);
                      setConfirmarCancelar(true);
                    }}
                  >
                    Cancelar cita
                  </Boton>
                </>
              ) : null}

              <Link to="/" style={{ marginLeft: 'auto', alignSelf: 'center', fontWeight: 600 }}>
                Reservar otra cita
              </Link>
            </div>
          </article>

          <Dialogo
            abierto={confirmarCancelar}
            titulo="¿Cancelar tu cita?"
            alCerrar={() => setConfirmarCancelar(false)}
          >
            <div className={estilos.bloqueDialogo}>
              {errorAccion ? <Alerta tipo="error">{errorAccion}</Alerta> : null}
              <p>
                Tu horario del <strong>{formatearDia(cita.inicio, zona)}</strong> a las{' '}
                <strong className="cifras">{formatearRangoHoras(cita.inicio, cita.fin, zona)}</strong> quedará libre
                para otras personas. Esta acción no se puede deshacer.
              </p>
              <div className={estilos.accionesDialogo}>
                <Boton variante="secundario" onClick={() => setConfirmarCancelar(false)}>
                  Mantener cita
                </Boton>
                <Boton
                  variante="peligro"
                  onClick={() => mutacionCancelar.mutate()}
                  cargando={mutacionCancelar.isPending}
                  textoCargando="Cancelando…"
                >
                  Sí, cancelar cita
                </Boton>
              </div>
            </div>
          </Dialogo>

          <Dialogo
            abierto={abiertoReprogramar}
            titulo="Cambiar fecha u hora"
            ancho
            alCerrar={() => setAbiertoReprogramar(false)}
          >
            <div className={estilos.bloqueDialogo}>
              {errorAccion ? <Alerta tipo="error">{errorAccion}</Alerta> : null}
              {negocio ? (
                <SelectorHorario
                  hoy={hoy}
                  diasMaximos={negocio.diasMaximos}
                  zona={zona}
                  desde={fechaConsulta}
                  alCambiarDesde={setDesde}
                  disponibilidad={consultaDisponibilidad.data}
                  cargando={consultaDisponibilidad.isLoading || consultaDisponibilidad.isFetching}
                  error={
                    consultaDisponibilidad.error instanceof Error
                      ? consultaDisponibilidad.error.message
                      : undefined
                  }
                  alReintentar={() => void consultaDisponibilidad.refetch()}
                  inicioSeleccionado={nuevoInicio}
                  alElegirHueco={setNuevoInicio}
                />
              ) : null}
              <div className={estilos.accionesDialogo}>
                <Boton variante="secundario" onClick={() => setAbiertoReprogramar(false)}>
                  Cancelar
                </Boton>
                <Boton
                  variante="primario"
                  disabled={!nuevoInicio}
                  cargando={mutacionReprogramar.isPending}
                  textoCargando="Guardando…"
                  onClick={() => {
                    if (nuevoInicio) mutacionReprogramar.mutate(nuevoInicio);
                  }}
                >
                  Confirmar nuevo horario
                </Boton>
              </div>
            </div>
          </Dialogo>
        </div>
      ) : null}
    </MarcoPublico>
  );
}
