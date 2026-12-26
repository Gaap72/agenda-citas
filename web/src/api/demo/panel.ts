// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  TRANSICIONES,
  esquemaBloqueo,
  esquemaBuscarClientes,
  esquemaCrearCita,
  esquemaEditarCita,
  esquemaEditarCliente,
  esquemaRangoCitas,
  limitesDelDia,
  seSolapan,
  terminoBusqueda,
  textoBusquedaCliente,
} from '@agenda/compartido';
import type { Accion, Bloqueo, ClienteDetalle, ClienteResumen, EstadoCita } from '@agenda/compartido';
import { ErrorApi } from '../api.ts';
import type { Api } from '../api.ts';
import {
  aCitaPanel,
  nuevoToken,
  nuevoUuid,
  obtenerOCrearCliente,
  registrarAuditoria,
  requerirSesion,
  validar,
  validarUuid,
} from './estado.ts';
import type { CitaGuardada, ContextoDemo, EstadoDemo, UsuarioGuardado } from './estado.ts';
import { calcularResumen } from './resumen.ts';

const CLIENTES_POR_PAGINA = 20;

function compararAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function accionPorEstado(estado: EstadoCita): Accion {
  if (estado === 'CANCELADA') return 'CITA_CANCELADA';
  if (estado === 'ATENDIDA') return 'CITA_ATENDIDA';
  if (estado === 'NO_ASISTIO') return 'CITA_NO_ASISTIO';
  return 'CITA_REABIERTA';
}

function asuntoBloqueo(motivo: string, nombreProfesional: string | null): string {
  if (motivo) return motivo;
  return nombreProfesional ? `bloqueo de ${nombreProfesional}` : 'cierre del negocio';
}

function verificarHuecoLibreEnPanel(
  estado: EstadoDemo,
  profesionalId: string,
  inicio: Date,
  fin: Date,
  excluirCitaId?: string,
): void {
  const intervalo = { inicio, fin };

  const chocaBloqueo = estado.bloqueos.some(
    (b) =>
      (b.profesionalId === null || b.profesionalId === profesionalId) &&
      seSolapan({ inicio: new Date(b.inicio), fin: new Date(b.fin) }, intervalo),
  );
  if (chocaBloqueo) {
    throw new ErrorApi('HUECO_OCUPADO', 'Ese horario coincide con un bloqueo');
  }

  const chocaCita = estado.citas.some(
    (c) =>
      c.id !== excluirCitaId &&
      c.profesionalId === profesionalId &&
      c.estado !== 'CANCELADA' &&
      seSolapan({ inicio: new Date(c.inicio), fin: new Date(c.fin) }, intervalo),
  );
  if (chocaCita) {
    throw new ErrorApi('HUECO_OCUPADO', 'El profesional ya tiene otra cita en ese horario');
  }
}

function citasVisiblesDeCliente(estado: EstadoDemo, clienteId: string, usuario: UsuarioGuardado): CitaGuardada[] {
  return estado.citas
    .filter((c) => {
      if (c.clienteId !== clienteId) return false;
      if (usuario.rol === 'EMPLEADO') return usuario.profesionalId !== null && c.profesionalId === usuario.profesionalId;
      return true;
    })
    .sort((a, b) => Date.parse(b.inicio) - Date.parse(a.inicio));
}

function construirClienteDetalle(estado: EstadoDemo, clienteId: string, usuario: UsuarioGuardado): ClienteDetalle {
  const cliente = estado.clientes.find((c) => c.id === clienteId);
  if (!cliente) {
    throw new ErrorApi('NO_ENCONTRADO', 'Cliente no encontrado');
  }
  const citas = citasVisiblesDeCliente(estado, cliente.id, usuario);
  if (usuario.rol === 'EMPLEADO' && citas.length === 0) {
    throw new ErrorApi('NO_ENCONTRADO', 'Cliente no encontrado');
  }

  return {
    id: cliente.id,
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    correo: cliente.correo,
    notas: cliente.notas,
    creadoEn: cliente.creadoEn,
    citas: citas.map((c) => aCitaPanel(estado, c)),
  };
}

export function crearPanel(ctx: ContextoDemo): Api['panel'] {
  return {
    agenda(rango) {
      return ctx.leer((estado, ahora, tokenSesion) => {
        const usuario = requerirSesion(estado, ahora, tokenSesion);
        const entrada = validar(esquemaRangoCitas, rango);

        if (usuario.rol === 'EMPLEADO') {
          if (!usuario.profesionalId) {
            return { citas: [], bloqueos: [] };
          }
          if (entrada.profesionalId && entrada.profesionalId !== usuario.profesionalId) {
            return { citas: [], bloqueos: [] };
          }
        }

        const inicioRango = limitesDelDia(entrada.desde, estado.negocio.zonaHoraria).inicio;
        const finRango = limitesDelDia(entrada.hasta, estado.negocio.zonaHoraria).fin;
        const intervaloRango = { inicio: inicioRango, fin: finRango };
        const profesionalFiltro = usuario.rol === 'EMPLEADO' ? usuario.profesionalId : entrada.profesionalId;

        const citas = estado.citas
          .filter((c) => {
            if (profesionalFiltro && c.profesionalId !== profesionalFiltro) return false;
            if (entrada.estado && c.estado !== entrada.estado) return false;
            return seSolapan({ inicio: new Date(c.inicio), fin: new Date(c.fin) }, intervaloRango);
          })
          .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio) || a.folio - b.folio)
          .map((c) => aCitaPanel(estado, c));

        const bloqueos = estado.bloqueos
          .filter((b) => {
            if (profesionalFiltro && b.profesionalId !== null && b.profesionalId !== profesionalFiltro) return false;
            return seSolapan({ inicio: new Date(b.inicio), fin: new Date(b.fin) }, intervaloRango);
          })
          .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));

        return { citas, bloqueos };
      });
    },

    crearCita(datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const usuario = requerirSesion(estado, ahora, sesion.token());
        const entrada = validar(esquemaCrearCita, datos);

        if (usuario.rol === 'EMPLEADO') {
          if (!usuario.profesionalId || entrada.profesionalId !== usuario.profesionalId) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
        }

        const servicio = estado.servicios.find((s) => s.id === entrada.servicioId);
        if (!servicio) {
          throw new ErrorApi('NO_ENCONTRADO', 'Servicio no encontrado');
        }
        if (!servicio.activo) {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No se pueden agendar citas con un servicio inactivo');
        }

        const profesional = estado.profesionales.find((p) => p.id === entrada.profesionalId);
        if (!profesional) {
          throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
        }
        if (!profesional.activo) {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No se pueden agendar citas con un profesional inactivo');
        }
        if (!profesional.servicioIds.includes(servicio.id)) {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Ese profesional no ofrece el servicio seleccionado');
        }

        const inicio = new Date(entrada.inicio);
        const fin = new Date(inicio.getTime() + servicio.duracionMin * 60_000);
        verificarHuecoLibreEnPanel(estado, profesional.id, inicio, fin);

        const cliente = obtenerOCrearCliente(estado, entrada.cliente, ahora);
        const cita: CitaGuardada = {
          id: nuevoUuid(),
          folio: estado.siguienteFolio,
          clienteId: cliente.id,
          nombreReserva: entrada.cliente.nombre,
          profesionalId: profesional.id,
          servicioId: servicio.id,
          inicio: inicio.toISOString(),
          fin: fin.toISOString(),
          precioCentavos: servicio.precioCentavos,
          estado: 'CONFIRMADA',
          origen: 'PANEL',
          token: nuevoToken(),
          notas: '',
          notasInternas: entrada.notasInternas,
          creadaEn: ahora.toISOString(),
          canceladaEn: null,
        };
        estado.siguienteFolio += 1;
        estado.citas.push(cita);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario,
          accion: 'CITA_CREADA',
          entidadId: cita.id,
          asunto: `cita #${cita.folio}`,
        });

        return aCitaPanel(estado, cita);
      });
    },

    editarCita(id, cambios) {
      return ctx.mutar((estado, ahora, sesion) => {
        const usuario = requerirSesion(estado, ahora, sesion.token());
        const idValido = validarUuid(id);
        const entrada = validar(esquemaEditarCita, cambios);

        const cita = estado.citas.find((c) => c.id === idValido);
        if (!cita) {
          throw new ErrorApi('NO_ENCONTRADO', 'Cita no encontrada');
        }

        if (usuario.rol === 'EMPLEADO') {
          if (!usuario.profesionalId || cita.profesionalId !== usuario.profesionalId) {
            throw new ErrorApi('NO_ENCONTRADO', 'Cita no encontrada');
          }
          if (entrada.profesionalId !== undefined && entrada.profesionalId !== usuario.profesionalId) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
        }

        const estadoAnterior = cita.estado;
        const notasInternasAnterior = cita.notasInternas;
        const estadoFinal = entrada.estado ?? cita.estado;
        const nuevoInicio = entrada.inicio !== undefined ? new Date(entrada.inicio) : new Date(cita.inicio);
        const duracionMs = Date.parse(cita.fin) - Date.parse(cita.inicio);
        const nuevoFin = new Date(nuevoInicio.getTime() + duracionMs);
        const nuevoProfesionalId = entrada.profesionalId ?? cita.profesionalId;
        const cambiaHora = entrada.inicio !== undefined && nuevoInicio.getTime() !== Date.parse(cita.inicio);
        const cambiaProfesional = entrada.profesionalId !== undefined && nuevoProfesionalId !== cita.profesionalId;
        const mueveHorario = entrada.inicio !== undefined || entrada.profesionalId !== undefined;

        if (entrada.estado !== undefined && entrada.estado !== cita.estado) {
          if (!TRANSICIONES[cita.estado].includes(entrada.estado)) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No se puede cambiar la cita a ese estado');
          }
        }

        if (cita.estado === 'CANCELADA' && mueveHorario) {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Una cita cancelada no se puede mover');
        }

        if ((estadoFinal === 'ATENDIDA' || estadoFinal === 'NO_ASISTIO') && nuevoInicio.getTime() > ahora.getTime()) {
          throw new ErrorApi(
            'CAMBIO_NO_PERMITIDO',
            'No se puede marcar como atendida o no asistió una cita que aún no empieza',
          );
        }

        if (cambiaProfesional) {
          const profesional = estado.profesionales.find((p) => p.id === nuevoProfesionalId);
          if (!profesional) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
          if (!profesional.activo) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No se puede asignar una cita a un profesional inactivo');
          }
          if (!profesional.servicioIds.includes(cita.servicioId)) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Ese profesional no ofrece el servicio de la cita');
          }
        }

        if (mueveHorario && estadoFinal !== 'CANCELADA') {
          verificarHuecoLibreEnPanel(estado, nuevoProfesionalId, nuevoInicio, nuevoFin, cita.id);
        }

        if (entrada.inicio !== undefined) {
          cita.inicio = nuevoInicio.toISOString();
          cita.fin = nuevoFin.toISOString();
        }
        if (entrada.profesionalId !== undefined) {
          cita.profesionalId = nuevoProfesionalId;
        }
        if (entrada.notasInternas !== undefined) {
          cita.notasInternas = entrada.notasInternas;
        }
        if (entrada.estado !== undefined) {
          cita.estado = entrada.estado;
          if (entrada.estado === 'CANCELADA') {
            cita.canceladaEn = ahora.toISOString();
          }
        }

        const acciones: Accion[] = [];
        if (entrada.estado !== undefined && entrada.estado !== estadoAnterior) {
          acciones.push(accionPorEstado(entrada.estado));
        }
        if (cambiaHora || cambiaProfesional) {
          acciones.push('CITA_REPROGRAMADA');
        }
        if (entrada.notasInternas !== undefined && entrada.notasInternas !== notasInternasAnterior) {
          acciones.push('CITA_ANOTADA');
        }

        const asunto = `cita #${cita.folio}`;
        for (const accion of acciones) {
          registrarAuditoria(estado, {
            fecha: ahora,
            usuario,
            accion,
            entidadId: cita.id,
            asunto,
          });
        }

        return aCitaPanel(estado, cita);
      });
    },

    clientes(consulta) {
      return ctx.leer((estado, ahora, tokenSesion) => {
        const usuario = requerirSesion(estado, ahora, tokenSesion);
        const entrada = validar(esquemaBuscarClientes, consulta);

        if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
          return { clientes: [], total: 0, pagina: entrada.pagina, porPagina: CLIENTES_POR_PAGINA };
        }

        const termino = terminoBusqueda(entrada.buscar);

        const filas: { busqueda: string; resumen: ClienteResumen }[] = [];
        for (const cliente of estado.clientes) {
          const citas = citasVisiblesDeCliente(estado, cliente.id, usuario);
          if (usuario.rol === 'EMPLEADO' && citas.length === 0) continue;

          const busqueda = textoBusquedaCliente(cliente);
          if (termino && !busqueda.includes(termino)) continue;

          filas.push({
            busqueda,
            resumen: {
              id: cliente.id,
              nombre: cliente.nombre,
              telefono: cliente.telefono,
              correo: cliente.correo,
              totalCitas: citas.length,
              ultimaCita: citas[0]?.inicio ?? null,
            },
          });
        }

        filas.sort((a, b) => compararAscii(a.busqueda, b.busqueda) || compararAscii(a.resumen.id, b.resumen.id));

        const inicioPagina = (entrada.pagina - 1) * CLIENTES_POR_PAGINA;
        return {
          clientes: filas.slice(inicioPagina, inicioPagina + CLIENTES_POR_PAGINA).map((f) => f.resumen),
          total: filas.length,
          pagina: entrada.pagina,
          porPagina: CLIENTES_POR_PAGINA,
        };
      });
    },

    cliente(id) {
      return ctx.leer((estado, ahora, tokenSesion) => {
        const usuario = requerirSesion(estado, ahora, tokenSesion);
        const idValido = validarUuid(id);
        return construirClienteDetalle(estado, idValido, usuario);
      });
    },

    editarCliente(id, datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const usuario = requerirSesion(estado, ahora, sesion.token());
        const idValido = validarUuid(id);
        const entrada = validar(esquemaEditarCliente, datos);

        const cliente = estado.clientes.find((c) => c.id === idValido);
        if (!cliente) {
          throw new ErrorApi('NO_ENCONTRADO', 'Cliente no encontrado');
        }
        if (usuario.rol === 'EMPLEADO' && citasVisiblesDeCliente(estado, cliente.id, usuario).length === 0) {
          throw new ErrorApi('NO_ENCONTRADO', 'Cliente no encontrado');
        }

        cliente.nombre = entrada.nombre;
        cliente.correo = entrada.correo ?? null;
        cliente.notas = entrada.notas;

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario,
          accion: 'CLIENTE_EDITADO',
          entidadId: cliente.id,
          asunto: cliente.nombre,
        });

        return construirClienteDetalle(estado, cliente.id, usuario);
      });
    },

    crearBloqueo(datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const usuario = requerirSesion(estado, ahora, sesion.token());
        const entrada = validar(esquemaBloqueo, datos);

        if (usuario.rol === 'EMPLEADO') {
          if (entrada.profesionalId === null) {
            throw new ErrorApi('SIN_PERMISO', 'Solo un administrador puede crear bloqueos de todo el negocio');
          }
          if (!usuario.profesionalId || entrada.profesionalId !== usuario.profesionalId) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
        }

        let nombreProfesional: string | null = null;
        if (entrada.profesionalId !== null) {
          const profesional = estado.profesionales.find((p) => p.id === entrada.profesionalId);
          if (!profesional) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
          nombreProfesional = profesional.nombre;
        }

        const intervalo = { inicio: new Date(entrada.inicio), fin: new Date(entrada.fin) };
        const citasEncimadas = estado.citas.filter(
          (c) =>
            c.estado === 'CONFIRMADA' &&
            (entrada.profesionalId === null || c.profesionalId === entrada.profesionalId) &&
            seSolapan({ inicio: new Date(c.inicio), fin: new Date(c.fin) }, intervalo),
        ).length;
        if (citasEncimadas > 0) {
          const mensaje =
            citasEncimadas === 1
              ? 'Hay 1 cita confirmada en ese horario'
              : `Hay ${citasEncimadas} citas confirmadas en ese horario`;
          throw new ErrorApi('HUECO_OCUPADO', mensaje);
        }

        const bloqueo: Bloqueo = {
          id: nuevoUuid(),
          profesionalId: entrada.profesionalId,
          inicio: intervalo.inicio.toISOString(),
          fin: intervalo.fin.toISOString(),
          motivo: entrada.motivo,
        };
        estado.bloqueos.push(bloqueo);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario,
          accion: 'BLOQUEO_CREADO',
          entidadId: bloqueo.id,
          asunto: asuntoBloqueo(bloqueo.motivo, nombreProfesional),
        });

        return bloqueo;
      });
    },

    borrarBloqueo(id) {
      return ctx.mutar((estado, ahora, sesion) => {
        const usuario = requerirSesion(estado, ahora, sesion.token());
        const idValido = validarUuid(id);

        if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
          throw new ErrorApi('NO_ENCONTRADO', 'Bloqueo no encontrado');
        }

        const indice = estado.bloqueos.findIndex((b) => b.id === idValido);
        if (indice === -1) {
          throw new ErrorApi('NO_ENCONTRADO', 'Bloqueo no encontrado');
        }
        const bloqueo = estado.bloqueos[indice]!;

        if (usuario.rol === 'EMPLEADO' && bloqueo.profesionalId !== usuario.profesionalId) {
          throw new ErrorApi('NO_ENCONTRADO', 'Bloqueo no encontrado');
        }

        const nombreProfesional = bloqueo.profesionalId
          ? (estado.profesionales.find((p) => p.id === bloqueo.profesionalId)?.nombre ?? null)
          : null;

        estado.bloqueos.splice(indice, 1);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario,
          accion: 'BLOQUEO_BORRADO',
          entidadId: bloqueo.id,
          asunto: asuntoBloqueo(bloqueo.motivo, nombreProfesional),
        });
      });
    },

    resumen(rango) {
      return ctx.leer((estado, ahora, tokenSesion) => {
        const usuario = requerirSesion(estado, ahora, tokenSesion);
        const entrada = validar(esquemaRangoCitas, { desde: rango.desde, hasta: rango.hasta });

        return calcularResumen({
          desde: entrada.desde,
          hasta: entrada.hasta,
          zona: estado.negocio.zonaHoraria,
          citas: estado.citas,
          profesionales: estado.profesionales,
          bloqueos: estado.bloqueos,
          servicios: estado.servicios,
          profesionalId: usuario.rol === 'EMPLEADO' ? usuario.profesionalId : undefined,
        });
      });
    },

    servicios() {
      return ctx.leer((estado, ahora, tokenSesion) => {
        requerirSesion(estado, ahora, tokenSesion);
        return [...estado.servicios].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'));
      });
    },

    profesionales() {
      return ctx.leer((estado, ahora, tokenSesion) => {
        const usuario = requerirSesion(estado, ahora, tokenSesion);
        const lista =
          usuario.rol === 'EMPLEADO'
            ? estado.profesionales.filter((p) => p.id === usuario.profesionalId)
            : estado.profesionales;
        return [...lista].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'));
      });
    },

    negocio() {
      return ctx.leer((estado, ahora, tokenSesion) => {
        requerirSesion(estado, ahora, tokenSesion);
        return estado.negocio;
      });
    },
  };
}
