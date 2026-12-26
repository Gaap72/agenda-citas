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
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoArea, CampoSelector, CampoTexto } from '../../componentes/Campo.tsx';
import { Dialogo } from '../../componentes/Dialogo.tsx';
import { Alerta } from '../../componentes/Estados.tsx';
import { usarValorConEspera } from '../../lib/espera.ts';
import estilos from './DialogosAgenda.module.css';

export interface PropiedadesDialogoNuevaCita {
  fechaInicial: FechaLocal;
  horaInicial: string;
  profesionalInicialId?: string;
  servicios: readonly ServicioPanel[];
  profesionales: readonly ProfesionalPanel[];
  zona: string;
  alCerrar: () => void;
}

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
  const { notificar } = usarAvisos();

  const serviciosActivos = servicios.filter((s) => s.activo);
  const profesionalesActivos = profesionales.filter((p) => p.activo);

  const [servicioId, setServicioId] = useState(serviciosActivos[0]?.id ?? '');
  const [profesionalId, setProfesionalId] = useState(
    profesionalInicialId ?? profesionalesActivos[0]?.id ?? '',
  );
  const [fecha, setFecha] = useState<FechaLocal>(fechaInicial);
  const [hora, setHora] = useState(horaInicial);

  const [busquedaCliente, setBusquedaCliente] = useState('');
  const busquedaEspera = usarValorConEspera(busquedaCliente, 250);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [notas, setNotas] = useState('');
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
      void consultas.invalidateQueries({ queryKey: ['panel', 'agenda'] });
      void consultas.invalidateQueries({ queryKey: ['panel', 'clientes'] });
      void consultas.invalidateQueries({ queryKey: ['panel', 'resumen'] });
      notificar('Cita creada.');
      alCerrar();
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        setErroresCampo(err.campos);
        setErrorGeneral(null);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo crear la cita.');
    },
  });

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
      notas,
    };

    const validacion = esquemaCrearCita.safeParse(entrada);
    if (!validacion.success) {
      setErroresCampo(camposConError(validacion.error));
      setErrorGeneral(null);
      return;
    }

    setErroresCampo({});
    setErrorGeneral(null);
    mutacionCrear.mutate(entrada);
  }

  return (
    <Dialogo abierto titulo="Nueva cita" alCerrar={alCerrar}>
      <form className={estilos.cuerpo} onSubmit={manejarEnvio} noValidate>
        {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

        <CampoSelector
          id="nueva-cita-servicio"
          etiqueta="Servicio"
          value={servicioId}
          onChange={(e) => setServicioId(e.target.value)}
          error={erroresCampo.servicioId}
        >
          {serviciosActivos.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre} ({formatearDuracion(s.duracionMin)} · {formatearPrecio(s.precioCentavos)})
            </option>
          ))}
        </CampoSelector>

        <CampoSelector
          id="nueva-cita-profesional"
          etiqueta="Profesional"
          value={profesionalId}
          onChange={(e) => setProfesionalId(e.target.value)}
          error={erroresCampo.profesionalId}
        >
          {profesionalesActivos.map((p) => (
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
          etiqueta="Notas"
          opcional
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          error={erroresCampo.notas}
        />

        <div className={estilos.pie}>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" variante="primario" cargando={mutacionCrear.isPending} textoCargando="Creando…">
            Crear cita
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}
