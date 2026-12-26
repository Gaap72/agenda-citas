// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  TRANSICIONES,
  fechaEnZona,
  formatearDia,
  formatearHora,
  formatearPrecio,
  formatearTelefono,
  horaAMinutos,
  instanteLocal,
} from '@agenda/compartido';
import type { CitaPanel, EstadoCita, ProfesionalPanel } from '@agenda/compartido';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoArea, CampoSelector, CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta, InsigniaEstado } from '../../componentes/Estados.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { formatearRangoHoras } from '../../lib/fechas.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './DialogosAgenda.module.css';

const ETIQUETA_ACCION: Readonly<Record<EstadoCita, string>> = {
  CONFIRMADA: 'Volver a confirmada',
  ATENDIDA: 'Marcar atendida',
  NO_ASISTIO: 'No asistió',
  CANCELADA: 'Cancelar cita',
};

export interface PropiedadesDialogoCita {
  cita: CitaPanel;
  profesionales: readonly ProfesionalPanel[];
  zona: string;
  alCerrar: () => void;
}

export function DialogoCita({ cita, profesionales, zona, alCerrar }: PropiedadesDialogoCita) {
  const api = usarApi();
  const consultas = useQueryClient();
  const { usuario } = usarPanel();
  const { notificar } = usarAvisos();

  const [fecha, setFecha] = useState(() => fechaEnZona(new Date(cita.inicio), zona));
  const [hora, setHora] = useState(() => formatearHora(cita.inicio, zona));
  const [profesionalId, setProfesionalId] = useState(cita.profesional.id);
  const [notasInternas, setNotasInternas] = useState(cita.notasInternas);
  const [confirmandoCancelacion, setConfirmandoCancelacion] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profesionalesCompatibles = useMemo(() => {
    const base =
      usuario.rol === 'EMPLEADO'
        ? profesionales.filter((p) => p.id === usuario.profesionalId || p.id === cita.profesional.id)
        : profesionales;
    return base.filter(
      (p) => p.id === cita.profesional.id || (p.activo && p.servicioIds.includes(cita.servicio.id)),
    );
  }, [profesionales, usuario.rol, usuario.profesionalId, cita.profesional.id, cita.servicio.id]);

  const mutacionEditar = useMutation({
    mutationFn: (cambios: Parameters<typeof api.panel.editarCita>[1]) => api.panel.editarCita(cita.id, cambios),
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'citaPanel');
      notificar('Cita actualizada.');
      alCerrar();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la cita.');
    },
  });

  const transiciones = TRANSICIONES[cita.estado];

  function aplicarCambioEstado(nuevoEstado: EstadoCita) {
    setError(null);
    const cambios: Parameters<typeof api.panel.editarCita>[1] = { estado: nuevoEstado };
    if (notasInternas.trim() !== cita.notasInternas) {
      cambios.notasInternas = notasInternas.trim();
    }
    mutacionEditar.mutate(cambios);
  }

  function manejarClickEstado(nuevoEstado: EstadoCita) {
    if (nuevoEstado === 'CANCELADA') {
      setConfirmandoCancelacion(true);
      return;
    }
    setConfirmandoCancelacion(false);
    aplicarCambioEstado(nuevoEstado);
  }

  function guardarCambios(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);

    const cambios: Parameters<typeof api.panel.editarCita>[1] = {};
    const minutos = horaAMinutos(hora);
    if (minutos === null) {
      setError('Escribe una hora válida (HH:MM).');
      return;
    }
    const nuevoInstante = instanteLocal(fecha, minutos, zona);
    if (!nuevoInstante) {
      setError('Esa hora no existe en la fecha elegida.');
      return;
    }

    const iso = nuevoInstante.toISOString();
    if (iso !== new Date(cita.inicio).toISOString()) {
      cambios.inicio = iso;
    }
    if (profesionalId !== cita.profesional.id) {
      cambios.profesionalId = profesionalId;
    }
    if (notasInternas.trim() !== cita.notasInternas) {
      cambios.notasInternas = notasInternas.trim();
    }

    if (Object.keys(cambios).length === 0) {
      alCerrar();
      return;
    }
    mutacionEditar.mutate(cambios);
  }

  return (
    <Dialogo abierto titulo={`Cita #${cita.folio}`} alCerrar={alCerrar}>
      <div className={estilos.cuerpo}>
        <div className={estilos.cabecera}>
          <div>
            <p className={estilos.folio}>
              Origen: {cita.origen === 'WEB' ? 'Reserva en línea' : 'Panel'} ·{' '}
              <span className="cifras">{formatearPrecio(cita.precioCentavos)}</span>
            </p>
            <p className={estilos.servicio}>{cita.servicio.nombre}</p>
          </div>
          <InsigniaEstado estado={cita.estado} />
        </div>

        <dl className={estilos.resumen}>
          <div>
            <dt>Cliente</dt>
            <dd>
              <Link to={`/panel/clientes/${cita.cliente.id}`} onClick={alCerrar}>
                {cita.cliente.nombre}
              </Link>
              {cita.nombreReserva !== cita.cliente.nombre ? ` (reservó como ${cita.nombreReserva})` : ''}
            </dd>
          </div>
          <div>
            <dt>Teléfono</dt>
            <dd className="cifras">{formatearTelefono(cita.cliente.telefono)}</dd>
          </div>
          <div>
            <dt>Fecha</dt>
            <dd>{formatearDia(cita.inicio, zona)}</dd>
          </div>
          <div>
            <dt>Horario</dt>
            <dd className="cifras">{formatearRangoHoras(cita.inicio, cita.fin, zona)}</dd>
          </div>
        </dl>

        {cita.notas ? (
          <div className={estilos.notaCliente}>
            <span className={estilos.tituloBloque}>Nota del cliente</span>
            <p>{cita.notas}</p>
          </div>
        ) : null}

        {error ? <Alerta tipo="error">{error}</Alerta> : null}

        {transiciones.length > 0 ? (
          <div className={estilos.accionesEstado}>
            <span className={estilos.tituloBloque}>Cambiar estado</span>
            <div className={estilos.botonesEstado}>
              {transiciones.map((estadoDestino) => (
                <Boton
                  key={estadoDestino}
                  variante={estadoDestino === 'CANCELADA' ? 'peligro' : estadoDestino === 'ATENDIDA' ? 'hoja' : 'secundario'}
                  compacto
                  disabled={mutacionEditar.isPending}
                  onClick={() => manejarClickEstado(estadoDestino)}
                >
                  {ETIQUETA_ACCION[estadoDestino]}
                </Boton>
              ))}
            </div>

            {confirmandoCancelacion ? (
              <div className={estilos.confirmacionCancelar} role="alert">
                <p>¿Cancelar esta cita? El horario quedará libre y no se puede reactivar.</p>
                <div className={estilos.botonesEstado}>
                  <Boton
                    variante="secundario"
                    compacto
                    disabled={mutacionEditar.isPending}
                    onClick={() => setConfirmandoCancelacion(false)}
                  >
                    No, conservar
                  </Boton>
                  <Boton
                    variante="peligro"
                    compacto
                    cargando={mutacionEditar.isPending}
                    textoCargando="Cancelando…"
                    onClick={() => aplicarCambioEstado('CANCELADA')}
                  >
                    Sí, cancelar cita
                  </Boton>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <Alerta tipo="aviso">Una cita cancelada no se puede reactivar. Crea una cita nueva si el cliente vuelve a agendar.</Alerta>
        )}

        {cita.estado !== 'CANCELADA' ? (
          <form className={estilos.formulario} onSubmit={guardarCambios}>
            <span className={estilos.tituloBloque}>Reprogramar o editar nota interna</span>
            <div className={estilos.filaDoble}>
              <CampoTexto
                id="editar-cita-fecha"
                etiqueta="Fecha"
                type="date"
                required
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
              />
              <CampoTexto
                id="editar-cita-hora"
                etiqueta="Hora"
                type="time"
                required
                value={hora}
                onChange={(e) => setHora(e.target.value)}
              />
            </div>

            <CampoSelector
              id="editar-cita-profesional"
              etiqueta="Profesional"
              value={profesionalId}
              disabled={usuario.rol === 'EMPLEADO' || profesionalesCompatibles.length <= 1}
              onChange={(e) => setProfesionalId(e.target.value)}
            >
              {profesionalesCompatibles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </CampoSelector>

            <CampoArea
              id="editar-cita-notas"
              etiqueta="Notas internas"
              opcional
              ayuda="Solo visibles para el equipo."
              value={notasInternas}
              onChange={(e) => setNotasInternas(e.target.value)}
            />

            <div className={estilos.pie}>
              <Boton variante="secundario" onClick={alCerrar}>
                Cerrar
              </Boton>
              <Boton type="submit" variante="primario" cargando={mutacionEditar.isPending} textoCargando="Guardando…">
                Guardar cambios
              </Boton>
            </div>
          </form>
        ) : cita.notasInternas ? (
          <div className={estilos.notaCliente}>
            <span className={estilos.tituloBloque}>Notas internas</span>
            <p>{cita.notasInternas}</p>
          </div>
        ) : null}
      </div>
    </Dialogo>
  );
}
