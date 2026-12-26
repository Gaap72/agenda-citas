// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { esquemaEntrar } from '@agenda/compartido';
import { ErrorApi } from '../api.ts';
import type { Api } from '../api.ts';
import { aUsuarioSesion, crearSesionGuardada, obtenerUsuarioDeSesion, validar } from './estado.ts';
import type { ContextoDemo } from './estado.ts';

export function crearSesion(ctx: ContextoDemo): Api['sesion'] {
  return {
    actual() {
      return ctx.leer((estado, ahora, tokenSesion) => {
        const usuario = obtenerUsuarioDeSesion(estado, ahora, tokenSesion);
        return usuario ? aUsuarioSesion(usuario) : null;
      });
    },

    entrar(datos) {
      return ctx.mutar((estado, ahora, sesion) => {
        const entrada = validar(esquemaEntrar, datos);
        const usuario = estado.usuarios.find(
          (u) => u.correo.toLowerCase() === entrada.correo && u.clave === entrada.clave && u.activo,
        );
        if (!usuario) {
          throw new ErrorApi('CREDENCIALES', 'Correo o contraseña incorrectos');
        }
        estado.sesiones = estado.sesiones.filter(
          (s) => s.usuarioId !== usuario.id || Date.parse(s.expiraEn) > ahora.getTime(),
        );
        const nueva = crearSesionGuardada(usuario.id, ahora);
        estado.sesiones.push(nueva);
        sesion.establecer(nueva.token);
        return aUsuarioSesion(usuario);
      });
    },

    salir() {
      return ctx.mutar((estado, _ahora, sesion) => {
        const token = sesion.token();
        if (token) {
          estado.sesiones = estado.sesiones.filter((s) => s.token !== token);
        }
        sesion.establecer(null);
      });
    },
  };
}
