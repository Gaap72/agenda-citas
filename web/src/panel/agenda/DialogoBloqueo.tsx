// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { camposConError, esquemaBloqueo, horaAMinutos, instanteLocal } from '@agenda/compartido';
import type { FechaLocal, ProfesionalPanel } from '@agenda/compartido';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoSelector, CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta } from '../../componentes/Estados.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { separarErroresCampo } from '../../lib/errores.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './DialogosAgenda.module.css';

export interface PropiedadesDialogoBloqueo {
  fechaInicial: FechaLocal;
  horaInicioInicial: string;
  horaFinInicial: string;
  profesionalInicialId: string | null;
  profesionales: readonly ProfesionalPanel[];
  zona: string;
  alCerrar: () => void;
}

const CONTROLES_BLOQUEO = ['fin', 'motivo'] as const;

export function DialogoBloqueo({
  fechaInicial,
  horaInicioInicial,
  horaFinInicial,
  profesionalInicialId,
  profesionales,
  zona,
  alCerrar,
}: PropiedadesDialogoBloqueo) {
  const api = usarApi();
  const consultas = useQueryClient();
  const { usuario } = usarPanel();
  const { notificar } = usarAvisos();

  const esEmpleado = usuario.rol === 'EMPLEADO';

  const profesionalesDisponibles = useMemo(() => {
    const activos = profesionales.filter((p) => p.activo);
    return esEmpleado ? activos.filter((p) => p.id === usuario.profesionalId) : activos;
  }, [profesionales, esEmpleado, usuario.profesionalId]);

  const [profesionalId, setProfesionalId] = useState<string>(() => {
    if (esEmpleado) return usuario.profesionalId ?? profesionalesDisponibles[0]?.id ?? '';
    return profesionalInicialId ?? '';
  });
  const [fechaInicio, setFechaInicio] = useState<FechaLocal>(fechaInicial);
  const [horaInicio, setHoraInicio] = useState(horaInicioInicial);
  const [fechaFin, setFechaFin] = useState<FechaLocal>(fechaInicial);
  const [horaFin, setHoraFin] = useState(horaFinInicial);
  const [motivo, setMotivo] = useState('');
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacionCrear = useMutation({
    mutationFn: api.panel.crearBloqueo,
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'bloqueo');
      notificar('Bloqueo registrado.');
      alCerrar();
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        const separados = separarErroresCampo(err.campos, CONTROLES_BLOQUEO);
        setErroresCampo(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo guardar el bloqueo.');
    },
  });

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const minIni = horaAMinutos(horaInicio);
    const minFin = horaAMinutos(horaFin);
    if (minIni === null || minFin === null) {
      setErrorGeneral('Escribe horas válidas (HH:MM).');
      return;
    }
    const instIni = instanteLocal(fechaInicio, minIni, zona);
    const instFin = instanteLocal(fechaFin, minFin, zona);
    if (!instIni || !instFin) {
      setErrorGeneral('Alguna de las horas elegidas no es válida en esa fecha.');
      return;
    }

    const entrada = {
      profesionalId: profesionalId || null,
      inicio: instIni.toISOString(),
      fin: instFin.toISOString(),
      motivo,
    };

    const validacion = esquemaBloqueo.safeParse(entrada);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_BLOQUEO);
      setErroresCampo(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }

    setErroresCampo({});
    setErrorGeneral(null);
    mutacionCrear.mutate(entrada);
  }

  return (
    <Dialogo abierto titulo="Bloquear horario" alCerrar={alCerrar}>
      <form className={estilos.cuerpo} onSubmit={manejarEnvio} noValidate>
        {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

        <CampoSelector
          id="bloqueo-profesional"
          etiqueta="Aplica a"
          value={profesionalId}
          disabled={esEmpleado}
          onChange={(e) => setProfesionalId(e.target.value)}
        >
          {!esEmpleado ? <option value="">Todo el negocio (cierre general)</option> : null}
          {profesionalesDisponibles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </CampoSelector>

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="bloqueo-fecha-inicio"
            etiqueta="Fecha inicial"
            type="date"
            required
            value={fechaInicio}
            onChange={(e) => setFechaInicio(e.target.value)}
          />
          <CampoTexto
            id="bloqueo-hora-inicio"
            etiqueta="Hora inicial"
            type="time"
            required
            value={horaInicio}
            onChange={(e) => setHoraInicio(e.target.value)}
          />
        </div>

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="bloqueo-fecha-fin"
            etiqueta="Fecha final"
            type="date"
            required
            value={fechaFin}
            onChange={(e) => setFechaFin(e.target.value)}
            error={erroresCampo.fin}
          />
          <CampoTexto
            id="bloqueo-hora-fin"
            etiqueta="Hora final"
            type="time"
            required
            value={horaFin}
            onChange={(e) => setHoraFin(e.target.value)}
          />
        </div>

        <CampoTexto
          id="bloqueo-motivo"
          etiqueta="Motivo"
          opcional
          placeholder="Ej. Comida, mantenimiento, día festivo"
          maxLength={120}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          error={erroresCampo.motivo}
        />

        <div className={estilos.pie}>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" variante="primario" cargando={mutacionCrear.isPending} textoCargando="Guardando…">
            Guardar bloqueo
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}
