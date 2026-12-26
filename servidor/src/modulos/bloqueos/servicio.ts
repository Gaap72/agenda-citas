import type { Bloqueo, UsuarioSesion, Validado, esquemaBloqueo } from '@agenda/compartido';
import type { Bd } from '../../bd.ts';
import { conflicto, noEncontrado, sinPermiso } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { mapBloqueo } from '../../lib/mapeadores.ts';
import type { Reloj } from '../../tipos.ts';

export function crearServicioBloqueos(prisma: Bd, reloj: Reloj) {
  return {
    async crear(usuario: UsuarioSesion, datos: Validado<typeof esquemaBloqueo>): Promise<Bloqueo> {
      if (usuario.rol === 'EMPLEADO') {
        if (datos.profesionalId === null) {
          throw sinPermiso('Solo un administrador puede crear bloqueos de todo el negocio');
        }
        if (!usuario.profesionalId || datos.profesionalId !== usuario.profesionalId) {
          throw noEncontrado('Profesional no encontrado');
        }
      }

      if (datos.profesionalId !== null) {
        const prof = await prisma.profesional.findUnique({
          where: { id: datos.profesionalId },
          select: { id: true },
        });
        if (!prof) throw noEncontrado('Profesional no encontrado');
      }

      const inicio = new Date(datos.inicio);
      const fin = new Date(datos.fin);
      const ahora = reloj();

      const bloqueo = await prisma.$transaction(async (tx) => {
        const citasEncimadas = await tx.cita.count({
          where: {
            estado: 'CONFIRMADA',
            ...(datos.profesionalId !== null ? { profesionalId: datos.profesionalId } : {}),
            inicio: { lt: fin },
            fin: { gt: inicio },
          },
        });

        if (citasEncimadas > 0) {
          const mensaje =
            citasEncimadas === 1
              ? 'Hay 1 cita confirmada en ese horario'
              : `Hay ${citasEncimadas} citas confirmadas en ese horario`;
          throw conflicto('HUECO_OCUPADO', mensaje);
        }

        const creado = await tx.bloqueo.create({
          data: {
            profesionalId: datos.profesionalId,
            inicio,
            fin,
            motivo: datos.motivo,
          },
        });

        await registrarAuditoria(tx, {
          usuarioId: usuario.id,
          accion: 'BLOQUEO_CREADO',
          entidad: 'Bloqueo',
          entidadId: creado.id,
          fecha: ahora,
          detalle: {
            profesionalId: creado.profesionalId,
            inicio: creado.inicio.toISOString(),
            fin: creado.fin.toISOString(),
          },
        });

        return creado;
      });

      return mapBloqueo(bloqueo);
    },

    async borrar(usuario: UsuarioSesion, id: string): Promise<void> {
      const ahora = reloj();

      await prisma.$transaction(async (tx) => {
        const bloqueo = await tx.bloqueo.findUnique({ where: { id } });
        if (!bloqueo) throw noEncontrado('Bloqueo no encontrado');

        if (usuario.rol === 'EMPLEADO') {
          if (!usuario.profesionalId || bloqueo.profesionalId !== usuario.profesionalId) {
            throw noEncontrado('Bloqueo no encontrado');
          }
        }

        await tx.bloqueo.delete({ where: { id: bloqueo.id } });

        await registrarAuditoria(tx, {
          usuarioId: usuario.id,
          accion: 'BLOQUEO_ELIMINADO',
          entidad: 'Bloqueo',
          entidadId: bloqueo.id,
          fecha: ahora,
          detalle: { profesionalId: bloqueo.profesionalId },
        });
      });
    },
  };
}
