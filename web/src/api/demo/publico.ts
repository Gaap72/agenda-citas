// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  MAX_CITAS_ACTIVAS,
  calcularHuecos,
  elegirProfesional,
  esquemaDisponibilidad,
  esquemaDisponibilidadCambio,
  esquemaReprogramar,
  esquemaReservar,
  fechaEnZona,
} from '@agenda/compartido';
import type { ProfesionalPanel, ServicioPanel, ServicioPublico } from '@agenda/compartido';
import { ErrorApi } from '../api.ts';
import type { Api } from '../api.ts';
import { generarCalendarioIcs } from './calendario.ts';
import {
  aCitaPublica,
  agendaDeProfesional,
  contarCitasPorDia,
  esModificable,
  nuevoToken,
  nuevoUuid,
  obtenerCierres,
  obtenerOCrearCliente,
  registrarAuditoria,
  validar,
} from './estado.ts';
import type { CitaGuardada, ContextoDemo, EstadoDemo } from './estado.ts';

function ordenarPorOrdenYNombre<T extends { orden: number; nombre: string }>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'));
}

function duracionCitaMin(cita: Pick<CitaGuardada, 'inicio' | 'fin'>): number {
  return Math.max(1, Math.round((Date.parse(cita.fin) - Date.parse(cita.inicio)) / 60_000));
}

function obtenerServicioActivo(estado: EstadoDemo, servicioId: string): ServicioPanel {
  const servicio = estado.servicios.find((s) => s.id === servicioId && s.activo);
  if (!servicio) {
    throw new ErrorApi('NO_ENCONTRADO', 'Servicio no encontrado');
  }
  return servicio;
}

function obtenerProfesionalesElegibles(
  estado: EstadoDemo,
  servicioId: string,
  profesionalId?: string | null,
): ProfesionalPanel[] {
  const activos = ordenarPorOrdenYNombre(
    estado.profesionales.filter((p) => p.activo && p.servicioIds.includes(servicioId)),
  );
  if (profesionalId === undefined || profesionalId === null) {
    return activos;
  }
  const elegido = activos.find((p) => p.id === profesionalId);
  if (!elegido) {
    throw new ErrorApi('NO_ENCONTRADO', 'Profesional no disponible para este servicio');
  }
  return [elegido];
}

function buscarCitaPorToken(estado: EstadoDemo, token: string): CitaGuardada {
  const limpio = token.trim();
  const cita = limpio ? estado.citas.find((c) => c.token === limpio) : undefined;
  if (!cita) {
    throw new ErrorApi('NO_ENCONTRADO', 'Cita no encontrada');
  }
  return cita;
}

export function crearPublico(ctx: ContextoDemo): Api['publico'] {
  return {
    negocio() {
      return ctx.leer((estado) => ({
        nombre: estado.negocio.nombre,
        direccion: estado.negocio.direccion,
        telefono: estado.negocio.telefono,
        zonaHoraria: estado.negocio.zonaHoraria,
        diasMaximos: estado.negocio.diasMaximos,
        horasCancelacion: estado.negocio.horasCancelacion,
        modoDemo: true,
      }));
    },

    servicios() {
      return ctx.leer((estado): ServicioPublico[] => {
        const serviciosActivos = ordenarPorOrdenYNombre(estado.servicios.filter((s) => s.activo));
        const profesionalesActivos = ordenarPorOrdenYNombre(estado.profesionales.filter((p) => p.activo));

        const resultado: ServicioPublico[] = [];
        for (const servicio of serviciosActivos) {
          const profesionales = profesionalesActivos
            .filter((p) => p.servicioIds.includes(servicio.id))
            .map((p) => ({ id: p.id, nombre: p.nombre, color: p.color }));
          if (profesionales.length === 0) continue;
          resultado.push({
            id: servicio.id,
            nombre: servicio.nombre,
            descripcion: servicio.descripcion,
            duracionMin: servicio.duracionMin,
            precioCentavos: servicio.precioCentavos,
            profesionales,
          });
        }
        return resultado;
      });
    },

    disponibilidad(consulta) {
      return ctx.leer((estado, ahora) => {
        const entrada = validar(esquemaDisponibilidad, consulta);
        const servicio = obtenerServicioActivo(estado, entrada.servicioId);
        const candidatos = obtenerProfesionalesElegibles(estado, servicio.id, entrada.profesionalId);

        const dias = calcularHuecos({
          ahora,
          zona: estado.negocio.zonaHoraria,
          desde: entrada.desde,
          dias: entrada.dias,
          duracionMin: servicio.duracionMin,
          intervaloMin: estado.negocio.intervaloMin,
          antelacionMinimaMin: estado.negocio.antelacionMinimaMin,
          diasMaximos: estado.negocio.diasMaximos,
          profesionales: candidatos.map((p) => agendaDeProfesional(estado, p)),
          cierres: obtenerCierres(estado),
        });

        return {
          dias: dias.map((dia) => ({
            fecha: dia.fecha,
            huecos: dia.huecos.map((h) => ({
              inicio: h.inicio.toISOString(),
              profesionalIds: h.profesionalIds,
            })),
          })),
        };
      });
    },

    disponibilidadCambio(token, consulta) {
      return ctx.leer((estado, ahora) => {
        const entrada = validar(esquemaDisponibilidadCambio, consulta);
        const cita = buscarCitaPorToken(estado, token);
        const candidatos = obtenerProfesionalesElegibles(estado, cita.servicioId, entrada.profesionalId);

        const dias = calcularHuecos({
          ahora,
          zona: estado.negocio.zonaHoraria,
          desde: entrada.desde,
          dias: entrada.dias,
          duracionMin: duracionCitaMin(cita),
          intervaloMin: estado.negocio.intervaloMin,
          antelacionMinimaMin: estado.negocio.antelacionMinimaMin,
          diasMaximos: estado.negocio.diasMaximos,
          profesionales: candidatos.map((p) => agendaDeProfesional(estado, p, cita.id)),
          cierres: obtenerCierres(estado),
        });

        return {
          dias: dias.map((dia) => ({
            fecha: dia.fecha,
            huecos: dia.huecos.map((h) => ({
              inicio: h.inicio.toISOString(),
              profesionalIds: h.profesionalIds,
            })),
          })),
        };
      });
    },

    reservar(datos) {
      return ctx.mutar((estado, ahora) => {
        const entrada = validar(esquemaReservar, datos);
        const servicio = obtenerServicioActivo(estado, entrada.servicioId);
        const candidatos = obtenerProfesionalesElegibles(estado, servicio.id, entrada.profesionalId);

        const inicio = new Date(entrada.inicio);
        const fecha = fechaEnZona(inicio, estado.negocio.zonaHoraria);
        const dia = calcularHuecos({
          ahora,
          zona: estado.negocio.zonaHoraria,
          desde: fecha,
          dias: 1,
          duracionMin: servicio.duracionMin,
          intervaloMin: estado.negocio.intervaloMin,
          antelacionMinimaMin: estado.negocio.antelacionMinimaMin,
          diasMaximos: estado.negocio.diasMaximos,
          profesionales: candidatos.map((p) => agendaDeProfesional(estado, p)),
          cierres: obtenerCierres(estado),
        })[0];

        const hueco = dia?.huecos.find((h) => h.inicio.getTime() === inicio.getTime());
        if (!hueco || hueco.profesionalIds.length === 0) {
          throw new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }

        const clienteExistente = estado.clientes.find((c) => c.telefono === entrada.cliente.telefono);
        if (clienteExistente) {
          const activasFuturas = estado.citas.filter(
            (c) =>
              c.clienteId === clienteExistente.id &&
              c.estado === 'CONFIRMADA' &&
              Date.parse(c.inicio) >= ahora.getTime(),
          ).length;
          if (activasFuturas >= MAX_CITAS_ACTIVAS) {
            throw new ErrorApi(
              'LIMITE_RESERVAS',
              `Ya tienes el máximo de ${MAX_CITAS_ACTIVAS} citas activas con este teléfono`,
            );
          }
        }

        const profesionalId =
          entrada.profesionalId ?? elegirProfesional(hueco.profesionalIds, contarCitasPorDia(estado, fecha));
        if (!profesionalId) {
          throw new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }

        const cliente = obtenerOCrearCliente(estado, entrada.cliente, ahora);
        const token = nuevoToken();
        const cita: CitaGuardada = {
          id: nuevoUuid(),
          folio: estado.siguienteFolio,
          clienteId: cliente.id,
          nombreReserva: entrada.cliente.nombre,
          profesionalId,
          servicioId: servicio.id,
          inicio: inicio.toISOString(),
          fin: new Date(inicio.getTime() + servicio.duracionMin * 60_000).toISOString(),
          precioCentavos: servicio.precioCentavos,
          estado: 'CONFIRMADA',
          origen: 'WEB',
          token,
          notas: entrada.notas,
          notasInternas: '',
          creadaEn: ahora.toISOString(),
          canceladaEn: null,
        };
        estado.siguienteFolio += 1;
        estado.citas.push(cita);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: null,
          accion: 'CITA_CREADA',
          entidadId: cita.id,
          asunto: `cita #${cita.folio}`,
        });

        return { token, cita: aCitaPublica(estado, cita, ahora) };
      });
    },

    cita(token) {
      return ctx.leer((estado, ahora) => {
        const cita = buscarCitaPorToken(estado, token);
        return aCitaPublica(estado, cita, ahora);
      });
    },

    cancelar(token) {
      return ctx.mutar((estado, ahora) => {
        const cita = buscarCitaPorToken(estado, token);
        if (cita.estado !== 'CONFIRMADA') {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Esta cita ya no se puede cancelar');
        }
        if (!esModificable(estado, cita, ahora)) {
          throw new ErrorApi('FUERA_DE_PLAZO', 'Ya pasó el plazo para cancelar esta cita en línea');
        }

        cita.estado = 'CANCELADA';
        cita.canceladaEn = ahora.toISOString();

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: null,
          accion: 'CITA_CANCELADA',
          entidadId: cita.id,
          asunto: `cita #${cita.folio}`,
        });

        return aCitaPublica(estado, cita, ahora);
      });
    },

    reprogramar(token, datos) {
      return ctx.mutar((estado, ahora) => {
        const entrada = validar(esquemaReprogramar, datos);
        const cita = buscarCitaPorToken(estado, token);
        if (cita.estado !== 'CONFIRMADA') {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Esta cita ya no se puede cambiar de hora');
        }
        if (!esModificable(estado, cita, ahora)) {
          throw new ErrorApi('FUERA_DE_PLAZO', 'Ya pasó el plazo para cambiar esta cita en línea');
        }

        const candidatos = obtenerProfesionalesElegibles(estado, cita.servicioId, entrada.profesionalId);
        const duracionMs = Date.parse(cita.fin) - Date.parse(cita.inicio);
        const duracionMin = duracionCitaMin(cita);

        const nuevoInicio = new Date(entrada.inicio);
        const fecha = fechaEnZona(nuevoInicio, estado.negocio.zonaHoraria);
        const dia = calcularHuecos({
          ahora,
          zona: estado.negocio.zonaHoraria,
          desde: fecha,
          dias: 1,
          duracionMin,
          intervaloMin: estado.negocio.intervaloMin,
          antelacionMinimaMin: estado.negocio.antelacionMinimaMin,
          diasMaximos: estado.negocio.diasMaximos,
          // La propia cita no bloquea el hueco al reprogramarla.
          profesionales: candidatos.map((p) => agendaDeProfesional(estado, p, cita.id)),
          cierres: obtenerCierres(estado),
        })[0];

        const hueco = dia?.huecos.find((h) => h.inicio.getTime() === nuevoInicio.getTime());
        if (!hueco || hueco.profesionalIds.length === 0) {
          throw new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }

        const nuevoProfesionalId =
          entrada.profesionalId ?? elegirProfesional(hueco.profesionalIds, contarCitasPorDia(estado, fecha, cita.id));
        if (!nuevoProfesionalId) {
          throw new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }

        cita.inicio = nuevoInicio.toISOString();
        cita.fin = new Date(nuevoInicio.getTime() + duracionMs).toISOString();
        cita.profesionalId = nuevoProfesionalId;

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: null,
          accion: 'CITA_REPROGRAMADA',
          entidadId: cita.id,
          asunto: `cita #${cita.folio}`,
        });

        return aCitaPublica(estado, cita, ahora);
      });
    },

    calendario(token) {
      return ctx.leer((estado, ahora) => {
        const cita = buscarCitaPorToken(estado, token);
        const servicio = estado.servicios.find((s) => s.id === cita.servicioId);
        const profesional = estado.profesionales.find((p) => p.id === cita.profesionalId);

        return generarCalendarioIcs({
          cita,
          servicio: { nombre: servicio?.nombre ?? 'Cita' },
          profesional: {
            id: cita.profesionalId,
            nombre: profesional?.nombre ?? 'Profesional',
            color: profesional?.color ?? '#666666',
          },
          negocio: estado.negocio,
          ahora,
        });
      });
    },
  };
}
