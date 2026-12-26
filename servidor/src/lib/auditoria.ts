import type { Prisma } from '../generado/prisma/client.ts';
import type { Bd, Tx } from '../bd.ts';

export interface DatosAuditoria {
  usuarioId: string | null;
  accion: string;
  entidad: string;
  entidadId: string;
  detalle?: Prisma.InputJsonObject;
  fecha?: Date;
}

/**
 * Registra un cambio en la tabla de auditoría dentro de la misma transacción.
 * Nunca debe incluir contraseñas, tokens ni teléfonos en `detalle`.
 */
export async function registrarAuditoria(db: Bd | Tx, datos: DatosAuditoria): Promise<void> {
  await db.auditoria.create({
    data: {
      usuarioId: datos.usuarioId,
      accion: datos.accion,
      entidad: datos.entidad,
      entidadId: datos.entidadId,
      detalle: datos.detalle ?? {},
      ...(datos.fecha ? { fecha: datos.fecha } : {}),
    },
  });
}
