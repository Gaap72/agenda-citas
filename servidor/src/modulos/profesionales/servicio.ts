// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { ProfesionalPanel, UsuarioSesion, Validado, esquemaProfesional } from '@agenda/compartido';
import { conReintentos } from '../../bd.ts';
import type { Bd, Tx } from '../../bd.ts';
import type { Prisma } from '../../generado/prisma/client.ts';
import { errorValidacion, noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { bloquearProfesional } from '../../lib/candados.ts';
import { mapProfesionalPanel } from '../../lib/mapeadores.ts';
import type { Reloj } from '../../tipos.ts';

async function verificarServiciosExisten(tx: Tx, servicioIds: readonly string[]): Promise<string[]> {
  const unicos = [...new Set(servicioIds)];
  if (unicos.length === 0) return [];
  const encontrados = await tx.servicio.count({ where: { id: { in: unicos } } });
  if (encontrados !== unicos.length) {
    throw errorValidacion({ servicioIds: 'Algún servicio indicado no existe' });
  }
  return unicos;
}

const INCLUDE_PROFESIONAL_PANEL = {
  servicios: { select: { servicioId: true } },
  horarios: { orderBy: [{ diaSemana: 'asc' as const }, { inicioMin: 'asc' as const }] },
} satisfies Prisma.ProfesionalInclude;

export function crearServicioProfesionales(prisma: Bd, reloj: Reloj) {
  return {
    async listar(usuario: UsuarioSesion): Promise<ProfesionalPanel[]> {
      if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
        return [];
      }

      const lista = await prisma.profesional.findMany({
        where: usuario.rol === 'EMPLEADO' ? { id: usuario.profesionalId! } : undefined,
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
        include: INCLUDE_PROFESIONAL_PANEL,
      });
      return lista.map((p) =>
        mapProfesionalPanel(
          p,
          p.servicios.map((s) => s.servicioId),
          p.horarios,
        ),
      );
    },

    async crear(usuario: UsuarioSesion, datos: Validado<typeof esquemaProfesional>): Promise<ProfesionalPanel> {
      const ahora = reloj();
      const creado = await prisma.$transaction(async (tx) => {
        const servicioIds = await verificarServiciosExisten(tx, datos.servicioIds);
        const p = await tx.profesional.create({
          data: {
            nombre: datos.nombre,
            color: datos.color,
            activo: datos.activo,
            orden: datos.orden,
            servicios: { create: servicioIds.map((servicioId) => ({ servicioId })) },
            horarios: { create: datos.horarios },
          },
          include: INCLUDE_PROFESIONAL_PANEL,
        });

        await registrarAuditoria(tx, {
          usuarioId: usuario.id,
          accion: 'PROFESIONAL_CREADO',
          entidadId: p.id,
          asunto: p.nombre,
          fecha: ahora,
        });
        return p;
      });

      return mapProfesionalPanel(
        creado,
        creado.servicios.map((s) => s.servicioId),
        creado.horarios,
      );
    },

    async editar(
      usuario: UsuarioSesion,
      id: string,
      datos: Validado<typeof esquemaProfesional>,
    ): Promise<ProfesionalPanel> {
      const ahora = reloj();
      const actualizado = await conReintentos(() =>
        prisma.$transaction(async (tx) => {
          const existe = await bloquearProfesional(tx, id);
          if (!existe) throw noEncontrado('Profesional no encontrado');

          const servicioIds = await verificarServiciosExisten(tx, datos.servicioIds);

          await tx.profesionalServicio.deleteMany({ where: { profesionalId: id } });
          await tx.horario.deleteMany({ where: { profesionalId: id } });

          const p = await tx.profesional.update({
            where: { id },
            data: {
              nombre: datos.nombre,
              color: datos.color,
              activo: datos.activo,
              orden: datos.orden,
              servicios: { create: servicioIds.map((servicioId) => ({ servicioId })) },
              horarios: { create: datos.horarios },
            },
            include: INCLUDE_PROFESIONAL_PANEL,
          });

          await registrarAuditoria(tx, {
            usuarioId: usuario.id,
            accion: 'PROFESIONAL_EDITADO',
            entidadId: p.id,
            asunto: p.nombre,
            fecha: ahora,
          });
          return p;
        }),
      );

      return mapProfesionalPanel(
        actualizado,
        actualizado.servicios.map((s) => s.servicioId),
        actualizado.horarios,
      );
    },
  };
}
