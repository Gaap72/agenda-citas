// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { terminoBusqueda, textoBusquedaCliente } from '@agenda/compartido';
import type {
  ClienteDetalle,
  PaginaClientes,
  UsuarioSesion,
  Validado,
  esquemaBuscarClientes,
  esquemaEditarCliente,
} from '@agenda/compartido';
import type { Bd } from '../../bd.ts';
import type { Prisma } from '../../generado/prisma/client.ts';
import { noEncontrado } from '../../errores.ts';
import { registrarAuditoria } from '../../lib/auditoria.ts';
import { mapCitaPanel } from '../../lib/mapeadores.ts';
import type { Reloj } from '../../tipos.ts';

const POR_PAGINA = 20;

const INCLUDE_CITA_PANEL = {
  servicio: { select: { id: true, nombre: true, duracionMin: true } },
  profesional: { select: { id: true, nombre: true, color: true } },
  cliente: { select: { id: true, nombre: true, telefono: true, correo: true } },
} as const;

function escaparPatronLike(termino: string): string {
  return `%${termino.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`;
}

function mapClienteResumen(c: {
  id: string;
  nombre: string;
  telefono: string;
  correo: string | null;
  citas: { inicio: Date }[];
  _count: { citas: number };
}) {
  return {
    id: c.id,
    nombre: c.nombre,
    telefono: c.telefono,
    correo: c.correo,
    totalCitas: c['_count'].citas,
    ultimaCita: c.citas[0] ? c.citas[0].inicio.toISOString() : null,
  };
}

export function crearServicioClientes(prisma: Bd, reloj: Reloj) {
  return {
    async listar(
      usuario: UsuarioSesion,
      consulta: Validado<typeof esquemaBuscarClientes>,
    ): Promise<PaginaClientes> {
      if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
        return { clientes: [], total: 0, pagina: consulta.pagina, porPagina: POR_PAGINA };
      }

      const filtroProf = usuario.rol === 'EMPLEADO' ? usuario.profesionalId! : undefined;
      const termino = terminoBusqueda(consulta.buscar);
      const offset = (consulta.pagina - 1) * POR_PAGINA;

      const incluirResumen = {
        _count: {
          select: {
            citas: filtroProf ? { where: { profesionalId: filtroProf } } : true,
          },
        },
        citas: {
          where: filtroProf ? { profesionalId: filtroProf } : undefined,
          select: { inicio: true },
          orderBy: { inicio: 'desc' as const },
          take: 1,
        },
      };

      if (termino) {
        const patron = escaparPatronLike(termino);
        const [conteo, idsFilas] = filtroProf
          ? await Promise.all([
              prisma.$queryRaw<{ total: bigint }[]>`
                SELECT COUNT(*)::bigint AS total
                FROM "Cliente" c
                WHERE c."busqueda" LIKE ${patron} ESCAPE '\\'
                  AND EXISTS (
                    SELECT 1 FROM "Cita" ct
                    WHERE ct."clienteId" = c."id" AND ct."profesionalId" = ${filtroProf}::uuid
                  )
              `,
              prisma.$queryRaw<{ id: string }[]>`
                SELECT c."id"
                FROM "Cliente" c
                WHERE c."busqueda" LIKE ${patron} ESCAPE '\\'
                  AND EXISTS (
                    SELECT 1 FROM "Cita" ct
                    WHERE ct."clienteId" = c."id" AND ct."profesionalId" = ${filtroProf}::uuid
                  )
                ORDER BY c."busqueda" ASC, c."id" ASC
                LIMIT ${POR_PAGINA} OFFSET ${offset}
              `,
            ])
          : await Promise.all([
              prisma.$queryRaw<{ total: bigint }[]>`
                SELECT COUNT(*)::bigint AS total
                FROM "Cliente" c
                WHERE c."busqueda" LIKE ${patron} ESCAPE '\\'
              `,
              prisma.$queryRaw<{ id: string }[]>`
                SELECT c."id"
                FROM "Cliente" c
                WHERE c."busqueda" LIKE ${patron} ESCAPE '\\'
                ORDER BY c."busqueda" ASC, c."id" ASC
                LIMIT ${POR_PAGINA} OFFSET ${offset}
              `,
            ]);

        const total = Number(conteo[0]?.total ?? 0n);
        const ids = idsFilas.map((f) => f.id);
        if (ids.length === 0) {
          return { clientes: [], total, pagina: consulta.pagina, porPagina: POR_PAGINA };
        }

        const filas = await prisma.cliente.findMany({
          where: { id: { in: ids } },
          include: incluirResumen,
        });
        const porId = new Map(filas.map((f) => [f.id, f]));
        const ordenadas = ids.flatMap((id) => {
          const fila = porId.get(id);
          return fila ? [fila] : [];
        });

        return {
          clientes: ordenadas.map(mapClienteResumen),
          total,
          pagina: consulta.pagina,
          porPagina: POR_PAGINA,
        };
      }

      const where: Prisma.ClienteWhereInput = filtroProf ? { citas: { some: { profesionalId: filtroProf } } } : {};

      const [total, filas] = await Promise.all([
        prisma.cliente.count({ where }),
        prisma.cliente.findMany({
          where,
          orderBy: [{ busqueda: 'asc' }, { id: 'asc' }],
          skip: offset,
          take: POR_PAGINA,
          include: incluirResumen,
        }),
      ]);

      return {
        clientes: filas.map(mapClienteResumen),
        total,
        pagina: consulta.pagina,
        porPagina: POR_PAGINA,
      };
    },

    async detalle(usuario: UsuarioSesion, id: string): Promise<ClienteDetalle> {
      if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
        throw noEncontrado('Cliente no encontrado');
      }

      // Decisión consciente: un EMPLEADO puede consultar la ficha de cualquier cliente con al menos una
      // cita suya, pero aquí solo se incluyen las citas de su propio profesional (nunca las de otros).
      const filtroProf = usuario.rol === 'EMPLEADO' ? usuario.profesionalId! : undefined;
      const cliente = await prisma.cliente.findUnique({
        where: { id },
        include: {
          citas: {
            where: filtroProf ? { profesionalId: filtroProf } : undefined,
            orderBy: { inicio: 'desc' },
            include: INCLUDE_CITA_PANEL,
          },
        },
      });

      if (!cliente) throw noEncontrado('Cliente no encontrado');
      if (filtroProf && cliente.citas.length === 0) throw noEncontrado('Cliente no encontrado');

      return {
        id: cliente.id,
        nombre: cliente.nombre,
        telefono: cliente.telefono,
        correo: cliente.correo,
        notas: cliente.notas,
        creadoEn: cliente.creadoEn.toISOString(),
        citas: cliente.citas.map(mapCitaPanel),
      };
    },

    async editar(
      usuario: UsuarioSesion,
      id: string,
      datos: Validado<typeof esquemaEditarCliente>,
    ): Promise<ClienteDetalle> {
      if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
        throw noEncontrado('Cliente no encontrado');
      }

      const filtroProf = usuario.rol === 'EMPLEADO' ? usuario.profesionalId! : undefined;
      const ahora = reloj();

      const clienteActualizado = await prisma.$transaction(async (tx) => {
        const existente = await tx.cliente.findUnique({
          where: { id },
          select: {
            id: true,
            telefono: true,
            ...(filtroProf ? { citas: { where: { profesionalId: filtroProf }, take: 1, select: { id: true } } } : {}),
          },
        });
        if (!existente) throw noEncontrado('Cliente no encontrado');
        if (filtroProf && (!('citas' in existente) || existente.citas.length === 0)) {
          throw noEncontrado('Cliente no encontrado');
        }

        const correo = datos.correo ?? null;
        const actualizado = await tx.cliente.update({
          where: { id },
          data: {
            nombre: datos.nombre,
            correo,
            notas: datos.notas,
            busqueda: textoBusquedaCliente({
              nombre: datos.nombre,
              telefono: existente.telefono,
              correo,
            }),
          },
          include: {
            citas: {
              where: filtroProf ? { profesionalId: filtroProf } : undefined,
              orderBy: { inicio: 'desc' },
              include: INCLUDE_CITA_PANEL,
            },
          },
        });

        await registrarAuditoria(tx, {
          usuarioId: usuario.id,
          accion: 'CLIENTE_EDITADO',
          entidadId: id,
          asunto: actualizado.nombre,
          fecha: ahora,
        });

        return actualizado;
      });

      return {
        id: clienteActualizado.id,
        nombre: clienteActualizado.nombre,
        telefono: clienteActualizado.telefono,
        correo: clienteActualizado.correo,
        notas: clienteActualizado.notas,
        creadoEn: clienteActualizado.creadoEn.toISOString(),
        citas: clienteActualizado.citas.map(mapCitaPanel),
      };
    },
  };
}
