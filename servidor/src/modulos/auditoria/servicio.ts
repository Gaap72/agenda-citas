import type { EntradaAuditoria } from '@agenda/compartido';
import type { Bd } from '../../bd.ts';
import { mapEntradaAuditoria } from '../../lib/mapeadores.ts';

const LIMITE_AUDITORIA = 200;

export function crearServicioAuditoria(prisma: Bd) {
  return {
    async ultimas(): Promise<EntradaAuditoria[]> {
      const filas = await prisma.auditoria.findMany({
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        take: LIMITE_AUDITORIA,
        include: { usuario: { select: { nombre: true } } },
      });
      return filas.map(mapEntradaAuditoria);
    },
  };
}
