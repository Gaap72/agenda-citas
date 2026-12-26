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
} from '@agenda/compartido';
import type { Bloqueo, ClienteDetalle, ClienteResumen } from '@agenda/compartido';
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
} from './estado.ts';
import type { CitaGuardada, ContextoDemo, EstadoDemo, UsuarioGuardado } from './estado.ts';
import { calcularResumen } from './resumen.ts';

const CLIENTES_POR_PAGINA = 20;

function normalizarBusqueda(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function verificarHuecoLibreEnPanel(
  estado: EstadoDemo,
  profesionalId: string,
  inicio: Date,
  fin: Date,
  excluirCitaId?: string,
): void {
  const intervalo = { inicio, fin };

  const chocaCita = estado.citas.some(
    (c) =>
      c.id !== excluirCitaId &&
      c.profesionalId === profesionalId &&
      c.estado !== 'CANCELADA' &&
      seSolapan({ inicio: new Date(c.inicio), fin: new Date(c.fin) }, intervalo),
  );
  if (chocaCita) {
    throw new ErrorApi('HUECO_OCUPADO', 'Ese horario se empalma con otra cita');
  }

  const chocaBloqueo = estado.bloqueos.some(
    (b) =>
      (b.profesionalId === null || b.profesionalId === profesionalId) &&
      seSolapan({ inicio: new Date(b.inicio), fin: new Date(b.fin) }, intervalo),
  );
  if (chocaBloqueo) {
    throw new ErrorApi('HUECO_OCUPADO', 'Ese horario coincide con un bloqueo');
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
      return ctx.leer((estado) => {
        const usuario = requerirSesion(estado);
        const entrada = validar(esquemaRangoCitas, rango);

        const inicioRango = limitesDelDia(entrada.desde, estado.negocio.zonaHoraria).inicio;
        const finRango = limitesDelDia(entrada.hasta, estado.negocio.zonaHoraria).fin;
        const intervaloRango = { inicio: inicioRango, fin: finRango };

        if (usuario.rol === 'EMPLEADO') {
          if (!usuario.profesionalId) {
            return { citas: [], bloqueos: [] };
          }
          if (entrada.profesionalId && entrada.profesionalId !== usuario.profesionalId) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
        }

        const profesionalFiltro = usuario.rol === 'EMPLEADO' ? usuario.profesionalId : entrada.profesionalId;

        const citas = estado.citas
          .filter((c) => {
            if (profesionalFiltro && c.profesionalId !== profesionalFiltro) return false;
            if (entrada.estado && c.estado !== entrada.estado) return false;
            return seSolapan({ inicio: new Date(c.inicio), fin: new Date(c.fin) }, intervaloRango);
          })
          .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))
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
      return ctx.mutar((estado, ahora) => {
        const usuario = requerirSesion(estado);
        const entrada = validar(esquemaCrearCita, datos);

        if (usuario.rol === 'EMPLEADO' && entrada.profesionalId !== usuario.profesionalId) {
          throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
        }

        const servicio = estado.servicios.find((s) => s.id === entrada.servicioId);
        if (!servicio) {
          throw new ErrorApi('NO_ENCONTRADO', 'Servicio no encontrado');
        }
        const profesional = estado.profesionales.find((p) => p.id === entrada.profesionalId);
        if (!profesional) {
          throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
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
          notas: entrada.notas,
          creadaEn: ahora.toISOString(),
          canceladaEn: null,
        };
        estado.siguienteFolio += 1;
        estado.citas.push(cita);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario,
          accion: 'CREAR_CITA',
          entidad: 'cita',
          entidadId: cita.id,
          detalle: { folio: cita.folio, origen: 'PANEL' },
        });

        return aCitaPanel(estado, cita);
      });
    },

    editarCita(id, cambios) {
      return ctx.mutar((estado, ahora) => {
        const usuario = requerirSesion(estado);
        const entrada = validar(esquemaEditarCita, cambios);

        const cita = estado.citas.find((c) => c.id === id);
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

        if (entrada.estado !== undefined && entrada.estado !== cita.estado) {
          if (!TRANSICIONES[cita.estado].includes(entrada.estado)) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Ese cambio de estado no está permitido');
          }
        }

        const estadoFinal = entrada.estado ?? cita.estado;
        const cambiaHorarioOProfesional = entrada.inicio !== undefined || entrada.profesionalId !== undefined;

        if (cita.estado === 'CANCELADA' && cambiaHorarioOProfesional) {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No se puede reprogramar una cita cancelada');
        }

        const nuevoInicio = new Date(entrada.inicio ?? cita.inicio);
        if (
          (estadoFinal === 'ATENDIDA' || estadoFinal === 'NO_ASISTIO') &&
          nuevoInicio.getTime() > ahora.getTime()
        ) {
          throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No puedes marcar así una cita que aún no empieza');
        }

        const nuevoProfesionalId = entrada.profesionalId ?? cita.profesionalId;
        if (entrada.profesionalId !== undefined) {
          const existeProfesional = estado.profesionales.some((p) => p.id === entrada.profesionalId);
          if (!existeProfesional) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
        }

        const duracionMs = Date.parse(cita.fin) - Date.parse(cita.inicio);
        const nuevoFin = new Date(nuevoInicio.getTime() + duracionMs);

        if (cambiaHorarioOProfesional && estadoFinal !== 'CANCELADA') {
          verificarHuecoLibreEnPanel(estado, nuevoProfesionalId, nuevoInicio, nuevoFin, cita.id);
        }

        if (entrada.inicio !== undefined) {
          cita.inicio = nuevoInicio.toISOString();
          cita.fin = nuevoFin.toISOString();
        }
        if (entrada.profesionalId !== undefined) {
          cita.profesionalId = nuevoProfesionalId;
        }
        if (entrada.notas !== undefined) {
          cita.notas = entrada.notas;
        }
        if (entrada.estado !== undefined) {
          cita.estado = entrada.estado;
          if (entrada.estado === 'CANCELADA') {
            cita.canceladaEn = ahora.toISOString();
          }
        }

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario,
          accion: 'EDITAR_CITA',
          entidad: 'cita',
          entidadId: cita.id,
          detalle: { folio: cita.folio, cambios: entrada },
        });

        return aCitaPanel(estado, cita);
      });
    },

    clientes(consulta) {
      return ctx.leer((estado) => {
        const usuario = requerirSesion(estado);
        const entrada = validar(esquemaBuscarClientes, consulta);

        const busqueda = normalizarBusqueda(entrada.buscar);
        const digitos = entrada.buscar.replace(/\D/g, '');

        const resumenes: ClienteResumen[] = [];
        for (const cliente of estado.clientes) {
          const citas = citasVisiblesDeCliente(estado, cliente.id, usuario);
          if (usuario.rol === 'EMPLEADO' && citas.length === 0) continue;

          if (busqueda) {
            const coincideNombre = normalizarBusqueda(cliente.nombre).includes(busqueda);
            const coincideCorreo = cliente.correo ? normalizarBusqueda(cliente.correo).includes(busqueda) : false;
            const coincideTelefono =
              cliente.telefono.toLowerCase().includes(busqueda) ||
              (digitos.length > 0 && cliente.telefono.replace(/\D/g, '').includes(digitos));
            if (!coincideNombre && !coincideCorreo && !coincideTelefono) continue;
          }

          resumenes.push({
            id: cliente.id,
            nombre: cliente.nombre,
            telefono: cliente.telefono,
            correo: cliente.correo,
            totalCitas: citas.length,
            ultimaCita: citas[0]?.inicio ?? null,
          });
        }

        resumenes.sort((a, b) => {
          if (a.ultimaCita && b.ultimaCita) {
            const diff = Date.parse(b.ultimaCita) - Date.parse(a.ultimaCita);
            if (diff !== 0) return diff;
          } else if (a.ultimaCita) {
            return -1;
          } else if (b.ultimaCita) {
            return 1;
          }
          return a.nombre.localeCompare(b.nombre, 'es');
        });

        const inicioPagina = (entrada.pagina - 1) * CLIENTES_POR_PAGINA;
        return {
          clientes: resumenes.slice(inicioPagina, inicioPagina + CLIENTES_POR_PAGINA),
          total: resumenes.length,
          pagina: entrada.pagina,
          porPagina: CLIENTES_POR_PAGINA,
        };
      });
    },

    cliente(id) {
      return ctx.leer((estado) => {
        const usuario = requerirSesion(estado);
        return construirClienteDetalle(estado, id, usuario);
      });
    },

    editarCliente(id, datos) {
      return ctx.mutar((estado, ahora) => {
        const usuario = requerirSesion(estado);
        const entrada = validar(esquemaEditarCliente, datos);

        const cliente = estado.clientes.find((c) => c.id === id);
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
          accion: 'EDITAR_CLIENTE',
          entidad: 'cliente',
          entidadId: cliente.id,
          detalle: { nombre: cliente.nombre },
        });

        return construirClienteDetalle(estado, cliente.id, usuario);
      });
    },

    crearBloqueo(datos) {
      return ctx.mutar((estado, ahora) => {
        const usuario = requerirSesion(estado);
        const entrada = validar(esquemaBloqueo, datos);

        if (usuario.rol === 'EMPLEADO') {
          if (entrada.profesionalId === null) {
            throw new ErrorApi('SIN_PERMISO', 'Solo un administrador puede cerrar todo el negocio');
          }
          if (!usuario.profesionalId || entrada.profesionalId !== usuario.profesionalId) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
        }

        if (entrada.profesionalId !== null) {
          const existeProfesional = estado.profesionales.some((p) => p.id === entrada.profesionalId);
          if (!existeProfesional) {
            throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
          }
        }

        const intervalo = { inicio: new Date(entrada.inicio), fin: new Date(entrada.fin) };
        const pisaConfirmada = estado.citas.some(
          (c) =>
            c.estado === 'CONFIRMADA' &&
            (entrada.profesionalId === null || c.profesionalId === entrada.profesionalId) &&
            seSolapan({ inicio: new Date(c.inicio), fin: new Date(c.fin) }, intervalo),
        );
        if (pisaConfirmada) {
          throw new ErrorApi('HUECO_OCUPADO', 'Hay citas confirmadas en ese horario');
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
          accion: 'CREAR_BLOQUEO',
          entidad: 'bloqueo',
          entidadId: bloqueo.id,
          detalle: { profesionalId: bloqueo.profesionalId, inicio: bloqueo.inicio, fin: bloqueo.fin },
        });

        return bloqueo;
      });
    },

    borrarBloqueo(id) {
      return ctx.mutar((estado, ahora) => {
        const usuario = requerirSesion(estado);
        const indice = estado.bloqueos.findIndex((b) => b.id === id);
        if (indice === -1) {
          throw new ErrorApi('NO_ENCONTRADO', 'Bloqueo no encontrado');
        }
        const bloqueo = estado.bloqueos[indice]!;

        if (usuario.rol === 'EMPLEADO') {
          if (bloqueo.profesionalId === null) {
            throw new ErrorApi('SIN_PERMISO', 'Solo un administrador puede borrar un cierre general');
          }
          if (!usuario.profesionalId || bloqueo.profesionalId !== usuario.profesionalId) {
            throw new ErrorApi('NO_ENCONTRADO', 'Bloqueo no encontrado');
          }
        }

        estado.bloqueos.splice(indice, 1);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario,
          accion: 'BORRAR_BLOQUEO',
          entidad: 'bloqueo',
          entidadId: bloqueo.id,
          detalle: { motivo: bloqueo.motivo },
        });
      });
    },

    resumen(rango) {
      return ctx.leer((estado) => {
        const usuario = requerirSesion(estado);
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
      return ctx.leer((estado) => {
        requerirSesion(estado);
        return [...estado.servicios].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'));
      });
    },

    profesionales() {
      return ctx.leer((estado) => {
        const usuario = requerirSesion(estado);
        const lista =
          usuario.rol === 'EMPLEADO'
            ? estado.profesionales.filter((p) => p.id === usuario.profesionalId)
            : estado.profesionales;
        return [...lista].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'));
      });
    },

    negocio() {
      return ctx.leer((estado) => {
        requerirSesion(estado);
        return estado.negocio;
      });
    },
  };
}
