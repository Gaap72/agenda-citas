// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Disponibilidad, FechaLocal } from '@agenda/compartido';
import { useMemo, useState } from 'react';
import { Boton } from '../componentes/Boton.tsx';
import { Esqueleto, EstadoError, EstadoVacio } from '../componentes/Estados.tsx';
import { IconoDerecha, IconoIzquierda } from '../componentes/Iconos.tsx';
import {
  NOMBRE_FRANJA,
  fechaEnZonaLocal,
  formatearDiaCorto,
  formatearDiaLocal,
  formatearFechaCorta,
  formatearHora,
  franjaDelDia,
  minutosEnZona,
  sumarDiasLocal,
} from '../lib/fechas.ts';
import type { FranjaHoraria } from '../lib/fechas.ts';
import estilos from './SelectorHorario.module.css';

export interface PropiedadesSelectorHorario {
  hoy: FechaLocal;
  diasMaximos: number;
  zona: string;
  desde: FechaLocal;
  alCambiarDesde: (nuevaFecha: FechaLocal) => void;
  disponibilidad?: Disponibilidad;
  cargando: boolean;
  error?: string;
  alReintentar: () => void;
  inicioSeleccionado: string | null;
  alElegirHueco: (inicioIso: string) => void;
  /** Solo verdadero en la reserva nueva cuando se filtró por un profesional concreto. */
  sugerirCualquierProfesional?: boolean;
}

const ORDEN_FRANJAS: readonly FranjaHoraria[] = ['manana', 'tarde', 'noche'];

export function SelectorHorario({
  hoy,
  diasMaximos,
  zona,
  desde,
  alCambiarDesde,
  disponibilidad,
  cargando,
  error,
  alReintentar,
  inicioSeleccionado,
  alElegirHueco,
  sugerirCualquierProfesional = false,
}: PropiedadesSelectorHorario) {
  const ultimaFecha = sumarDiasLocal(hoy, diasMaximos);
  const diasDisponibles = useMemo(() => disponibilidad?.dias ?? [], [disponibilidad]);
  const [diaElegido, setDiaElegido] = useState<FechaLocal | null>(() =>
    inicioSeleccionado ? fechaEnZonaLocal(inicioSeleccionado, zona) : null,
  );

  const diaActual = useMemo(() => {
    if (!diasDisponibles.length) return null;
    const presente = diasDisponibles.find((d) => d.fecha === diaElegido && d.huecos.length > 0);
    if (presente) return presente;
    return diasDisponibles.find((d) => d.huecos.length > 0) ?? diasDisponibles[0] ?? null;
  }, [diasDisponibles, diaElegido]);

  const grupos = useMemo(() => {
    const mapa: Record<FranjaHoraria, { inicio: string; hora: string }[]> = {
      manana: [],
      tarde: [],
      noche: [],
    };
    if (!diaActual) return mapa;
    for (const hueco of diaActual.huecos) {
      const franja = franjaDelDia(minutosEnZona(hueco.inicio, zona));
      mapa[franja].push({ inicio: hueco.inicio, hora: formatearHora(hueco.inicio, zona) });
    }
    return mapa;
  }, [diaActual, zona]);

  const puedeRetroceder = desde > hoy;
  const siguienteDesde = sumarDiasLocal(desde, 7);
  const puedeAvanzar = siguienteDesde <= ultimaFecha;

  function irSemanaAnterior() {
    const previo = sumarDiasLocal(desde, -7);
    alCambiarDesde(previo < hoy ? hoy : previo);
  }

  function irSemanaSiguiente() {
    if (puedeAvanzar) alCambiarDesde(siguienteDesde);
  }

  const finSemana = sumarDiasLocal(desde, 6);
  const sinHuecosEnSemana =
    !cargando && !error && diasDisponibles.length > 0 && diasDisponibles.every((d) => d.huecos.length === 0);

  return (
    <div className={estilos.contenedor}>
      <div className={estilos.barraSemana}>
        <Boton
          variante="secundario"
          compacto
          onClick={irSemanaAnterior}
          disabled={!puedeRetroceder || cargando}
          aria-label="Semana anterior"
        >
          <IconoIzquierda tam={18} />
          Anterior
        </Boton>
        <span className={estilos.rangoSemana}>
          {formatearFechaCorta(desde)} – {formatearFechaCorta(finSemana)}
        </span>
        <Boton
          variante="secundario"
          compacto
          onClick={irSemanaSiguiente}
          disabled={!puedeAvanzar || cargando}
          aria-label="Semana siguiente"
        >
          Siguiente
          <IconoDerecha tam={18} />
        </Boton>
      </div>

      {error ? (
        <EstadoError
          titulo="No pudimos consultar la disponibilidad"
          mensaje={error}
          alReintentar={alReintentar}
        />
      ) : cargando ? (
        <>
          <div className={estilos.esqueletoSemana}>
            {Array.from({ length: 7 }, (_, i) => (
              <Esqueleto key={i} alto={60} />
            ))}
          </div>
          <div className={estilos.esqueletoHoras}>
            {Array.from({ length: 8 }, (_, i) => (
              <Esqueleto key={i} alto={44} />
            ))}
          </div>
        </>
      ) : (
        <>
          <fieldset className={estilos.dias}>
            <legend className="sr-only">Días de la semana</legend>
            {diasDisponibles.map((dia) => {
              const { semana, numero } = formatearDiaCorto(dia.fecha);
              const tieneHuecos = dia.huecos.length > 0;
              const seleccionado = dia.fecha === diaActual?.fecha;
              const etiquetaCompleta = `${formatearDiaLocal(dia.fecha)}, ${
                tieneHuecos ? `${dia.huecos.length} horarios disponibles` : 'sin horarios disponibles'
              }`;
              return (
                <button
                  key={dia.fecha}
                  type="button"
                  className={[
                    estilos.dia,
                    seleccionado ? estilos.diaSeleccionado : '',
                    !tieneHuecos ? estilos.diaSinHuecos : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  disabled={!tieneHuecos}
                  aria-pressed={seleccionado}
                  aria-label={etiquetaCompleta}
                  onClick={() => setDiaElegido(dia.fecha)}
                >
                  <span className={estilos.diaSemana}>{semana}</span>
                  <span className={`${estilos.diaNumero} cifras`}>{numero}</span>
                  {tieneHuecos ? <span className={estilos.puntoHuecos} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </fieldset>

          {sinHuecosEnSemana ? (
            <EstadoVacio
              titulo="Sin horarios esta semana"
              descripcion={
                sugerirCualquierProfesional
                  ? 'No quedan espacios disponibles en estos siete días. Prueba con la semana siguiente o elige «Me da igual» en profesional.'
                  : 'No quedan espacios disponibles en estos siete días. Prueba con la semana siguiente.'
              }
              accion={
                puedeAvanzar ? (
                  <Boton variante="secundario" onClick={irSemanaSiguiente}>
                    Ver semana siguiente
                  </Boton>
                ) : undefined
              }
            />
          ) : diaActual && diaActual.huecos.length > 0 ? (
            <div className={estilos.franjas}>
              {ORDEN_FRANJAS.map((franja) => {
                const items = grupos[franja];
                if (!items.length) return null;
                return (
                  <section key={franja} className={estilos.grupoFranja} aria-label={NOMBRE_FRANJA[franja]}>
                    <h3 className={estilos.tituloFranja}>{NOMBRE_FRANJA[franja]}</h3>
                    <div className={estilos.horas}>
                      {items.map((item) => {
                        const activa = inicioSeleccionado === item.inicio;
                        return (
                          <button
                            key={item.inicio}
                            type="button"
                            className={`${estilos.hora} ${activa ? estilos.horaSeleccionada : ''} cifras`}
                            aria-pressed={activa}
                            onClick={() => alElegirHueco(item.inicio)}
                          >
                            {item.hora}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
