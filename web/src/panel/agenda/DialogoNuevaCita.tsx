// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  camposConError,
  esquemaCrearCita,
  formatearDuracion,
  formatearPrecio,
  formatearTelefono,
  horaAMinutos,
  instanteLocal,
} from '@agenda/compartido';
import type { ClienteResumen, FechaLocal, ProfesionalPanel, ServicioPanel } from '@agenda/compartido';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoArea, CampoSelector, CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta } from '../../componentes/Estados.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { separarErroresCampo } from '../../lib/errores.ts';
import { usarValorConEspera } from '../../lib/espera.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './DialogosAgenda.module.css';

export interface PropiedadesDialogoNuevaCita {
  fechaInicial: FechaLocal;
  horaInicial: string;
  profesionalInicialId?: string;
  /** Cuando viene de un hueco concreto, limita los servicios a los de ese profesional salvo que se cambie. */
  fijarAProfesionalInicial?: boolean;
  servicios: readonly ServicioPanel[];
  profesionales: readonly ProfesionalPanel[];
  zona: string;
  alCerrar: () => void;
}

const CONTROLES_NUEVA_CITA = [
  'servicioId',
  'profesionalId',
  'cliente.nombre',
  'cliente.telefono',
  'cliente.correo',
  'notasInternas',
] as const;

export function DialogoNuevaCita({
  fechaInicial,
  horaInicial,
  profesionalInicialId,
  servicios,
  profesionales,
  zona,
  alCerrar,
}: PropiedadesDialogoNuevaCita) {
  const api = usarApi();
  const consultas = useQueryClient();
  const { usuario } = usarPanel();
  const { notificar } = usarAvisos();

  const esEmpleado = usuario.rol === 'EMPLEADO';

  const profesionalesVisibles = useMemo(() => {
    const activos = profesionales.filter((p) => p.activo);
    return esEmpleado ? activos.filter((p) => p.id === usuario.profesionalId) : activos;
  }, [profesionales, esEmpleado, usuario.profesionalId]);

  const serviciosActivos = useMemo(() => {
    const activos = servicios.filter((s) => s.activo);
    return activos.filter((s) => profesionalesVisibles.some((p) => p.servicioIds.includes(s.id)));
  }, [servicios, profesionalesVisibles]);

  const profesionalInicial = useMemo(
    () =>
      profesionalesVisibles.find((p) => p.id === profesionalInicialId) ??
      profesionalesVisibles.find((p) => p.servicioIds.some((id) => serviciosActivos.some((s) => s.id === id))) ??
      profesionalesVisibles[0],
    [profesionalesVisibles, profesionalInicialId, serviciosActivos],
  );

  const [profesionalId, setProfesionalId] = useState(profesionalInicial?.id ?? '');
  const [servicioId, setServicioId] = useState(() => {
    if (profesionalInicial) {
      const compatible = serviciosActivos.find((s) => profesionalInicial.servicioIds.includes(s.id));
      if (compatible) return compatible.id;
    }
    return serviciosActivos[0]?.id ?? '';
  });

  const profesionalesCompatibles = useMemo(
    () => profesionalesVisibles.filter((p) => p.servicioIds.includes(servicioId)),
    [profesionalesVisibles, servicioId],
  );

  const profesionalActual = useMemo(
    () => profesionalesVisibles.find((p) => p.id === profesionalId),
    [profesionalesVisibles, profesionalId],
  );

  const serviciosCompatibles = useMemo(() => {
    if (esEmpleado && profesionalActual) {
      return serviciosActivos.filter((s) => profesionalActual.servicioIds.includes(s.id));
    }
    return serviciosActivos;
  }, [esEmpleado, profesionalActual, serviciosActivos]);

  const [fecha, setFecha] = useState<FechaLocal>(fechaInicial);
  const [hora, setHora] = useState(horaInicial);

  const [busquedaCliente, setBusquedaCliente] = useState('');
  const busquedaEspera = usarValorConEspera(busquedaCliente, 250);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [notasInternas, setNotasInternas] = useState('');
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const consultaClientes = useQuery({
    queryKey: ['panel', 'clientes-busqueda', busquedaEspera],
    enabled: busquedaEspera.trim().length >= 2,
    queryFn: () => api.panel.clientes({ buscar: busquedaEspera.trim(), pagina: 1 }),
  });

  const mutacionCrear = useMutation({
    mutationFn: api.panel.crearCita,
    onSuccess: () => {
      void invalidarPorCambio(consultas, 'citaPanel');
      notificar('Cita creada.');
      alCerrar();
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        const separados = separarErroresCampo(err.campos, CONTROLES_NUEVA_CITA);
        setErroresCampo(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo crear la cita.');
    },
  });

  function cambiarServicio(nuevoServicioId: string) {
    setServicioId(nuevoServicioId);
    const compatibles = profesionalesVisibles.filter((p) => p.servicioIds.includes(nuevoServicioId));
    if (!compatibles.some((p) => p.id === profesionalId)) {
      setProfesionalId(compatibles[0]?.id ?? '');
    }
  }

  function seleccionarClienteExistente(cliente: ClienteResumen) {
    setNombre(cliente.nombre);
    setTelefono(formatearTelefono(cliente.telefono));
    setCorreo(cliente.correo ?? '');
    setBusquedaCliente('');
  }

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const minutos = horaAMinutos(hora);
    if (minutos === null) {
      setErrorGeneral('Escribe una hora válida (HH:MM).');
      return;
    }
    const inicioInst = instanteLocal(fecha, minutos, zona);
    if (!inicioInst) {
      setErrorGeneral('Esa hora no existe en la fecha elegida.');
      return;
    }

    const entrada = {
      servicioId,
      profesionalId,
      inicio: inicioInst.toISOString(),
      cliente: { nombre, telefono, correo },
      notasInternas,
    };

    const validacion = esquemaCrearCita.safeParse(entrada);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_NUEVA_CITA);
      setErroresCampo(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }

    setErroresCampo({});
    setErrorGeneral(null);
    mutacionCrear.mutate(entrada);
  }

  const sinOpciones = serviciosCompatibles.length === 0 || profesionalesCompatibles.length === 0;

  return (
    <Dialogo abierto titulo="Nueva cita" alCerrar={alCerrar}>
      <form className={estilos.cuerpo} onSubmit={manejarEnvio} noValidate>
        {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

        {sinOpciones ? (
          <Alerta tipo="aviso">
            No hay servicios activos asignados a un profesional disponible. Asigna servicios en la sección de Equipo.
          </Alerta>
        ) : null}

        <CampoSelector
          id="nueva-cita-servicio"
          etiqueta="Servicio"
          value={servicioId}
          disabled={serviciosCompatibles.length === 0}
          onChange={(e) => cambiarServicio(e.target.value)}
          error={erroresCampo.servicioId}
        >
          {serviciosCompatibles.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre} ({formatearDuracion(s.duracionMin)} · {formatearPrecio(s.precioCentavos)})
            </option>
          ))}
        </CampoSelector>

        <CampoSelector
          id="nueva-cita-profesional"
          etiqueta="Profesional"
          value={profesionalId}
          disabled={esEmpleado || profesionalesCompatibles.length <= 1}
          onChange={(e) => setProfesionalId(e.target.value)}
          error={erroresCampo.profesionalId}
        >
          {profesionalesCompatibles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </CampoSelector>

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="nueva-cita-fecha"
            etiqueta="Fecha"
            type="date"
            required
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
          <CampoTexto
            id="nueva-cita-hora"
            etiqueta="Hora"
            type="time"
            required
            value={hora}
            onChange={(e) => setHora(e.target.value)}
          />
        </div>

        <CampoTexto
          id="nueva-cita-buscar-cliente"
          etiqueta="Buscar cliente existente"
          opcional
          placeholder="Escribe nombre o teléfono para rellenar"
          value={busquedaCliente}
          onChange={(e) => setBusquedaCliente(e.target.value)}
        />

        {consultaClientes.data && consultaClientes.data.clientes.length > 0 ? (
          <section className={estilos.accionesEstado} aria-label="Coincidencias de clientes">
            <span className={estilos.tituloBloque}>Selecciona para usar sus datos</span>
            <div className={estilos.botonesEstado}>
              {consultaClientes.data.clientes.slice(0, 5).map((c) => (
                <Boton
                  key={c.id}
                  variante="secundario"
                  compacto
                  onClick={() => seleccionarClienteExistente(c)}
                >
                  {c.nombre} · {formatearTelefono(c.telefono)}
                </Boton>
              ))}
            </div>
          </section>
        ) : null}

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="nueva-cita-nombre"
            etiqueta="Nombre del cliente"
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={erroresCampo['cliente.nombre']}
          />
          <CampoTexto
            id="nueva-cita-telefono"
            etiqueta="Teléfono"
            type="tel"
            required
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            error={erroresCampo['cliente.telefono']}
          />
        </div>

        <CampoTexto
          id="nueva-cita-correo"
          etiqueta="Correo"
          type="email"
          opcional
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          error={erroresCampo['cliente.correo']}
        />

        <CampoArea
          id="nueva-cita-notas"
          etiqueta="Notas internas"
          opcional
          ayuda="Solo visibles para el equipo."
          value={notasInternas}
          onChange={(e) => setNotasInternas(e.target.value)}
          error={erroresCampo.notasInternas}
        />

        <div className={estilos.pie}>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            variante="primario"
            disabled={sinOpciones}
            cargando={mutacionCrear.isPending}
            textoCargando="Creando…"
          >
            Crear cita
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}
