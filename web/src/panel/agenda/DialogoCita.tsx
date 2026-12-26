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
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoArea, CampoSelector, CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta, InsigniaEstado } from '../../componentes/Estados.tsx';
import { formatearRangoHoras } from '../../lib/fechas.ts';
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
  const { notificar } = usarAvisos();

  const [fecha, setFecha] = useState(() => fechaEnZona(new Date(cita.inicio), zona));
  const [hora, setHora] = useState(() => formatearHora(cita.inicio, zona));
  const [profesionalId, setProfesionalId] = useState(cita.profesional.id);
  const [notas, setNotas] = useState(cita.notas);
  const [error, setError] = useState<string | null>(null);

  const mutacionEditar = useMutation({
    mutationFn: (cambios: Parameters<typeof api.panel.editarCita>[1]) => api.panel.editarCita(cita.id, cambios),
    onSuccess: () => {
      void consultas.invalidateQueries({ queryKey: ['panel', 'agenda'] });
      void consultas.invalidateQueries({ queryKey: ['panel', 'resumen'] });
      notificar('Cita actualizada.');
      alCerrar();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la cita.');
    },
  });

  const transiciones = TRANSICIONES[cita.estado];

  function cambiarEstado(nuevoEstado: EstadoCita) {
    setError(null);
    mutacionEditar.mutate({ estado: nuevoEstado });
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
    if (notas.trim() !== cita.notas) {
      cambios.notas = notas.trim();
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
                  onClick={() => cambiarEstado(estadoDestino)}
                >
                  {ETIQUETA_ACCION[estadoDestino]}
                </Boton>
              ))}
            </div>
          </div>
        ) : (
          <Alerta tipo="aviso">Una cita cancelada no se puede reactivar. Crea una cita nueva si el cliente vuelve a agendar.</Alerta>
        )}

        {cita.estado !== 'CANCELADA' ? (
          <form className={estilos.formulario} onSubmit={guardarCambios}>
            <span className={estilos.tituloBloque}>Reprogramar o editar nota</span>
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
              onChange={(e) => setProfesionalId(e.target.value)}
            >
              {profesionales
                .filter((p) => p.activo || p.id === cita.profesional.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
            </CampoSelector>

            <CampoArea
              id="editar-cita-notas"
              etiqueta="Notas"
              opcional
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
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
        ) : null}
      </div>
    </Dialogo>
  );
}
