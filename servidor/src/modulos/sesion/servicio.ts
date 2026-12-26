import type { UsuarioSesion, Validado, esquemaEntrar } from '@agenda/compartido';
import type { Bd } from '../../bd.ts';
import { credencialesInvalidas } from '../../errores.ts';
import { mapUsuarioSesion } from '../../lib/mapeadores.ts';
import {
  DURACION_SESION_MS,
  generarToken,
  hashToken,
  simularVerificacionClave,
  verificarClave,
} from '../../lib/seguridad.ts';
import type { Reloj } from '../../tipos.ts';

export function crearServicioSesion(prisma: Bd, reloj: Reloj) {
  return {
    async entrar(datos: Validado<typeof esquemaEntrar>): Promise<{ usuario: UsuarioSesion; token: string }> {
      const ahora = reloj();
      const usuario = await prisma.usuario.findUnique({ where: { correo: datos.correo } });

      if (!usuario || !usuario.activo) {
        // Se ejecuta scrypt aunque no exista la cuenta para igualar tiempos de respuesta.
        await simularVerificacionClave(datos.clave);
        throw credencialesInvalidas();
      }

      const valida = await verificarClave(datos.clave, usuario.claveHash);
      if (!valida) throw credencialesInvalidas();

      const token = generarToken();
      const expiraEn = new Date(ahora.getTime() + DURACION_SESION_MS);

      await prisma.$transaction(async (tx) => {
        await tx.sesion.deleteMany({
          where: { usuarioId: usuario.id, expiraEn: { lte: ahora } },
        });
        await tx.sesion.create({
          data: {
            tokenHash: hashToken(token),
            usuarioId: usuario.id,
            creadaEn: ahora,
            expiraEn,
          },
        });
      });

      return { usuario: mapUsuarioSesion(usuario), token };
    },

    async salir(sesionId: string | null): Promise<void> {
      if (!sesionId) return;
      await prisma.sesion.deleteMany({ where: { id: sesionId } });
    },
  };
}
