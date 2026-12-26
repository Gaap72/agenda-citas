// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Accion } from '@agenda/compartido';
import type { Bd, Tx } from '../bd.ts';

export interface DatosAuditoria {
  usuarioId: string | null;
  accion: Accion;
  entidadId: string;
  /** Descripción breve para reconocer el registro («cita #12», nombre del servicio…). Sin teléfonos ni correos. */
  asunto: string;
  fecha?: Date;
}

/**
 * Registra un cambio en la tabla de auditoría dentro de la misma transacción.
 * Nunca debe incluir contraseñas, tokens, teléfonos ni correos en `asunto`.
 */
export async function registrarAuditoria(db: Bd | Tx, datos: DatosAuditoria): Promise<void> {
  await db.auditoria.create({
    data: {
      usuarioId: datos.usuarioId,
      accion: datos.accion,
      entidadId: datos.entidadId,
      asunto: datos.asunto,
      ...(datos.fecha ? { fecha: datos.fecha } : {}),
    },
  });
}
