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
      const texto = consulta.buscar;
      const digitos = texto.replace(/\D/g, '');

      const where: Prisma.ClienteWhereInput = {
        ...(filtroProf ? { citas: { some: { profesionalId: filtroProf } } } : {}),
        ...(texto
          ? {
              OR: [
                { nombre: { contains: texto, mode: 'insensitive' } },
                { telefono: { contains: texto, mode: 'insensitive' } },
                ...(digitos.length >= 3 ? [{ telefono: { contains: digitos } }] : []),
                { correo: { contains: texto, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const [total, filas] = await Promise.all([
        prisma.cliente.count({ where }),
        prisma.cliente.findMany({
          where,
          orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
          skip: (consulta.pagina - 1) * POR_PAGINA,
          take: POR_PAGINA,
          include: {
            citas: {
              where: filtroProf ? { profesionalId: filtroProf } : undefined,
              select: { inicio: true },
              orderBy: { inicio: 'desc' },
            },
          },
        }),
      ]);

      return {
        clientes: filas.map((c) => ({
          id: c.id,
          nombre: c.nombre,
          telefono: c.telefono,
          correo: c.correo,
          totalCitas: c.citas.length,
          ultimaCita: c.citas[0] ? c.citas[0].inicio.toISOString() : null,
        })),
        total,
        pagina: consulta.pagina,
        porPagina: POR_PAGINA,
      };
    },

    async detalle(usuario: UsuarioSesion, id: string): Promise<ClienteDetalle> {
      if (usuario.rol === 'EMPLEADO' && !usuario.profesionalId) {
        throw noEncontrado('Cliente no encontrado');
      }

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
            ...(filtroProf ? { citas: { where: { profesionalId: filtroProf }, take: 1, select: { id: true } } } : {}),
          },
        });
        if (!existente) throw noEncontrado('Cliente no encontrado');
        if (filtroProf && (!('citas' in existente) || existente.citas.length === 0)) {
          throw noEncontrado('Cliente no encontrado');
        }

        const actualizado = await tx.cliente.update({
          where: { id },
          data: {
            nombre: datos.nombre,
            correo: datos.correo ?? null,
            notas: datos.notas,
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
          accion: 'CLIENTE_ACTUALIZADO',
          entidad: 'Cliente',
          entidadId: id,
          fecha: ahora,
          detalle: { tieneCorreo: actualizado.correo !== null },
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
