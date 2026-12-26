import {
  esquemaCrearUsuario,
  esquemaEditarUsuario,
  esquemaNegocio,
  esquemaProfesional,
  esquemaServicio,
} from '@agenda/compartido';
import type { ProfesionalPanel, ServicioPanel } from '@agenda/compartido';
import { ErrorApi } from '../api.ts';
import type { Api } from '../api.ts';
import {
  aUsuarioPanel,
  nuevoUuid,
  registrarAuditoria,
  requerirAdmin,
  validar,
} from './estado.ts';
import type { ContextoDemo, EstadoDemo, UsuarioGuardado } from './estado.ts';

function validarServiciosExisten(estado: EstadoDemo, servicioIds: readonly string[]): string[] {
  const unicos = [...new Set(servicioIds)];
  const existentes = new Set(estado.servicios.map((s) => s.id));
  for (const id of unicos) {
    if (!existentes.has(id)) {
      throw new ErrorApi('NO_ENCONTRADO', 'Uno de los servicios indicados no existe');
    }
  }
  return unicos;
}

function ordenarHorarios(horarios: readonly { diaSemana: number; inicioMin: number; finMin: number }[]) {
  return [...horarios].sort((a, b) => a.diaSemana - b.diaSemana || a.inicioMin - b.inicioMin);
}

function validarProfesionalDisponibleParaUsuario(
  estado: EstadoDemo,
  profesionalId: string | null,
  excluirUsuarioId?: string,
): void {
  if (profesionalId === null) return;
  if (!estado.profesionales.some((p) => p.id === profesionalId)) {
    throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
  }
  const ocupado = estado.usuarios.some((u) => u.id !== excluirUsuarioId && u.profesionalId === profesionalId);
  if (ocupado) {
    throw new ErrorApi('EN_USO', 'Ese profesional ya tiene un usuario asignado', {
      profesionalId: 'Ya está asignado a otro usuario',
    });
  }
}

export function crearAdmin(ctx: ContextoDemo): Api['admin'] {
  return {
    crearServicio(datos) {
      return ctx.mutar((estado, ahora) => {
        const admin = requerirAdmin(estado);
        const entrada = validar(esquemaServicio, datos);
        const servicio: ServicioPanel = { id: nuevoUuid(), ...entrada };
        estado.servicios.push(servicio);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'CREAR_SERVICIO',
          entidad: 'servicio',
          entidadId: servicio.id,
          detalle: { nombre: servicio.nombre, precioCentavos: servicio.precioCentavos },
        });

        return servicio;
      });
    },

    editarServicio(id, datos) {
      return ctx.mutar((estado, ahora) => {
        const admin = requerirAdmin(estado);
        const entrada = validar(esquemaServicio, datos);
        const servicio = estado.servicios.find((s) => s.id === id);
        if (!servicio) {
          throw new ErrorApi('NO_ENCONTRADO', 'Servicio no encontrado');
        }

        Object.assign(servicio, entrada);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'EDITAR_SERVICIO',
          entidad: 'servicio',
          entidadId: servicio.id,
          detalle: { nombre: servicio.nombre, activo: servicio.activo },
        });

        return servicio;
      });
    },

    crearProfesional(datos) {
      return ctx.mutar((estado, ahora) => {
        const admin = requerirAdmin(estado);
        const entrada = validar(esquemaProfesional, datos);
        const servicioIds = validarServiciosExisten(estado, entrada.servicioIds);

        const profesional: ProfesionalPanel = {
          id: nuevoUuid(),
          nombre: entrada.nombre,
          color: entrada.color,
          activo: entrada.activo,
          orden: entrada.orden,
          servicioIds,
          horarios: ordenarHorarios(entrada.horarios),
        };
        estado.profesionales.push(profesional);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'CREAR_PROFESIONAL',
          entidad: 'profesional',
          entidadId: profesional.id,
          detalle: { nombre: profesional.nombre },
        });

        return profesional;
      });
    },

    editarProfesional(id, datos) {
      return ctx.mutar((estado, ahora) => {
        const admin = requerirAdmin(estado);
        const entrada = validar(esquemaProfesional, datos);
        const profesional = estado.profesionales.find((p) => p.id === id);
        if (!profesional) {
          throw new ErrorApi('NO_ENCONTRADO', 'Profesional no encontrado');
        }

        const servicioIds = validarServiciosExisten(estado, entrada.servicioIds);
        profesional.nombre = entrada.nombre;
        profesional.color = entrada.color;
        profesional.activo = entrada.activo;
        profesional.orden = entrada.orden;
        profesional.servicioIds = servicioIds;
        profesional.horarios = ordenarHorarios(entrada.horarios);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'EDITAR_PROFESIONAL',
          entidad: 'profesional',
          entidadId: profesional.id,
          detalle: { nombre: profesional.nombre, activo: profesional.activo },
        });

        return profesional;
      });
    },

    guardarNegocio(datos) {
      return ctx.mutar((estado, ahora) => {
        const admin = requerirAdmin(estado);
        const entrada = validar(esquemaNegocio, datos);
        estado.negocio = { ...entrada };

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'EDITAR_NEGOCIO',
          entidad: 'negocio',
          entidadId: 'negocio',
          detalle: { nombre: entrada.nombre, zonaHoraria: entrada.zonaHoraria },
        });

        return estado.negocio;
      });
    },

    usuarios() {
      return ctx.leer((estado) => {
        requerirAdmin(estado);
        return [...estado.usuarios]
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
          .map(aUsuarioPanel);
      });
    },

    crearUsuario(datos) {
      return ctx.mutar((estado, ahora) => {
        const admin = requerirAdmin(estado);
        const entrada = validar(esquemaCrearUsuario, datos);

        if (estado.usuarios.some((u) => u.correo.toLowerCase() === entrada.correo)) {
          throw new ErrorApi('YA_EXISTE', 'Ya existe un usuario con ese correo', {
            correo: 'Ese correo ya está registrado',
          });
        }

        validarProfesionalDisponibleParaUsuario(estado, entrada.profesionalId);

        // En la demo sin servidor la clave se guarda localmente en el navegador y jamás se expone.
        const nuevo: UsuarioGuardado = {
          id: nuevoUuid(),
          correo: entrada.correo,
          nombre: entrada.nombre,
          clave: entrada.clave,
          rol: entrada.rol,
          activo: true,
          profesionalId: entrada.profesionalId,
        };
        estado.usuarios.push(nuevo);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'CREAR_USUARIO',
          entidad: 'usuario',
          entidadId: nuevo.id,
          detalle: { correo: nuevo.correo, rol: nuevo.rol },
        });

        return aUsuarioPanel(nuevo);
      });
    },

    editarUsuario(id, cambios) {
      return ctx.mutar((estado, ahora) => {
        const admin = requerirAdmin(estado);
        const entrada = validar(esquemaEditarUsuario, cambios);

        const objetivo = estado.usuarios.find((u) => u.id === id);
        if (!objetivo) {
          throw new ErrorApi('NO_ENCONTRADO', 'Usuario no encontrado');
        }

        if (objetivo.id === admin.id) {
          if (entrada.activo === false) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No puedes desactivar tu propio usuario');
          }
          if (entrada.rol !== undefined && entrada.rol !== 'ADMIN') {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No puedes quitarte el rol de administrador');
          }
        }

        const rolFinal = entrada.rol ?? objetivo.rol;
        const activoFinal = entrada.activo ?? objetivo.activo;
        if (objetivo.rol === 'ADMIN' && objetivo.activo && (rolFinal !== 'ADMIN' || !activoFinal)) {
          const otrosAdminsActivos = estado.usuarios.filter(
            (u) => u.id !== objetivo.id && u.rol === 'ADMIN' && u.activo,
          ).length;
          if (otrosAdminsActivos === 0) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Siempre debe quedar al menos un administrador activo');
          }
        }

        if (entrada.profesionalId !== undefined) {
          validarProfesionalDisponibleParaUsuario(estado, entrada.profesionalId, objetivo.id);
          objetivo.profesionalId = entrada.profesionalId;
        }
        if (entrada.nombre !== undefined) objetivo.nombre = entrada.nombre;
        if (entrada.clave !== undefined) objetivo.clave = entrada.clave;
        if (entrada.rol !== undefined) objetivo.rol = entrada.rol;
        if (entrada.activo !== undefined) objetivo.activo = entrada.activo;

        const detalle: Record<string, unknown> = {};
        if (entrada.nombre !== undefined) detalle.nombre = entrada.nombre;
        if (entrada.rol !== undefined) detalle.rol = entrada.rol;
        if (entrada.activo !== undefined) detalle.activo = entrada.activo;
        if (entrada.profesionalId !== undefined) detalle.profesionalId = entrada.profesionalId;
        if (entrada.clave !== undefined) detalle.claveActualizada = true;

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'EDITAR_USUARIO',
          entidad: 'usuario',
          entidadId: objetivo.id,
          detalle,
        });

        return aUsuarioPanel(objetivo);
      });
    },

    auditoria() {
      return ctx.leer((estado) => {
        requerirAdmin(estado);
        return estado.auditoria;
      });
    },
  };
}
