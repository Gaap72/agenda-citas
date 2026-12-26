import type { ProfesionalPanel, UsuarioSesion, Validado, esquemaProfesional } from '@agenda/compartido';
import type { Bd, Tx } from '../../bd.ts';
import type { Prisma } from '../../generado/prisma/client.ts';
import { errorValidacion, noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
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
    async listar(): Promise<ProfesionalPanel[]> {
      const lista = await prisma.profesional.findMany({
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
          entidad: 'Profesional',
          entidadId: p.id,
          fecha: ahora,
          detalle: { nombre: p.nombre, servicios: servicioIds.length, tramos: datos.horarios.length },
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
      const actualizado = await prisma.$transaction(async (tx) => {
        const existente = await tx.profesional.findUnique({ where: { id }, select: { id: true } });
        if (!existente) throw noEncontrado('Profesional no encontrado');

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
          accion: 'PROFESIONAL_ACTUALIZADO',
          entidad: 'Profesional',
          entidadId: p.id,
          fecha: ahora,
          detalle: { nombre: p.nombre, activo: p.activo, servicios: servicioIds.length, tramos: datos.horarios.length },
        });
        return p;
      });

      return mapProfesionalPanel(
        actualizado,
        actualizado.servicios.map((s) => s.servicioId),
        actualizado.horarios,
      );
    },
  };
}
