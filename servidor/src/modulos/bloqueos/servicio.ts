// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Bloqueo, UsuarioSesion, Validado, esquemaBloqueo } from '@agenda/compartido';
import { conReintentos } from '../../bd.ts';
import type { Bd } from '../../bd.ts';
import { conflicto, noEncontrado, sinPermiso } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { bloquearAgendaGlobal, bloquearAgendaProfesionales } from '../../lib/candados.ts';
import { mapBloqueo } from '../../lib/mapeadores.ts';
import type { Reloj } from '../../tipos.ts';

function asuntoBloqueo(motivo: string, nombreProfesional: string | null): string {
  if (motivo) return motivo;
  return nombreProfesional ? `bloqueo de ${nombreProfesional}` : 'cierre del negocio';
}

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

      const inicio = new Date(datos.inicio);
      const fin = new Date(datos.fin);
      const ahora = reloj();

      const bloqueo = await conReintentos(() =>
        prisma.$transaction(async (tx) => {
          let nombreProfesional: string | null = null;
          if (datos.profesionalId === null) {
            await bloquearAgendaGlobal(tx);
          } else {
            await bloquearAgendaProfesionales(tx, [datos.profesionalId]);
            const prof = await tx.profesional.findUnique({
              where: { id: datos.profesionalId },
              select: { id: true, nombre: true },
            });
            if (!prof) throw noEncontrado('Profesional no encontrado');
            nombreProfesional = prof.nombre;
          }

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
            entidadId: creado.id,
            asunto: asuntoBloqueo(creado.motivo, nombreProfesional),
            fecha: ahora,
          });

          return creado;
        }),
      );

      return mapBloqueo(bloqueo);
    },

    async borrar(usuario: UsuarioSesion, id: string): Promise<void> {
      if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
        throw noEncontrado('Bloqueo no encontrado');
      }

      const ahora = reloj();

      await conReintentos(() =>
        prisma.$transaction(async (tx) => {
          const bloqueo = await tx.bloqueo.findUnique({
            where: { id },
            include: { profesional: { select: { nombre: true } } },
          });
          if (!bloqueo) throw noEncontrado('Bloqueo no encontrado');

          if (usuario.rol === 'EMPLEADO' && bloqueo.profesionalId !== usuario.profesionalId) {
            throw noEncontrado('Bloqueo no encontrado');
          }

          const { count } = await tx.bloqueo.deleteMany({ where: { id: bloqueo.id } });
          if (count === 0) throw noEncontrado('Bloqueo no encontrado');

          await registrarAuditoria(tx, {
            usuarioId: usuario.id,
            accion: 'BLOQUEO_BORRADO',
            entidadId: bloqueo.id,
            asunto: asuntoBloqueo(bloqueo.motivo, bloqueo.profesional?.nombre ?? null),
            fecha: ahora,
          });
        }),
      );
    },
  };
}
