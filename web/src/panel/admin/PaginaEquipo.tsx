// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  DIAS_SEMANA,
  camposConError,
  esquemaProfesional,
  horaAMinutos,
  minutosAHora,
} from '@agenda/compartido';
import type { ProfesionalPanel, ServicioPanel } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta, Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import { IconoBasura, IconoMas } from '../../componentes/Iconos.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { COLORES_EQUIPO_SUGERIDOS, textoContraste } from '../../lib/color.ts';
import { separarErroresCampo } from '../../lib/errores.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Admin.module.css';

interface TramoEditable {
  id: number;
  diaSemana: number;
  inicio: string;
  fin: string;
}

let contadorTramo = 1;

const CONTROLES_PROFESIONAL = ['nombre', 'orden', 'color'] as const;

function formatearErroresHorarios(
  mapa: Record<string, string>,
  tramos: readonly TramoEditable[],
): Record<string, string> {
  const resultado: Record<string, string> = {};
  for (const [clave, mensaje] of Object.entries(mapa)) {
    const coincidencia = /^horarios\.(\d+)\./.exec(clave);
    if (coincidencia) {
      const idx = Number(coincidencia[1]);
      const tramo = tramos[idx];
      const dia = tramo ? (DIAS_SEMANA[tramo.diaSemana - 1] ?? `tramo ${idx + 1}`) : `tramo ${idx + 1}`;
      resultado[clave] = `Horario de ${dia.toLowerCase()}: ${mensaje}`;
    } else {
      resultado[clave] = mensaje;
    }
  }
  return resultado;
}

function DialogoProfesional({
  profesional,
  servicios,
  siguienteOrden,
  alCerrar,
}: {
  profesional: ProfesionalPanel | null;
  servicios: readonly ServicioPanel[];
  siguienteOrden: number;
  alCerrar: () => void;
}) {
  const api = usarApi();
  const consultas = useQueryClient();
  const { notificar } = usarAvisos();

  const [nombre, setNombre] = useState(profesional?.nombre ?? '');
  const [color, setColor] = useState(profesional?.color ?? COLORES_EQUIPO_SUGERIDOS[0]);
  const [activo, setActivo] = useState(profesional?.activo ?? true);
  const [orden, setOrden] = useState(String(profesional?.orden ?? siguienteOrden));
  const [servicioIds, setServicioIds] = useState<string[]>(profesional?.servicioIds ?? []);
  const [tramos, setTramos] = useState<TramoEditable[]>(() =>
    (profesional?.horarios ?? []).map((h) => ({
      id: contadorTramo++,
      diaSemana: h.diaSemana,
      inicio: minutosAHora(h.inicioMin),
      fin: minutosAHora(h.finMin),
    })),
  );
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacion = useMutation({
    mutationFn: (datos: Parameters<typeof api.admin.crearProfesional>[0]) =>
      profesional ? api.admin.editarProfesional(profesional.id, datos) : api.admin.crearProfesional(datos),
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'profesional');
      notificar(profesional ? 'Profesional actualizado.' : 'Profesional agregado.');
      alCerrar();
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        const enriquecidos = formatearErroresHorarios(err.campos, tramos);
        const separados = separarErroresCampo(enriquecidos, CONTROLES_PROFESIONAL);
        setErrores(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo guardar al profesional.');
    },
  });

  function alternarServicio(id: string) {
    setServicioIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function agregarTramo(diaSemanaNum: number) {
    const existentes = tramos.filter((t) => t.diaSemana === diaSemanaNum);
    const ultimoFin = existentes.at(-1)?.fin;
    const inicioSugerido = ultimoFin && ultimoFin < '16:00' ? '16:00' : '09:00';
    const finSugerido = inicioSugerido === '16:00' ? '20:00' : '14:00';
    setTramos((prev) => [
      ...prev,
      { id: contadorTramo++, diaSemana: diaSemanaNum, inicio: inicioSugerido, fin: finSugerido },
    ]);
  }

  function actualizarTramo(id: number, campo: 'inicio' | 'fin', valor: string) {
    setTramos((prev) => prev.map((t) => (t.id === id ? { ...t, [campo]: valor } : t)));
  }

  function quitarTramo(id: number) {
    setTramos((prev) => prev.filter((t) => t.id !== id));
  }

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const horariosConvertidos: { diaSemana: number; inicioMin: number; finMin: number }[] = [];
    for (const t of tramos) {
      const ini = horaAMinutos(t.inicio.trim());
      const fin = horaAMinutos(t.fin.trim());
      if (ini === null || fin === null) {
        const dia = DIAS_SEMANA[t.diaSemana - 1]?.toLowerCase() ?? 'la semana';
        setErrores({});
        setErrorGeneral(`Revisa el horario de ${dia}: usa formato 24 h (HH:MM, hasta 24:00).`);
        return;
      }
      horariosConvertidos.push({ diaSemana: t.diaSemana, inicioMin: ini, finMin: fin });
    }

    const entrada = {
      nombre,
      color,
      activo,
      orden: Number(orden),
      servicioIds,
      horarios: horariosConvertidos,
    };

    const validacion = esquemaProfesional.safeParse(entrada);
    if (!validacion.success) {
      const mapa = formatearErroresHorarios(camposConError(validacion.error), tramos);
      const separados = separarErroresCampo(mapa, CONTROLES_PROFESIONAL);
      setErrores(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }

    setErrores({});
    setErrorGeneral(null);
    mutacion.mutate(entrada);
  }

  return (
    <Dialogo abierto titulo={profesional ? 'Editar profesional' : 'Nuevo profesional'} ancho alCerrar={alCerrar}>
      <form className={estilos.formulario} onSubmit={manejarEnvio} noValidate>
        {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="prof-nombre"
            etiqueta="Nombre"
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={errores.nombre}
          />
          <CampoTexto
            id="prof-orden"
            etiqueta="Orden"
            type="number"
            min={0}
            max={999}
            value={orden}
            onChange={(e) => setOrden(e.target.value)}
            error={errores.orden}
          />
        </div>

        <div>
          <label htmlFor="prof-color" style={{ display: 'block', fontSize: 'var(--tam-sm)', fontWeight: 600, marginBottom: 6 }}>
            Color en la agenda
          </label>
          <div className={estilos.paletaColores}>
            <input
              id="prof-color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              style={{ width: 44, height: 44, padding: 2, border: '1px solid var(--color-borde-fuerte)', borderRadius: 6 }}
            />
            {COLORES_EQUIPO_SUGERIDOS.map((c) => (
              <button
                key={c}
                type="button"
                className={`${estilos.muestraColor} ${color.toLowerCase() === c ? estilos.muestraColorActiva : ''}`}
                style={{ backgroundColor: c }}
                aria-label={`Elegir color ${c}`}
                onClick={() => setColor(c)}
              />
            ))}
            <span
              className={estilos.vistaPreviaColor}
              style={{ backgroundColor: color, color: textoContraste(color) }}
            >
              Vista previa
            </span>
          </div>
          {errores.color ? (
            <p role="alert" style={{ color: 'var(--color-error)', fontSize: 'var(--tam-xs)', marginTop: 4 }}>
              {errores.color}
            </p>
          ) : null}
        </div>

        <label className={estilos.casilla}>
          <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
          Activo en la agenda
        </label>

        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontSize: 'var(--tam-sm)', fontWeight: 600, marginBottom: 6 }}>
            Servicios que atiende
          </legend>
          <div className={estilos.grupoOpciones}>
            {servicios.map((s) => (
              <label key={s.id} className={estilos.casilla}>
                <input
                  type="checkbox"
                  checked={servicioIds.includes(s.id)}
                  onChange={() => alternarServicio(s.id)}
                />
                {s.nombre}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <legend style={{ fontSize: 'var(--tam-sm)', fontWeight: 600, marginBottom: 6 }}>
            Horario semanal (formato 24 h, por ejemplo 09:00 a 20:00 o 24:00)
          </legend>
          {DIAS_SEMANA.map((nombreDia, indice) => {
            const numDia = indice + 1;
            const tramosDia = tramos.filter((t) => t.diaSemana === numDia);
            return (
              <div key={numDia} className={estilos.horariosDia}>
                <div className={estilos.cabeceraDia}>
                  <strong style={{ fontSize: 'var(--tam-sm)' }}>{nombreDia}</strong>
                  <Boton variante="fantasma" compacto onClick={() => agregarTramo(numDia)}>
                    <IconoMas tam={14} />
                    Añadir tramo
                  </Boton>
                </div>
                {tramosDia.length === 0 ? (
                  <span style={{ fontSize: 'var(--tam-xs)', color: 'var(--color-texto-tenue)' }}>Descanso</span>
                ) : (
                  tramosDia.map((t) => (
                    <div key={t.id} className={estilos.filaTramo}>
                      <label className="sr-only" htmlFor={`tramo-ini-${t.id}`}>
                        Inicio {nombreDia}
                      </label>
                      <input
                        id={`tramo-ini-${t.id}`}
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        placeholder="09:00"
                        className={`${estilos.inputHora} cifras`}
                        value={t.inicio}
                        onChange={(e) => actualizarTramo(t.id, 'inicio', e.target.value)}
                      />
                      <span>a</span>
                      <label className="sr-only" htmlFor={`tramo-fin-${t.id}`}>
                        Fin {nombreDia}
                      </label>
                      <input
                        id={`tramo-fin-${t.id}`}
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        placeholder="20:00"
                        className={`${estilos.inputHora} cifras`}
                        value={t.fin}
                        onChange={(e) => actualizarTramo(t.id, 'fin', e.target.value)}
                      />
                      <Boton
                        variante="fantasma"
                        compacto
                        aria-label={`Quitar tramo de ${nombreDia}`}
                        onClick={() => quitarTramo(t.id)}
                      >
                        <IconoBasura tam={15} />
                      </Boton>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </fieldset>

        <div className={estilos.pieDialogo}>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" variante="primario" cargando={mutacion.isPending} textoCargando="Guardando…">
            Guardar profesional
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}

export function PaginaEquipo() {
  const api = usarApi();
  const { negocio } = usarPanel();
  usarTituloPagina(`Equipo · ${negocio.nombre}`);

  const [editando, setEditando] = useState<ProfesionalPanel | 'nuevo' | null>(null);

  const consultaProf = useQuery({
    queryKey: ['panel', 'profesionales'],
    queryFn: () => api.panel.profesionales(),
  });

  const consultaServ = useQuery({
    queryKey: ['panel', 'servicios'],
    queryFn: () => api.panel.servicios(),
  });

  const profesionales = consultaProf.data ?? [];
  const servicios = consultaServ.data ?? [];

  function resumenHorario(prof: ProfesionalPanel): string {
    const diasUnicos = new Set(prof.horarios.map((h) => h.diaSemana));
    if (diasUnicos.size === 0) return 'Sin horario configurado';
    return [...diasUnicos]
      .sort((a, b) => a - b)
      .map((d) => DIAS_SEMANA[d - 1]?.slice(0, 3) ?? '')
      .join(', ');
  }

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <div>
          <h1 className={estilos.titulo}>Equipo</h1>
          <p className={estilos.subtitulo}>Profesionales, servicios que realizan y sus horarios semanales.</p>
        </div>
        <Boton variante="primario" onClick={() => setEditando('nuevo')}>
          <IconoMas tam={16} />
          Nuevo profesional
        </Boton>
      </div>

      {consultaProf.error ? (
        <EstadoError
          mensaje={consultaProf.error instanceof Error ? consultaProf.error.message : 'No pudimos cargar el equipo.'}
          alReintentar={() => void consultaProf.refetch()}
        />
      ) : consultaProf.isLoading ? (
        <div className={estilos.lista} aria-label="Cargando equipo">
          <Esqueleto alto={80} />
          <Esqueleto alto={80} />
        </div>
      ) : profesionales.length === 0 ? (
        <EstadoVacio
          titulo="Aún no hay profesionales"
          descripcion="Agrega a las personas que atienden citas y configura sus días y horarios de trabajo."
          accion={
            <Boton variante="primario" onClick={() => setEditando('nuevo')}>
              Agregar profesional
            </Boton>
          }
        />
      ) : (
        <div className={estilos.lista}>
          {profesionales.map((prof) => (
            <article key={prof.id} className={`${estilos.tarjeta} ${!prof.activo ? estilos.tarjetaInactiva : ''}`}>
              <div className={estilos.info}>
                <div className={estilos.filaTitulo}>
                  <span className={estilos.puntoColor} style={{ backgroundColor: prof.color }} aria-hidden="true" />
                  <h2 className={estilos.nombre}>{prof.nombre}</h2>
                  {!prof.activo ? <span className={estilos.etiquetaInactiva}>Inactivo</span> : null}
                </div>
                <p className={estilos.meta}>
                  {prof.servicioIds.length} servicio{prof.servicioIds.length === 1 ? '' : 's'} · {resumenHorario(prof)}
                </p>
              </div>
              <Boton variante="secundario" compacto onClick={() => setEditando(prof)}>
                Editar
              </Boton>
            </article>
          ))}
        </div>
      )}

      {editando !== null ? (
        <DialogoProfesional
          profesional={editando === 'nuevo' ? null : editando}
          servicios={servicios}
          siguienteOrden={profesionales.length}
          alCerrar={() => setEditando(null)}
        />
      ) : null}
    </div>
  );
}
