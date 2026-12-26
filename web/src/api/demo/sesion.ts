import { esquemaEntrar } from '@agenda/compartido';
import { ErrorApi } from '../api.ts';
import type { Api } from '../api.ts';
import { aUsuarioSesion, validar } from './estado.ts';
import type { ContextoDemo } from './estado.ts';

export function crearSesion(ctx: ContextoDemo): Api['sesion'] {
  return {
    actual() {
      return ctx.leer((estado) => {
        if (!estado.sesionUsuarioId) return null;
        const usuario = estado.usuarios.find((u) => u.id === estado.sesionUsuarioId && u.activo);
        return usuario ? aUsuarioSesion(usuario) : null;
      });
    },

    entrar(datos) {
      return ctx.mutar((estado) => {
        const entrada = validar(esquemaEntrar, datos);
        const usuario = estado.usuarios.find(
          (u) => u.correo.toLowerCase() === entrada.correo && u.clave === entrada.clave && u.activo,
        );
        if (!usuario) {
          throw new ErrorApi('CREDENCIALES', 'Correo o contraseña incorrectos');
        }
        estado.sesionUsuarioId = usuario.id;
        return aUsuarioSesion(usuario);
      });
    },

    salir() {
      return ctx.mutar((estado) => {
        estado.sesionUsuarioId = null;
      });
    },
  };
}
