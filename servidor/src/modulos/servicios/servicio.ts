import type { ServicioPanel, UsuarioSesion, Validado, esquemaServicio } from '@agenda/compartido';
import type { Bd } from '../../bd.ts';
import { esErrorNoEncontradoPrisma } from '../../bd.ts';
import { noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { mapServicioPanel } from '../../lib/mapeadores.ts';
import type { Reloj } from '../../tipos.ts';

export function crearServicioServicios(prisma: Bd, reloj: Reloj) {
  return {
    async listar(): Promise<ServicioPanel[]> {
      const lista = await prisma.servicio.findMany({
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      });
      return lista.map(mapServicioPanel);
    },

    async crear(usuario: UsuarioSesion, datos: Validado<typeof esquemaServicio>): Promise<ServicioPanel> {
      const ahora = reloj();
      const creado = await prisma.$transaction(async (tx) => {
        const s = await tx.servicio.create({ data: datos });
        await registrarAuditoria(tx, {
          usuarioId: usuario.id,
          accion: 'SERVICIO_CREADO',
          entidad: 'Servicio',
          entidadId: s.id,
          fecha: ahora,
          detalle: { nombre: s.nombre, duracionMin: s.duracionMin, precioCentavos: s.precioCentavos },
        });
        return s;
      });
      return mapServicioPanel(creado);
    },

    async editar(
      usuario: UsuarioSesion,
      id: string,
      datos: Validado<typeof esquemaServicio>,
    ): Promise<ServicioPanel> {
      const ahora = reloj();
      try {
        const actualizado = await prisma.$transaction(async (tx) => {
          const s = await tx.servicio.update({
            where: { id },
            data: datos,
          });
          await registrarAuditoria(tx, {
            usuarioId: usuario.id,
            accion: 'SERVICIO_ACTUALIZADO',
            entidad: 'Servicio',
            entidadId: s.id,
            fecha: ahora,
            detalle: { nombre: s.nombre, activo: s.activo, duracionMin: s.duracionMin, precioCentavos: s.precioCentavos },
          });
          return s;
        });
        return mapServicioPanel(actualizado);
      } catch (error) {
        if (esErrorNoEncontradoPrisma(error)) throw noEncontrado('Servicio no encontrado');
        throw error;
      }
    },
  };
}
