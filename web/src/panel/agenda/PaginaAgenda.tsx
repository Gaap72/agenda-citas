// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  fechaEnZona,
  minutosAHora,
} from '@agenda/compartido';
import type { Bloqueo, CitaPanel, FechaLocal, ProfesionalPanel } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Esqueleto, EstadoError, EstadoVacio, InsigniaEstado } from '../../componentes/Estados.tsx';
import {
  IconoAlerta,
  IconoBasura,
  IconoBloqueo,
  IconoDerecha,
  IconoIzquierda,
  IconoMas,
  IconoPaloma,
} from '../../componentes/Iconos.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { textoContraste } from '../../lib/color.ts';
import {
  capitalizarPrimera,
  diaSemanaLocal,
  esFechaValida,
  formatearDiaLocal,
  formatearFechaCorta,
  formatearHora,
  formatearRangoHoras,
  hoyEnZona,
  lunesDeSemana,
  minutosEnZona,
  sumarDiasLocal,
} from '../../lib/fechas.ts';
import { NOMBRE_ESTADO } from '../../lib/formato.ts';
import { usarConsultaMedios } from '../../lib/medios.ts';
import {
  calcularLimitesRejilla,
  colocarBloqueosEnRejilla,
  colocarEnRejilla,
  etiquetaHorarioBloqueo,
  horaInicialNuevaCita,
  tramosFueraDeHorario,
  tramosLibresEnRejilla,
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

export function PaginaAgenda() {
  const api = usarApi();
  const consultas = useQueryClient();
  const { negocio, usuario } = usarPanel();
  const { notificar } = usarAvisos();
  const esMovil = usarConsultaMedios('(max-width: 767px)');
  const [parametros, setParametros] = useSearchParams();

  const zona = negocio.zonaHoraria;
  const esEmpleado = usuario.rol === 'EMPLEADO';

  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const hoy = useMemo(() => hoyEnZona(zona, ahora), [zona, ahora]);

  usarTituloPagina(`Agenda · ${negocio.nombre}`);

  const vista: VistaAgenda = parametros.get('vista') === 'semana' ? 'semana' : 'dia';
  const fechaParam = parametros.get('fecha');
  const fechaBase: FechaLocal = fechaParam && esFechaValida(fechaParam) ? fechaParam : hoy;
  const profesionalParam = parametros.get('profesional') ?? '';

  function actualizarUrl(cambios: { vista?: VistaAgenda; fecha?: FechaLocal; profesional?: string }) {
    const siguiente = new URLSearchParams(parametros);
    const nuevaVista = cambios.vista ?? vista;
    const nuevaFecha = cambios.fecha ?? fechaBase;
    const nuevoProf = cambios.profesional !== undefined ? cambios.profesional : profesionalParam;

    if (nuevaVista === 'semana') siguiente.set('vista', 'semana');
    else siguiente.delete('vista');

    if (nuevaFecha === hoy) siguiente.delete('fecha');
    else siguiente.set('fecha', nuevaFecha);

    if (nuevaVista === 'semana' && nuevoProf) siguiente.set('profesional', nuevoProf);
    else siguiente.delete('profesional');

    setParametros(siguiente, { replace: true });
  }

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
  const [bloqueoPorBorrar, setBloqueoPorBorrar] = useState<{ bloqueo: Bloqueo; fecha: FechaLocal } | null>(null);

  // Roving tabindex: guarda el índice activo de cada columna para mantener una sola parada de Tab.
  const [focoPorColumna, setFocoPorColumna] = useState<Record<number, number>>({});
  const refRejilla = useRef<HTMLDivElement | null>(null);

  const rango = useMemo(() => {
    if (vista === 'dia') return { desde: fechaBase, hasta: fechaBase };
    const lunes = lunesDeSemana(fechaBase);
    return { desde: lunes, hasta: sumarDiasLocal(lunes, 6) };
  }, [vista, fechaBase]);

  const consultaProfesionales = useQuery({
    queryKey: ['panel', 'profesionales'],
    queryFn: () => api.panel.profesionales(),
  });

  const consultaServicios = useQuery({
    queryKey: ['panel', 'servicios'],
    queryFn: () => api.panel.servicios(),
  });

  const todosProfesionales = useMemo(() => consultaProfesionales.data ?? [], [consultaProfesionales.data]);

  const profesionalesVisibles = useMemo(() => {
    const activos = todosProfesionales.filter((p) => p.activo);
    if (esEmpleado) {
      return activos.filter((p) => p.id === usuario.profesionalId);
    }
    return activos;
  }, [todosProfesionales, esEmpleado, usuario.profesionalId]);

  const profesionalSemana: ProfesionalPanel | undefined = useMemo(() => {
    if (!profesionalesVisibles.length) return undefined;
    return (
      profesionalesVisibles.find((p) => p.id === profesionalParam) ??
      profesionalesVisibles.find((p) => p.id === usuario.profesionalId) ??
      profesionalesVisibles[0]
    );
  }, [profesionalesVisibles, profesionalParam, usuario.profesionalId]);

  const consultaAgenda = useQuery({
    queryKey: [
      'panel',
      'agenda',
      rango.desde,
      rango.hasta,
      vista === 'semana' ? profesionalSemana?.id : esEmpleado ? usuario.profesionalId : 'todos',
    ],
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: () =>
      api.panel.agenda({
        desde: rango.desde,
        hasta: rango.hasta,
        profesionalId:
          vista === 'semana'
            ? profesionalSemana?.id
            : esEmpleado
              ? (usuario.profesionalId ?? undefined)
              : undefined,
      }),
  });

  const mutacionBorrarBloqueo = useMutation({
    mutationFn: (id: string) => api.panel.borrarBloqueo(id),
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'bloqueo');
      setBloqueoPorBorrar(null);
      notificar('Bloqueo eliminado.');
    },
    onError: (err) => {
      notificar(err instanceof Error ? err.message : 'No se pudo eliminar el bloqueo.', 'error');
    },
  });

  const citas = useMemo(() => consultaAgenda.data?.citas ?? [], [consultaAgenda.data]);
  const bloqueos = useMemo(() => consultaAgenda.data?.bloqueos ?? [], [consultaAgenda.data]);

  const diasSemana = useMemo(
    () => Array.from({ length: 7 }, (_, i) => sumarDiasLocal(rango.desde, i)),
    [rango.desde],
  );

  const fechasVisibles = useMemo(
    () => (vista === 'dia' ? [fechaBase] : diasSemana),
    [vista, fechaBase, diasSemana],
  );

  const limites = useMemo(() => {
    const horarios =
      vista === 'semana'
        ? (profesionalSemana?.horarios ?? [])
        : profesionalesVisibles.flatMap((p) => p.horarios);
    return calcularLimitesRejilla(citas, horarios, zona, bloqueos, fechasVisibles);
  }, [vista, profesionalSemana, profesionalesVisibles, citas, bloqueos, fechasVisibles, zona]);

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
    actualizarUrl({ fecha: sumarDiasLocal(fechaBase, vista === 'dia' ? delta : delta * 7) });
  }

  function nombreProfesionalBloqueo(bloqueo: Bloqueo): string {
    if (!bloqueo.profesionalId) return 'Todo el negocio';
    return todosProfesionales.find((p) => p.id === bloqueo.profesionalId)?.nombre ?? 'Profesional';
  }

  function obtenerBotonesColumna(indiceColumna: number): HTMLButtonElement[] {
    const contenedor = refRejilla.current;
    if (!contenedor) return [];
    return [...contenedor.querySelectorAll<HTMLButtonElement>(`button[data-col="${indiceColumna}"]`)].sort(
      (a, b) => Number(a.dataset.idx ?? 0) - Number(b.dataset.idx ?? 0),
    );
  }

  function manejarTecladoCelda(
    evento: KeyboardEvent<HTMLButtonElement>,
    indiceColumna: number,
    indiceItem: number,
    totalColumnas: number,
  ) {
    const itemsColumna = obtenerBotonesColumna(indiceColumna);
    const moverA = (colDestino: number, idxDestino: number) => {
      const lista = obtenerBotonesColumna(colDestino);
      if (lista.length === 0) return;
      const seguro = Math.max(0, Math.min(lista.length - 1, idxDestino));
      setFocoPorColumna((prev) => ({ ...prev, [colDestino]: seguro }));
      lista[seguro]?.focus();
    };

    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      moverA(indiceColumna, indiceItem + 1);
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      moverA(indiceColumna, indiceItem - 1);
    } else if (evento.key === 'Home') {
      evento.preventDefault();
      moverA(indiceColumna, 0);
    } else if (evento.key === 'End') {
      evento.preventDefault();
      moverA(indiceColumna, itemsColumna.length - 1);
    } else if (evento.key === 'ArrowRight') {
      evento.preventDefault();
      for (let c = indiceColumna + 1; c < totalColumnas; c += 1) {
        const lista = obtenerBotonesColumna(c);
        if (lista.length > 0) {
          moverA(c, focoPorColumna[c] ?? 0);
          break;
        }
      }
    } else if (evento.key === 'ArrowLeft') {
      evento.preventDefault();
      for (let c = indiceColumna - 1; c >= 0; c -= 1) {
        const lista = obtenerBotonesColumna(c);
        if (lista.length > 0) {
          moverA(c, focoPorColumna[c] ?? 0);
          break;
        }
      }
    }
  }

  function renderizarColumna(
    clave: string,
    indiceColumna: number,
    totalColumnasRejilla: number,
    fechaCol: FechaLocal,
    profesional: ProfesionalPanel,
    citasCol: readonly CitaPanel[],
    bloqueosCol: readonly Bloqueo[],
  ) {
    const colocadas = colocarEnRejilla(citasCol, fechaCol, zona, limites.inicioMin, limites.finMin);
    const bloqueosColocados = colocarBloqueosEnRejilla(bloqueosCol, fechaCol, zona, limites.inicioMin, limites.finMin);
    const diaSem = diaSemanaLocal(fechaCol);
    const fuera = tramosFueraDeHorario(profesional.horarios, diaSem, limites.inicioMin, limites.finMin);
    const libres = tramosLibresEnRejilla(
      profesional.horarios,
      diaSem,
      citasCol,
      bloqueosCol,
      fechaCol,
      zona,
      limites.inicioMin,
      limites.finMin,
    );
    const esHoy = fechaCol === hoy;

    // Orden cronológico de elementos interactivos para navegación con flechas y una sola parada de Tab.
    type ItemInteractivo =
      | { tipo: 'libre'; orden: number; clave: string; dato: (typeof libres)[number] }
      | { tipo: 'bloqueo'; orden: number; clave: string; dato: (typeof bloqueosColocados)[number] }
      | { tipo: 'cita'; orden: number; clave: string; dato: (typeof colocadas)[number] };

    const interactivos: ItemInteractivo[] = [
      ...libres.map((l) => ({ tipo: 'libre' as const, orden: l.inicioMin * 10, clave: `l-${l.inicioMin}`, dato: l })),
      ...bloqueosColocados.map((b) => ({
        tipo: 'bloqueo' as const,
        orden: b.inicioMin * 10 + 1,
        clave: `b-${b.bloqueo.id}`,
        dato: b,
      })),
      ...colocadas.map((c) => ({
        tipo: 'cita' as const,
        orden: c.inicioMin * 10 + 2,
        clave: `c-${c.cita.id}`,
        dato: c,
      })),
    ].sort((a, b) => a.orden - b.orden);

    const indicePorClave = new Map<string, number>();
    interactivos.forEach((item, idx) => indicePorClave.set(item.clave, idx));
    const indiceActivo = Math.min(focoPorColumna[indiceColumna] ?? 0, Math.max(0, interactivos.length - 1));

    return (
      <div key={clave} className={estilos.columna} style={{ height: `${altoRejillaPx}px` }}>
        {/* Líneas guía de cada hora (solo visuales, no interactivas) */}
        {horasMarcas.map((min) => {
          const topPorc = ((min - limites.inicioMin) / (limites.finMin - limites.inicioMin)) * 100;
          return (
            <div key={min} className={estilos.lineaHora} style={{ top: `${topPorc}%` }} aria-hidden="true" />
          );
        })}

        {fuera.map((f, idx) => (
          <div
            key={idx}
            className={estilos.fueraHorario}
            style={{ top: `${f.topPorc}%`, height: `${f.altoPorc}%` }}
            aria-hidden="true"
          />
        ))}

        {libres.map((tramo) => {
          const horaTxt = minutosAHora(tramo.inicioMin);
          const horaFinTxt = minutosAHora(Math.min(1440, Math.min(tramo.finMin, tramo.inicioMin + 60)));
          const idx = indicePorClave.get(`l-${tramo.inicioMin}`) ?? 0;
          return (
            <button
              key={tramo.inicioMin}
              type="button"
              data-col={indiceColumna}
              data-idx={idx}
              tabIndex={idx === indiceActivo ? 0 : -1}
              className={estilos.franjaHoraLibre}
              style={{ top: `${tramo.topPorc}%`, height: `${tramo.altoPorc}%` }}
              aria-label={`Horario libre con ${profesional.nombre} el ${formatearFechaCorta(fechaCol)} de ${horaTxt} a ${minutosAHora(tramo.finMin)}`}
              onFocus={() => setFocoPorColumna((prev) => ({ ...prev, [indiceColumna]: idx }))}
              onKeyDown={(e) => manejarTecladoCelda(e, indiceColumna, idx, totalColumnasRejilla)}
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

        {bloqueosColocados.map(({ bloqueo, topPorc, altoPorc }) => {
          const idx = indicePorClave.get(`b-${bloqueo.id}`) ?? 0;
          const dueño = nombreProfesionalBloqueo(bloqueo);
          const rangoBloq = etiquetaHorarioBloqueo(bloqueo, fechaCol, zona);
          return (
            <div
              key={`${bloqueo.id}-${fechaCol}`}
              className={estilos.bloqueo}
              style={{ top: `${topPorc}%`, height: `${Math.max(altoPorc, 4.5)}%` }}
              title={`${bloqueo.motivo || 'Bloqueado'} · ${dueño} (${rangoBloq})`}
            >
              <span className={estilos.textoBloqueo}>{bloqueo.motivo || 'Bloqueado'}</span>
              <button
                type="button"
                data-col={indiceColumna}
                data-idx={idx}
                tabIndex={idx === indiceActivo ? 0 : -1}
                className={estilos.borrarBloqueo}
                aria-label={`Eliminar bloqueo ${bloqueo.motivo || 'sin motivo'} (${dueño})`}
                onFocus={() => setFocoPorColumna((prev) => ({ ...prev, [indiceColumna]: idx }))}
                onKeyDown={(e) => manejarTecladoCelda(e, indiceColumna, idx, totalColumnasRejilla)}
                onClick={() => setBloqueoPorBorrar({ bloqueo, fecha: fechaCol })}
              >
                <IconoBasura tam={14} />
              </button>
            </div>
          );
        })}

        {colocadas.map(({ cita, inicioMin: iniC, finMin: finC, topPorc, altoPorc, columna, totalColumnas }) => {
          const idx = indicePorClave.get(`c-${cita.id}`) ?? 0;
          const anchoPorc = 100 / totalColumnas;
          const izqPorc = columna * anchoPorc;
          const fondo = cita.profesional.color;
          const altoPx = ((finC - iniC) / 60) * PIXELES_POR_HORA;
          const densidad = altoPx < 38 ? 'baja' : altoPx < 60 ? 'media' : 'alta';

          const esCancelada = cita.estado === 'CANCELADA';
          const esAtendida = cita.estado === 'ATENDIDA';
          const esAusente = cita.estado === 'NO_ASISTIO';

          const estiloBloque =
            cita.estado === 'CONFIRMADA'
              ? {
                  backgroundColor: fondo,
                  color: textoContraste(fondo),
                  borderColor: 'rgba(0, 0, 0, 0.14)',
                }
              : esAtendida
                ? {
                    borderColor: fondo,
                  }
                : undefined;

          const anchoFinal = esCancelada
            ? `calc(${anchoPorc * 0.72}% - 4px)`
            : `calc(${anchoPorc}% - 4px)`;

          const horaInicioTxt = formatearHora(cita.inicio, zona);
          const horaFinTxt = formatearHora(cita.fin, zona);
          const nombreAccesible = `${horaInicioTxt} a ${horaFinTxt}, ${cita.cliente.nombre}, ${cita.servicio.nombre}, ${NOMBRE_ESTADO[cita.estado]}`;

          const claseEstado =
            cita.estado === 'CONFIRMADA'
              ? estilos.citaConfirmada
              : esAtendida
                ? estilos.citaAtendida
                : esAusente
                  ? estilos.citaAusente
                  : estilos.citaCancelada;

          return (
            <button
              key={cita.id}
              type="button"
              data-col={indiceColumna}
              data-idx={idx}
              tabIndex={idx === indiceActivo ? 0 : -1}
              className={`${estilos.citaBloque} ${claseEstado} ${estilos[`densidad_${densidad}`]}`}
              style={{
                top: `${topPorc}%`,
                height: `${altoPorc}%`,
                left: `calc(${izqPorc}% + 2px)`,
                width: anchoFinal,
                ...estiloBloque,
              }}
              aria-label={nombreAccesible}
              onFocus={() => setFocoPorColumna((prev) => ({ ...prev, [indiceColumna]: idx }))}
              onKeyDown={(e) => manejarTecladoCelda(e, indiceColumna, idx, totalColumnasRejilla)}
              onClick={() => setCitaAbierta(cita)}
            >
              {densidad === 'baja' ? (
                <span className={estilos.lineaUnica}>
                  {esAtendida ? <IconoPaloma tam={11} className={estilos.iconoEstado} /> : null}
                  {esAusente ? <IconoAlerta tam={11} className={estilos.iconoEstado} /> : null}
                  <span className="cifras">{horaInicioTxt}</span>{' '}
                  <span className={esAusente ? estilos.textoTachado : undefined}>{cita.cliente.nombre}</span>
                </span>
              ) : densidad === 'media' ? (
                <>
                  <span className={estilos.lineaPrincipal}>
                    {esAtendida ? <IconoPaloma tam={12} className={estilos.iconoEstado} /> : null}
                    {esAusente ? <IconoAlerta tam={12} className={estilos.iconoEstado} /> : null}
                    <span className="cifras">{horaInicioTxt}</span>{' '}
                    <span className={esAusente ? estilos.textoTachado : undefined}>{cita.cliente.nombre}</span>
                  </span>
                  <span className={estilos.citaServicio}>{cita.servicio.nombre}</span>
                </>
              ) : (
                <>
                  <span className={estilos.citaHora}>
                    {esAtendida ? <IconoPaloma tam={12} className={estilos.iconoEstado} /> : null}
                    {esAusente ? <IconoAlerta tam={12} className={estilos.iconoEstado} /> : null}
                    <span className="cifras">
                      {horaInicioTxt} – {horaFinTxt}
                    </span>
                  </span>
                  <span className={`${estilos.citaCliente} ${esAusente ? estilos.textoTachado : ''}`}>
                    {cita.cliente.nombre}
                  </span>
                  <span className={estilos.citaServicio}>{cita.servicio.nombre}</span>
                </>
              )}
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

  const numColumnas = vista === 'dia' ? Math.max(profesionalesVisibles.length, 1) : 7;
  const anchoColumnaMin = vista === 'semana' ? '120px' : '150px';
  const gridTemplate = `64px repeat(${numColumnas}, minmax(${anchoColumnaMin}, 1fr))`;

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <h1 className={estilos.titulo}>Agenda</h1>
        <div className={estilos.accionesCabecera}>
          <Boton
            variante="secundario"
            disabled={esEmpleado && profesionalesVisibles.length === 0}
            onClick={() =>
              setBloqueoConfig({
                fecha: fechaBase,
                horaInicio: '13:00',
                horaFin: '14:00',
                profesionalId: esEmpleado ? (usuario.profesionalId ?? null) : null,
              })
            }
          >
            <IconoBloqueo tam={16} />
            Bloquear
          </Boton>
          <Boton
            variante="primario"
            disabled={!consultaServicios.data?.some((s) => s.activo) || profesionalesVisibles.length === 0}
            onClick={() => {
              const profDestino =
                vista === 'semana' ? profesionalSemana : profesionalesVisibles[0];
              const profsParaHora = profDestino ? [profDestino] : profesionalesVisibles;
              setNuevaCitaConfig({
                fecha: fechaBase,
                hora: horaInicialNuevaCita(fechaBase, hoy, ahora, zona, profsParaHora),
                profesionalId: profDestino?.id,
              });
            }}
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
              onClick={() => actualizarUrl({ vista: 'dia' })}
            >
              Día
            </button>
            <button
              type="button"
              className={`${estilos.segmento} ${vista === 'semana' ? estilos.segmentoActivo : ''}`}
              aria-pressed={vista === 'semana'}
              onClick={() => actualizarUrl({ vista: 'semana', profesional: profesionalSemana?.id ?? '' })}
            >
              Semana
            </button>
          </fieldset>

          <Boton
            variante="secundario"
            compacto
            onClick={() => moverFecha(-1)}
            aria-label={vista === 'dia' ? 'Día anterior' : 'Semana anterior'}
          >
            <IconoIzquierda tam={16} />
          </Boton>
          <Boton variante="secundario" compacto onClick={() => actualizarUrl({ fecha: hoy })}>
            Hoy
          </Boton>
          <Boton
            variante="secundario"
            compacto
            onClick={() => moverFecha(1)}
            aria-label={vista === 'dia' ? 'Día siguiente' : 'Semana siguiente'}
          >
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
              if (e.target.value && esFechaValida(e.target.value)) {
                actualizarUrl({ fecha: e.target.value });
              }
            }}
          />
        </div>

        <div className={estilos.grupo}>
          <span className={estilos.tituloFecha}>
            {vista === 'dia'
              ? capitalizarPrimera(formatearDiaLocal(fechaBase))
              : `${formatearFechaCorta(rango.desde)} – ${formatearFechaCorta(rango.hasta)}`}
          </span>

          {vista === 'semana' && profesionalesVisibles.length > 1 ? (
            <>
              <label className="sr-only" htmlFor="agenda-profesional-semana">
                Profesional de la semana
              </label>
              <select
                id="agenda-profesional-semana"
                className={estilos.selectorInline}
                value={profesionalSemana?.id ?? ''}
                onChange={(e) => actualizarUrl({ profesional: e.target.value })}
              >
                {profesionalesVisibles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </div>
      </div>

      {!esMovil && !cargando && !errorCarga && profesionalesVisibles.length > 0 ? (
        <ul className={estilos.leyendaEstados} aria-label="Leyenda de estados de citas">
          <li className={estilos.itemLeyenda}>
            <span className={`${estilos.muestraLeyenda} ${estilos.muestraConfirmada}`} aria-hidden="true" />
            Confirmada
          </li>
          <li className={estilos.itemLeyenda}>
            <span className={`${estilos.muestraLeyenda} ${estilos.muestraAtendida}`} aria-hidden="true">
              <IconoPaloma tam={10} />
            </span>
            Atendida
          </li>
          <li className={estilos.itemLeyenda}>
            <span className={`${estilos.muestraLeyenda} ${estilos.muestraAusente}`} aria-hidden="true">
              <IconoAlerta tam={10} />
            </span>
            No asistió
          </li>
          <li className={estilos.itemLeyenda}>
            <span className={`${estilos.muestraLeyenda} ${estilos.muestraCancelada}`} aria-hidden="true" />
            Cancelada (hueco libre)
          </li>
        </ul>
      ) : null}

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
      ) : profesionalesVisibles.length === 0 ? (
        <EstadoVacio
          titulo={esEmpleado ? 'Sin agenda asignada' : 'Sin profesionales activos'}
          descripcion={
            esEmpleado
              ? 'Tu cuenta no está vinculada a un profesional activo. Pide a administración que revise tu perfil.'
              : 'Activa o agrega al menos un profesional en la sección de Equipo para mostrar la agenda.'
          }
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
                <h2 className={estilos.tituloDiaMovil}>{capitalizarPrimera(formatearDiaLocal(dia))}</h2>
                {bloqueosDia.map((b) => {
                  const dueño = nombreProfesionalBloqueo(b);
                  return (
                    <div key={b.id} className={estilos.itemBloqueoMovil}>
                      <span className={estilos.infoMovil}>
                        <strong className="cifras">{etiquetaHorarioBloqueo(b, dia, zona)}</strong>
                        <span className={estilos.metaMovil}>
                          {b.motivo || 'Bloqueo'} · {dueño}
                        </span>
                      </span>
                      <Boton
                        variante="fantasma"
                        compacto
                        aria-label={`Eliminar bloqueo ${b.motivo || 'sin motivo'} (${dueño})`}
                        onClick={() => setBloqueoPorBorrar({ bloqueo: b, fecha: dia })}
                      >
                        <IconoBasura tam={16} />
                      </Boton>
                    </div>
                  );
                })}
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
                      onClick={() => setCitaAbierta(cita)}
                    >
                      <span className={estilos.infoMovil}>
                        <strong className="cifras">
                          {formatearRangoHoras(cita.inicio, cita.fin, zona)} · {cita.cliente.nombre}
                        </strong>
                        <span className={estilos.metaMovil}>
                          <span
                            className={estilos.puntoColumna}
                            style={{ backgroundColor: cita.profesional.color }}
                            aria-hidden="true"
                          />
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
              ? profesionalesVisibles.map((p) => (
                  <div key={p.id} className={estilos.cabeceraColumna}>
                    <span className={estilos.puntoColumna} style={{ backgroundColor: p.color }} aria-hidden="true" />
                    <span>{p.nombre}</span>
                  </div>
                ))
              : diasSemana.map((dia) => (
                  <div key={dia} className={`${estilos.cabeceraColumna} ${estilos.cabeceraColumnaSemana}`}>
                    <span>{formatearFechaCorta(dia)}</span>
                  </div>
                ))}
          </div>

          <div ref={refRejilla} className={estilos.cuerpoRejilla} style={{ gridTemplateColumns: gridTemplate }}>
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
              ? profesionalesVisibles.map((prof, idxCol) =>
                  renderizarColumna(
                    prof.id,
                    idxCol,
                    profesionalesVisibles.length,
                    fechaBase,
                    prof,
                    citas.filter((c) => c.profesional.id === prof.id),
                    bloqueos.filter((b) => b.profesionalId === null || b.profesionalId === prof.id),
                  ),
                )
              : profesionalSemana
                ? diasSemana.map((dia, idxCol) =>
                    renderizarColumna(
                      dia,
                      idxCol,
                      diasSemana.length,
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
          profesionales={todosProfesionales}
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

      <Dialogo abierto={Boolean(huecoLibre)} titulo="Horario libre" alCerrar={() => setHuecoLibre(null)}>
        {huecoLibre ? (
          <div className={estilos.accionesHueco}>
            <p>
              <strong>{capitalizarPrimera(formatearDiaLocal(huecoLibre.fecha))}</strong> a las{' '}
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

      <Dialogo
        abierto={Boolean(bloqueoPorBorrar)}
        titulo="¿Eliminar bloqueo?"
        alCerrar={() => setBloqueoPorBorrar(null)}
      >
        {bloqueoPorBorrar ? (
          <div className={estilos.accionesHueco}>
            <p>
              Se eliminará el bloqueo{' '}
              <strong>{bloqueoPorBorrar.bloqueo.motivo || 'sin motivo'}</strong> ({nombreProfesionalBloqueo(bloqueoPorBorrar.bloqueo)},{' '}
              <span className="cifras">
                {etiquetaHorarioBloqueo(bloqueoPorBorrar.bloqueo, bloqueoPorBorrar.fecha, zona)}
              </span>
              ) y ese horario volverá a quedar disponible.
            </p>
            <div className={estilos.pieConfirmacion}>
              <Boton variante="secundario" onClick={() => setBloqueoPorBorrar(null)}>
                Cancelar
              </Boton>
              <Boton
                variante="peligro"
                cargando={mutacionBorrarBloqueo.isPending}
                textoCargando="Eliminando…"
                onClick={() => mutacionBorrarBloqueo.mutate(bloqueoPorBorrar.bloqueo.id)}
              >
                Sí, eliminar bloqueo
              </Boton>
            </div>
          </div>
        ) : null}
      </Dialogo>
    </div>
  );
}
