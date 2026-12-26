// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { camposConError, esquemaNegocio, formatearTelefono } from '@agenda/compartido';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorApi } from '../../api/api.ts';
import { usarApi } from '../../api/contexto.tsx';
import { usarAvisos } from '../../componentes/Avisos.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoSelector, CampoTexto } from '../../componentes/Campo.tsx';
import { Alerta } from '../../componentes/Estados.tsx';
import { invalidarPorCambio } from '../../lib/cache.ts';
import { separarErroresCampo } from '../../lib/errores.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Admin.module.css';

const ZONAS_COMUNES = [
  'America/Merida',
  'America/Mexico_City',
  'America/Cancun',
  'America/Monterrey',
  'America/Tijuana',
  'America/Chihuahua',
  'America/Bogota',
  'America/Lima',
  'America/Argentina/Buenos_Aires',
  'Europe/Madrid',
] as const;

const CONTROLES_NEGOCIO = [
  'nombre',
  'direccion',
  'telefono',
  'zonaHoraria',
  'intervaloMin',
  'antelacionMinimaMin',
  'diasMaximos',
  'horasCancelacion',
] as const;

export function PaginaNegocio() {
  const api = usarApi();
  const consultas = useQueryClient();
  const { negocio } = usarPanel();
  const { notificar } = usarAvisos();

  usarTituloPagina(`Negocio · ${negocio.nombre}`);

  const [nombre, setNombre] = useState(negocio.nombre);
  const [direccion, setDireccion] = useState(negocio.direccion);
  const [telefono, setTelefono] = useState(formatearTelefono(negocio.telefono));
  const [zonaHoraria, setZonaHoraria] = useState(negocio.zonaHoraria);
  const [intervaloMin, setIntervaloMin] = useState(String(negocio.intervaloMin));
  const [antelacionMinimaMin, setAntelacionMinimaMin] = useState(String(negocio.antelacionMinimaMin));
  const [diasMaximos, setDiasMaximos] = useState(String(negocio.diasMaximos));
  const [horasCancelacion, setHorasCancelacion] = useState(String(negocio.horasCancelacion));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const mutacion = useMutation({
    mutationFn: api.admin.guardarNegocio,
    onSuccess: (actualizado) => {
      consultas.setQueryData(['panel', 'negocio'], actualizado);
      void invalidarPorCambio(consultas, 'negocio');
      notificar('Configuración del negocio guardada.');
    },
    onError: (err) => {
      if (err instanceof ErrorApi && err.codigo === 'DATOS_NO_VALIDOS' && Object.keys(err.campos).length > 0) {
        const separados = separarErroresCampo(err.campos, CONTROLES_NEGOCIO);
        setErrores(separados.campos);
        setErrorGeneral(separados.general);
        return;
      }
      setErrorGeneral(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    },
  });

  function manejarEnvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const entrada = {
      nombre,
      direccion,
      telefono,
      zonaHoraria,
      intervaloMin: Number(intervaloMin),
      antelacionMinimaMin: Number(antelacionMinimaMin),
      diasMaximos: Number(diasMaximos),
      horasCancelacion: Number(horasCancelacion),
    };
    const validacion = esquemaNegocio.safeParse(entrada);
    if (!validacion.success) {
      const separados = separarErroresCampo(camposConError(validacion.error), CONTROLES_NEGOCIO);
      setErrores(separados.campos);
      setErrorGeneral(separados.general);
      return;
    }
    setErrores({});
    setErrorGeneral(null);
    mutacion.mutate(entrada);
  }

  const opcionesZona = ZONAS_COMUNES.includes(zonaHoraria as (typeof ZONAS_COMUNES)[number])
    ? [...ZONAS_COMUNES]
    : [zonaHoraria, ...ZONAS_COMUNES];

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <div>
          <h1 className={estilos.titulo}>Negocio</h1>
          <p className={estilos.subtitulo}>Datos visibles para clientes y reglas de reserva en línea.</p>
        </div>
      </div>

      <form className={estilos.formularioPagina} onSubmit={manejarEnvio} noValidate>
        {errorGeneral ? <Alerta tipo="error">{errorGeneral}</Alerta> : null}

        <CampoTexto
          id="negocio-nombre"
          etiqueta="Nombre del negocio"
          required
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          error={errores.nombre}
        />

        <CampoTexto
          id="negocio-direccion"
          etiqueta="Dirección"
          value={direccion}
          onChange={(e) => setDireccion(e.target.value)}
          error={errores.direccion}
        />

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="negocio-telefono"
            etiqueta="Teléfono de contacto"
            type="tel"
            required
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            error={errores.telefono}
          />
          <CampoSelector
            id="negocio-zona"
            etiqueta="Zona horaria"
            value={zonaHoraria}
            onChange={(e) => setZonaHoraria(e.target.value)}
            error={errores.zonaHoraria}
          >
            {opcionesZona.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </CampoSelector>
        </div>

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="negocio-intervalo"
            etiqueta="Intervalo de horarios (min)"
            type="number"
            min={5}
            max={120}
            ayuda="Cada cuántos minutos se ofrecen inicios (ej. 15 o 30)."
            value={intervaloMin}
            onChange={(e) => setIntervaloMin(e.target.value)}
            error={errores.intervaloMin}
          />
          <CampoTexto
            id="negocio-antelacion"
            etiqueta="Antelación mínima (min)"
            type="number"
            min={0}
            max={10080}
            ayuda="Tiempo mínimo antes de poder agendar en línea."
            value={antelacionMinimaMin}
            onChange={(e) => setAntelacionMinimaMin(e.target.value)}
            error={errores.antelacionMinimaMin}
          />
        </div>

        <div className={estilos.filaDoble}>
          <CampoTexto
            id="negocio-dias-max"
            etiqueta="Días máximos a futuro"
            type="number"
            min={1}
            max={365}
            value={diasMaximos}
            onChange={(e) => setDiasMaximos(e.target.value)}
            error={errores.diasMaximos}
          />
          <CampoTexto
            id="negocio-horas-cancel"
            etiqueta="Horas límite para cancelar o cambiar"
            type="number"
            min={0}
            max={168}
            value={horasCancelacion}
            onChange={(e) => setHorasCancelacion(e.target.value)}
            error={errores.horasCancelacion}
          />
        </div>

        <div>
          <Boton type="submit" variante="primario" cargando={mutacion.isPending} textoCargando="Guardando…">
            Guardar configuración
          </Boton>
        </div>
      </form>
    </div>
  );
}
