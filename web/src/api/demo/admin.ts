// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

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
  cerrarSesionesDeUsuario,
  nuevoUuid,
  registrarAuditoria,
  requerirAdmin,
  validar,
  validarUuid,
} from './estado.ts';
import type { ContextoDemo, EstadoDemo, UsuarioGuardado } from './estado.ts';

function validarServiciosExisten(estado: EstadoDemo, servicioIds: readonly string[]): string[] {
  const unicos = [...new Set(servicioIds)];
  const existentes = new Set(estado.servicios.map((s) => s.id));
  for (const id of unicos) {
    if (!existentes.has(id)) {
      throw new ErrorApi('DATOS_NO_VALIDOS', 'Revisa los datos enviados', {
        servicioIds: 'Algún servicio indicado no existe',
      });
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
    throw new ErrorApi('EN_USO', 'Ese profesional ya está ligado a otro usuario');
  }
}

export function crearAdmin(ctx: ContextoDemo): Api['admin'] {
  return {
    crearServicio(datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const admin = requerirAdmin(estado, ahora, sesion.token());
        const entrada = validar(esquemaServicio, datos);
        const servicio: ServicioPanel = { id: nuevoUuid(), ...entrada };
        estado.servicios.push(servicio);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'SERVICIO_CREADO',
          entidadId: servicio.id,
          asunto: servicio.nombre,
        });

        return servicio;
      });
    },

    editarServicio(id, datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const admin = requerirAdmin(estado, ahora, sesion.token());
        const idValido = validarUuid(id);
        const entrada = validar(esquemaServicio, datos);
        const servicio = estado.servicios.find((s) => s.id === idValido);
        if (!servicio) {
          throw new ErrorApi('NO_ENCONTRADO', 'Servicio no encontrado');
        }

        Object.assign(servicio, entrada);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'SERVICIO_EDITADO',
          entidadId: servicio.id,
          asunto: servicio.nombre,
        });

        return servicio;
      });
    },

    crearProfesional(datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const admin = requerirAdmin(estado, ahora, sesion.token());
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
          accion: 'PROFESIONAL_CREADO',
          entidadId: profesional.id,
          asunto: profesional.nombre,
        });

        return profesional;
      });
    },

    editarProfesional(id, datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const admin = requerirAdmin(estado, ahora, sesion.token());
        const idValido = validarUuid(id);
        const entrada = validar(esquemaProfesional, datos);
        const profesional = estado.profesionales.find((p) => p.id === idValido);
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
          accion: 'PROFESIONAL_EDITADO',
          entidadId: profesional.id,
          asunto: profesional.nombre,
        });

        return profesional;
      });
    },

    guardarNegocio(datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const admin = requerirAdmin(estado, ahora, sesion.token());
        const entrada = validar(esquemaNegocio, datos);
        estado.negocio = { ...entrada };

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'NEGOCIO_EDITADO',
          entidadId: '1',
          asunto: entrada.nombre,
        });

        return estado.negocio;
      });
    },

    usuarios() {
      return ctx.leer((estado, ahora, tokenSesion) => {
        requerirAdmin(estado, ahora, tokenSesion);
        return [...estado.usuarios]
          .sort((a, b) => Date.parse(a.creadoEn) - Date.parse(b.creadoEn) || a.nombre.localeCompare(b.nombre, 'es'))
          .map(aUsuarioPanel);
      });
    },

    crearUsuario(datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const admin = requerirAdmin(estado, ahora, sesion.token());
        const entrada = validar(esquemaCrearUsuario, datos);

        if (estado.usuarios.some((u) => u.correo.toLowerCase() === entrada.correo)) {
          throw new ErrorApi('YA_EXISTE', 'Ya existe una cuenta con ese correo');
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
          creadoEn: ahora.toISOString(),
        };
        estado.usuarios.push(nuevo);

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'USUARIO_CREADO',
          entidadId: nuevo.id,
          asunto: nuevo.nombre,
        });

        return aUsuarioPanel(nuevo);
      });
    },

    editarUsuario(id, cambios) {
      return ctx.mutar((estado, ahora, sesion) => {
        const admin = requerirAdmin(estado, ahora, sesion.token());
        const idValido = validarUuid(id);
        const entrada = validar(esquemaEditarUsuario, cambios);

        const objetivo = estado.usuarios.find((u) => u.id === idValido);
        if (!objetivo) {
          throw new ErrorApi('NO_ENCONTRADO', 'Usuario no encontrado');
        }

        if (objetivo.id === admin.id) {
          if (entrada.activo === false) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No puedes desactivar tu propia cuenta');
          }
          if (entrada.rol !== undefined && entrada.rol !== 'ADMIN') {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'No puedes quitarte el rol de administrador');
          }
        }

        const rolAnterior = objetivo.rol;
        const rolFinal = entrada.rol ?? objetivo.rol;
        const activoFinal = entrada.activo ?? objetivo.activo;
        if (objetivo.rol === 'ADMIN' && objetivo.activo && (rolFinal !== 'ADMIN' || !activoFinal)) {
          const otrosAdminsActivos = estado.usuarios.filter(
            (u) => u.id !== objetivo.id && u.rol === 'ADMIN' && u.activo,
          ).length;
          if (otrosAdminsActivos === 0) {
            throw new ErrorApi('CAMBIO_NO_PERMITIDO', 'Debe quedar al menos un administrador activo');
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

        const cerrarSesiones =
          entrada.clave !== undefined ||
          (entrada.rol !== undefined && entrada.rol !== rolAnterior) ||
          entrada.activo === false;

        if (cerrarSesiones) {
          cerrarSesionesDeUsuario(estado, objetivo.id);
        }

        registrarAuditoria(estado, {
          fecha: ahora,
          usuario: admin,
          accion: 'USUARIO_EDITADO',
          entidadId: objetivo.id,
          asunto: objetivo.nombre,
        });

        return aUsuarioPanel(objetivo);
      });
    },

    auditoria() {
      return ctx.leer((estado, ahora, tokenSesion) => {
        requerirAdmin(estado, ahora, tokenSesion);
        return estado.auditoria;
      });
    },
  };
}
