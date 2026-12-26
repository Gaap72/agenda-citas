// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { FechaLocal, ServicioPublico } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ErrorApi } from '../api/api.ts';
import { usarApi } from '../api/contexto.tsx';
import { Boton } from '../componentes/Boton.tsx';
import { CampoArea, CampoTexto } from '../componentes/Campo.tsx';
import { Alerta, Esqueleto, EstadoError, EstadoVacio } from '../componentes/Estados.tsx';
import { IconoIzquierda } from '../componentes/Iconos.tsx';
import { invalidarPorCambio } from '../lib/cache.ts';
import { separarErroresCampo } from '../lib/errores.ts';
import { formatearFechaHora, hoyEnZona } from '../lib/fechas.ts';
import { formatearDuracion, formatearPrecio } from '../lib/formato.ts';
import { usarTituloPagina } from '../lib/titulo.ts';
import { MarcoPublico } from './MarcoPublico.tsx';
import estilos from './PaginaReservar.module.css';

const SelectorHorario = lazy(() =>
  import('./SelectorHorario.tsx').then((m) => ({ default: m.SelectorHorario })),
);

type Paso = 'servicio' | 'profesional' | 'horario' | 'datos';

const CONTROLES_DATOS = ['cliente.nombre', 'cliente.telefono', 'cliente.correo', 'notas'] as const;
const ID_CONTROL_POR_CAMPO: Readonly<Record<string, string>> = {
  'cliente.nombre': 'reserva-nombre',
  'cliente.telefono': 'reserva-telefono',
  'cliente.correo': 'reserva-correo',
  notas: 'reserva-notas',
};

function esPasoValido(valor: string | null): valor is Paso {
  return valor === 'servicio' || valor === 'profesional' || valor === 'horario' || valor === 'datos';
}

export function PaginaReservar() {
  const api = usarApi();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const [parametros, setParametros] = useSearchParams();

  const consultaNegocio = useQuery({
    queryKey: ['publico', 'negocio'],
    queryFn: () => api.publico.negocio(),
  });

  const consultaServicios = useQuery({
    queryKey: ['publico', 'servicios'],
    queryFn: () => api.publico.servicios(),
  });

  const negocio = consultaNegocio.data;
  const servicios = consultaServicios.data;
  const zona = negocio?.zonaHoraria;
  const hoy = useMemo(() => (zona ? hoyEnZona(zona) : null), [zona]);

  usarTituloPagina(negocio ? `Reservar cita · ${negocio.nombre}` : 'Reservar cita');

  const [servicioId, setServicioId] = useState<string | null>(null);
  const [profesionalId, setProfesionalId] = useState<string | null>(null);
  const [profesionalElegido, setProfesionalElegido] = useState(false);
  const [desde, setDesde] = useState<FechaLocal | null>(null);
  const [inicio, setInicio] = useState<string | null>(null);

  // Datos del cliente: se conservan aunque regrese a pasos previos o use «Atrás».
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [notas, setNotas] = useState('');
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [avisoHuecoOcupado, setAvisoHuecoOcupado] = useState<string | null>(null);

  const refTituloPaso = useRef<HTMLHeadingElement | null>(null);
  const refAlertaError = useRef<HTMLDivElement | null>(null);
  const pasoAnteriorRef = useRef<Paso | null>(null);

  const servicio: ServicioPublico | undefined = useMemo(
    () => servicios?.find((s) => s.id === servicioId),
    [servicios, servicioId],
  );

  const profesional = useMemo(
    () => servicio?.profesionales.find((p) => p.id === profesionalId) ?? null,
    [servicio, profesionalId],
  );

  const pasoUrlRaw = parametros.get('paso');
  const pasoSolicitado: Paso = esPasoValido(pasoUrlRaw) ? pasoUrlRaw : 'servicio';

  const paso: Paso = useMemo(() => {
    if (pasoSolicitado === 'datos' && servicio && profesionalElegido && inicio) return 'datos';
    if ((pasoSolicitado === 'horario' || pasoSolicitado === 'datos') && servicio && profesionalElegido) {
      return 'horario';
    }
    if (
      (pasoSolicitado === 'profesional' || pasoSolicitado === 'horario' || pasoSolicitado === 'datos') &&
      servicio
    ) {
      return 'profesional';
    }
    return 'servicio';
  }, [pasoSolicitado, servicio, profesionalElegido, inicio]);

  // Al recargar sin datos en memoria, sincroniza la URL al primer paso que falte sin ensuciar historial.
  useEffect(() => {
    if (consultaServicios.isLoading) return;
    const esperado = paso === 'servicio' ? null : paso;
    if (pasoUrlRaw !== esperado) {
      setParametros(esperado ? { paso: esperado } : {}, { replace: true });
    }
  }, [consultaServicios.isLoading, paso, pasoUrlRaw, setParametros]);

  // Precarga los esquemas de validación cuando el cliente entra al último paso.
  useEffect(() => {
    if (paso === 'datos') {
      void import('@agenda/compartido');
    }
  }, [paso]);

  // Mueve el foco al título del nuevo paso al avanzar o retroceder.
  useEffect(() => {
    if (pasoAnteriorRef.current !== null && pasoAnteriorRef.current !== paso) {
      refTituloPaso.current?.focus();
    }
    pasoAnteriorRef.current = paso;
  }, [paso]);

  function irAPaso(destino: Paso, opciones?: { replace?: boolean }) {
    setParametros(destino === 'servicio' ? {} : { paso: destino }, opciones);
  }

  function enfocarPrimerError(campos: Record<string, string>) {
    for (const clave of CONTROLES_DATOS) {
      if (campos[clave]) {
        const idControl = ID_CONTROL_POR_CAMPO[clave];
        const elemento = idControl ? document.getElementById(idControl) : null;
        if (elemento) {
          elemento.focus();
          if (typeof elemento.scrollIntoView === 'function') {
            elemento.scrollIntoView({ block: 'center' });
          }
          return;
        }
      }
    }
    refAlertaError.current?.focus();
  }

  const fechaInicioConsulta = desde ?? hoy ?? '';

  const consultaDisponibilidad = useQuery({
    queryKey: ['publico', 'disponibilidad', servicioId, profesionalId ?? 'cualquiera', fechaInicioConsulta],
    enabled: Boolean(servicioId && profesionalElegido && negocio && fechaInicioConsulta),
    queryFn: () =>
      api.publico.disponibilidad({
        servicioId: servicioId!,
        profesionalId: profesionalId ?? undefined,
        desde: fechaInicioConsulta,
        dias: 7,
      }),
  });

  const mutacionReservar = useMutation({
    mutationFn: api.publico.reservar,
    onSuccess: (creada) => {
      consultas.setQueryData(['publico', 'cita', creada.token], creada.cita);
      void invalidarPorCambio(consultas, 'reservaPublica');
      navegar(`/cita/${encodeURIComponent(creada.token)}`, {
        state: { recienCreada: true },
      });
    },
    onError: (err) => {
      if (err instanceof ErrorApi) {
        if (err.codigo === 'HUECO_OCUPADO') {
          setInicio(null);
          setErrorGeneral(null);
          setAvisoHuecoOcupado(
            'Ese horario se acaba de ocupar mientras completabas tus datos. Conservamos todo lo que escribiste; elige otro horario disponible.',
          );
          irAPaso('horario', { replace: true });
          void consultaDisponibilidad.refetch();
          return;
        }
        if (err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
          const separados = separarErroresCampo(err.campos, CONTROLES_DATOS);
          setErroresCampo(separados.campos);
          setErrorGeneral(separados.general);
          window.setTimeout(() => enfocarPrimerError(separados.campos), 0);
          return;
        }
        setErrorGeneral(err.message);
        window.setTimeout(() => refAlertaError.current?.focus(), 0);
        return;
      }
      setErrorGeneral('No pudimos completar tu reserva. Inténtalo de nuevo.');
    },
  });

  function seleccionarServicio(elegido: ServicioPublico) {
    const cambioServicio = elegido.id !== servicioId;
    setServicioId(elegido.id);
    if (cambioServicio) {
      if (profesionalId && !elegido.profesionales.some((p) => p.id === profesionalId)) {
        setProfesionalId(null);
      }
      setInicio(null);
    }
    setAvisoHuecoOcupado(null);
    irAPaso('profesional');
  }

  function seleccionarProfesional(id: string | null) {
    if (id !== profesionalId) {
      setInicio(null);
    }
    setProfesionalId(id);
    setProfesionalElegido(true);
    if (hoy) setDesde((actual) => actual ?? hoy);
    setAvisoHuecoOcupado(null);
    irAPaso('horario');
  }

  function seleccionarHorario(inicioIso: string) {
    setInicio(inicioIso);
    setAvisoHuecoOcupado(null);
    setErrorGeneral(null);
    irAPaso('datos');
  }

  async function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!servicioId || !inicio) return;

    const entrada = {
      servicioId,
      profesionalId,
      inicio,
      cliente: {
        nombre,
        telefono,
        correo,
      },
      notas,
    };

    const { camposConError, esquemaReservar } = await import('@agenda/compartido');
    const validacion = esquemaReservar.safeParse(entrada);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_DATOS);
      setErroresCampo(separados.campos);
      setErrorGeneral(separados.general);
      window.setTimeout(() => enfocarPrimerError(separados.campos), 0);
      return;
    }

    setErroresCampo({});
    setErrorGeneral(null);
    mutacionReservar.mutate(entrada);
  }

  const cargandoInicial = consultaNegocio.isLoading || consultaServicios.isLoading;
  const errorInicial = consultaNegocio.error ?? consultaServicios.error;

  return (
    <MarcoPublico negocio={negocio}>
      {cargandoInicial ? (
        <div className={estilos.esqueletos} aria-label="Cargando servicios">
          <Esqueleto alto={32} ancho="55%" />
          <Esqueleto alto={72} />
          <Esqueleto alto={72} />
          <Esqueleto alto={72} />
        </div>
      ) : errorInicial || !negocio || !zona || !hoy ? (
        <EstadoError
          mensaje={errorInicial instanceof Error ? errorInicial.message : 'Error al cargar la información del negocio.'}
          alReintentar={() => {
            void consultaNegocio.refetch();
            void consultaServicios.refetch();
          }}
        />
      ) : !servicios || servicios.length === 0 ? (
        <EstadoVacio
          titulo="Aún no hay servicios disponibles"
          descripcion="En este momento no es posible agendar en línea. Comunícate directamente con el negocio para solicitar una cita."
        />
      ) : (
        <div className={estilos.flujo}>
          <div className={estilos.intro}>
            <h1 className={estilos.titulo}>Reserva tu cita</h1>
            <p className={estilos.subtitulo}>
              Elige servicio, profesional y horario. No necesitas crear una cuenta.
            </p>
          </div>

          {servicio ? (
            <nav className={estilos.resumen} aria-label="Resumen de tu reserva">
              <button
                type="button"
                className={`${estilos.pasoResumen} ${paso === 'servicio' ? estilos.pasoActivo : ''}`}
                onClick={() => irAPaso('servicio')}
              >
                <span className={estilos.pasoEtiqueta}>Servicio:</span>
                <span>
                  {servicio.nombre} ·{' '}
                  <span className="cifras">
                    {formatearPrecio(servicio.precioCentavos)} ({formatearDuracion(servicio.duracionMin)})
                  </span>
                </span>
              </button>

              {profesionalElegido ? (
                <button
                  type="button"
                  className={`${estilos.pasoResumen} ${paso === 'profesional' ? estilos.pasoActivo : ''}`}
                  onClick={() => irAPaso('profesional')}
                >
                  <span className={estilos.pasoEtiqueta}>Profesional:</span>
                  <span>{profesional ? profesional.nombre : 'Me da igual'}</span>
                </button>
              ) : null}

              {inicio ? (
                <button
                  type="button"
                  className={`${estilos.pasoResumen} ${paso === 'horario' ? estilos.pasoActivo : ''}`}
                  onClick={() => irAPaso('horario')}
                >
                  <span className={estilos.pasoEtiqueta}>Horario:</span>
                  <span className="cifras">{formatearFechaHora(inicio, zona)}</span>
                </button>
              ) : null}
            </nav>
          ) : null}

          {paso === 'servicio' ? (
            <section className={estilos.seccion} aria-labelledby="paso-servicio">
              <div className={estilos.cabeceraPaso}>
                <h2 id="paso-servicio" ref={refTituloPaso} tabIndex={-1} className={estilos.tituloPaso}>
                  1. Elige un servicio
                </h2>
              </div>
              <div className={estilos.listaOpciones}>
                {servicios.map((item) => {
                  const activo = item.id === servicioId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`${estilos.opcion} ${activo ? estilos.opcionSeleccionada : ''}`}
                      onClick={() => seleccionarServicio(item)}
                      aria-pressed={activo}
                    >
                      <span className={estilos.opcionInfo}>
                        <span className={estilos.opcionNombre}>{item.nombre}</span>
                        {item.descripcion ? <span className={estilos.opcionDesc}>{item.descripcion}</span> : null}
                      </span>
                      <span className={estilos.opcionMeta}>
                        <span className={`${estilos.precio} cifras`}>{formatearPrecio(item.precioCentavos)}</span>
                        <span className={`${estilos.duracion} cifras`}>{formatearDuracion(item.duracionMin)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {paso === 'profesional' && servicio ? (
            <section className={estilos.seccion} aria-labelledby="paso-profesional">
              <div className={estilos.cabeceraPaso}>
                <h2 id="paso-profesional" ref={refTituloPaso} tabIndex={-1} className={estilos.tituloPaso}>
                  2. ¿Con quién prefieres atenderte?
                </h2>
                <Boton variante="fantasma" compacto onClick={() => irAPaso('servicio')}>
                  <IconoIzquierda tam={16} />
                  Cambiar servicio
                </Boton>
              </div>
              <div className={estilos.listaOpciones}>
                <button
                  type="button"
                  aria-label="Me da igual"
                  className={`${estilos.opcion} ${profesionalElegido && profesionalId === null ? estilos.opcionSeleccionada : ''}`}
                  onClick={() => seleccionarProfesional(null)}
                >
                  <span className={estilos.opcionInfo}>
                    <span className={estilos.opcionNombre}>Me da igual</span>
                    <span className={estilos.opcionDesc}>
                      Te mostramos todos los horarios disponibles y asignamos a quien tenga más espacio.
                    </span>
                  </span>
                </button>
                {servicio.profesionales.map((prof) => {
                  const activo = profesionalElegido && profesionalId === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      aria-label={prof.nombre}
                      className={`${estilos.opcion} ${activo ? estilos.opcionSeleccionada : ''}`}
                      onClick={() => seleccionarProfesional(prof.id)}
                      aria-pressed={activo}
                    >
                      <span className={estilos.opcionInfo}>
                        <span className={estilos.opcionNombre}>
                          <span
                            className={estilos.puntoColor}
                            style={{ backgroundColor: prof.color }}
                            aria-hidden="true"
                          />
                          {prof.nombre}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {paso === 'horario' && servicio ? (
            <section className={estilos.seccion} aria-labelledby="paso-horario">
              <div className={estilos.cabeceraPaso}>
                <h2 id="paso-horario" ref={refTituloPaso} tabIndex={-1} className={estilos.tituloPaso}>
                  3. Elige día y hora
                </h2>
                <Boton variante="fantasma" compacto onClick={() => irAPaso('profesional')}>
                  <IconoIzquierda tam={16} />
                  Cambiar profesional
                </Boton>
              </div>

              {avisoHuecoOcupado ? <Alerta tipo="aviso">{avisoHuecoOcupado}</Alerta> : null}

              <Suspense fallback={<Esqueleto alto={220} />}>
                <SelectorHorario
                  hoy={hoy}
                  diasMaximos={negocio.diasMaximos}
                  zona={zona}
                  desde={fechaInicioConsulta}
                  alCambiarDesde={setDesde}
                  disponibilidad={consultaDisponibilidad.data}
                  cargando={consultaDisponibilidad.isLoading || consultaDisponibilidad.isFetching}
                  error={
                    consultaDisponibilidad.error instanceof Error
                      ? consultaDisponibilidad.error.message
                      : undefined
                  }
                  alReintentar={() => void consultaDisponibilidad.refetch()}
                  inicioSeleccionado={inicio}
                  alElegirHueco={seleccionarHorario}
                  sugerirCualquierProfesional={profesionalId !== null}
                />
              </Suspense>
            </section>
          ) : null}

          {paso === 'datos' && servicio && inicio ? (
            <section className={estilos.seccion} aria-labelledby="paso-datos">
              <div className={estilos.cabeceraPaso}>
                <h2 id="paso-datos" ref={refTituloPaso} tabIndex={-1} className={estilos.tituloPaso}>
                  4. Tus datos para confirmar
                </h2>
              </div>

              <form className={estilos.formulario} onSubmit={(e) => void manejarEnvio(e)} noValidate>
                {errorGeneral ? (
                  <div ref={refAlertaError} tabIndex={-1}>
                    <Alerta tipo="error">{errorGeneral}</Alerta>
                  </div>
                ) : null}

                <CampoTexto
                  id="reserva-nombre"
                  etiqueta="Nombre completo"
                  autoComplete="name"
                  required
                  value={nombre}
                  onChange={(e) => {
                    setNombre(e.target.value);
                    if (erroresCampo['cliente.nombre']) {
                      setErroresCampo((prev) => ({ ...prev, 'cliente.nombre': '' }));
                    }
                  }}
                  error={erroresCampo['cliente.nombre'] || undefined}
                />

                <CampoTexto
                  id="reserva-telefono"
                  etiqueta="Teléfono"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="999 123 4567"
                  ayuda="10 dígitos para contactarte si hubiera algún cambio."
                  required
                  value={telefono}
                  onChange={(e) => {
                    setTelefono(e.target.value);
                    if (erroresCampo['cliente.telefono']) {
                      setErroresCampo((prev) => ({ ...prev, 'cliente.telefono': '' }));
                    }
                  }}
                  error={erroresCampo['cliente.telefono'] || undefined}
                />

                <CampoTexto
                  id="reserva-correo"
                  etiqueta="Correo electrónico"
                  type="email"
                  autoComplete="email"
                  opcional
                  value={correo}
                  onChange={(e) => {
                    setCorreo(e.target.value);
                    if (erroresCampo['cliente.correo']) {
                      setErroresCampo((prev) => ({ ...prev, 'cliente.correo': '' }));
                    }
                  }}
                  error={erroresCampo['cliente.correo'] || undefined}
                />

                <CampoArea
                  id="reserva-notas"
                  etiqueta="Nota para el negocio"
                  opcional
                  placeholder="Alguna indicación o preferencia para tu cita"
                  maxLength={500}
                  value={notas}
                  onChange={(e) => {
                    setNotas(e.target.value);
                    if (erroresCampo.notas) {
                      setErroresCampo((prev) => ({ ...prev, notas: '' }));
                    }
                  }}
                  error={erroresCampo.notas || undefined}
                />

                <div className={estilos.filaAcciones}>
                  <Boton variante="secundario" onClick={() => irAPaso('horario')}>
                    <IconoIzquierda tam={16} />
                    Volver a horarios
                  </Boton>
                  <Boton
                    type="submit"
                    variante="primario"
                    cargando={mutacionReservar.isPending}
                    textoCargando="Confirmando…"
                  >
                    Confirmar cita
                  </Boton>
                </div>
              </form>
            </section>
          ) : null}
        </div>
      )}
    </MarcoPublico>
  );
}
