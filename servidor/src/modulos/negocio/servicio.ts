import type { NegocioCompleto, UsuarioSesion, Validado, esquemaNegocio } from '@agenda/compartido';
import type { Bd } from '../../bd.ts';
import { noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { mapNegocioCompleto } from '../../lib/mapeadores.ts';
import type { Reloj } from '../../tipos.ts';

export function crearServicioNegocio(prisma: Bd, reloj: Reloj) {
  return {
    async obtener(): Promise<NegocioCompleto> {
      const negocio = await prisma.negocio.findUnique({ where: { id: 1 } });
      if (!negocio) throw noEncontrado('Configuración del negocio no encontrada');
      return mapNegocioCompleto(negocio);
    },

    async guardar(usuario: UsuarioSesion, datos: Validado<typeof esquemaNegocio>): Promise<NegocioCompleto> {
      const ahora = reloj();
      const actualizado = await prisma.$transaction(async (tx) => {
        const n = await tx.negocio.upsert({
          where: { id: 1 },
          create: { id: 1, ...datos },
          update: datos,
        });

        await registrarAuditoria(tx, {
          usuarioId: usuario.id,
          accion: 'NEGOCIO_ACTUALIZADO',
          entidad: 'Negocio',
          entidadId: '1',
          fecha: ahora,
          detalle: {
            nombre: n.nombre,
            zonaHoraria: n.zonaHoraria,
            intervaloMin: n.intervaloMin,
            antelacionMinimaMin: n.antelacionMinimaMin,
            diasMaximos: n.diasMaximos,
            horasCancelacion: n.horasCancelacion,
          },
        });
        return n;
      });
      return mapNegocioCompleto(actualizado);
    },
  };
}
