import { USUARIOS_DEMO, crearSemilla } from '@agenda/compartido';
import type { Bd } from '../bd.ts';
import { generarToken, hashClave, hashToken } from './seguridad.ts';

const CORREOS_DEMO = new Set<string>(USUARIOS_DEMO.map((u) => u.correo.toLowerCase()));
const UN_DIA_MS = 24 * 60 * 60 * 1000;

export interface OpcionesSemilla {
  reiniciar?: boolean;
  ahora?: Date;
}

export type ResultadoSemilla = 'cargada' | 'reiniciada' | 'omitida';

/**
 * Carga los datos de ejemplo de `@agenda/compartido`.
 * Se niega si existen usuarios que no pertenezcan a `USUARIOS_DEMO` para no tocar bases reales.
 */
export async function cargarSemilla(prisma: Bd, opciones: OpcionesSemilla = {}): Promise<ResultadoSemilla> {
  const reiniciar = opciones.reiniciar ?? false;
  const ahora = opciones.ahora ?? new Date();

  const usuariosActuales = await prisma.usuario.findMany({
    select: { correo: true },
  });

  const hayUsuariosReales = usuariosActuales.some((u) => !CORREOS_DEMO.has(u.correo.toLowerCase()));
  if (hayUsuariosReales) {
    throw new Error(
      'Operación cancelada: la base de datos contiene usuarios que no son de demostración.',
    );
  }

  const hayNegocio = (await prisma.negocio.count()) > 0;
  if ((usuariosActuales.length > 0 || hayNegocio) && !reiniciar) {
    return 'omitida';
  }

  const datos = crearSemilla(ahora);
  const clavesHasheadas = await Promise.all(
    datos.usuarios.map(async (u) => ({
      ...u,
      claveHash: await hashClave(u.clave),
    })),
  );

  await prisma.$transaction(async (tx) => {
    if (reiniciar) {
      await tx.auditoria.deleteMany();
      await tx.sesion.deleteMany();
      await tx.cita.deleteMany();
      await tx.bloqueo.deleteMany();
      await tx.horario.deleteMany();
      await tx.profesionalServicio.deleteMany();
      await tx.usuario.deleteMany();
      await tx.cliente.deleteMany();
      await tx.profesional.deleteMany();
      await tx.servicio.deleteMany();
      await tx.negocio.deleteMany();
    }

    await tx.negocio.create({
      data: { id: 1, ...datos.negocio },
    });

    await tx.servicio.createMany({
      data: datos.servicios,
    });

    await tx.profesional.createMany({
      data: datos.profesionales.map(({ id, nombre, color, activo, orden }) => ({
        id,
        nombre,
        color,
        activo,
        orden,
      })),
    });

    const relaciones = datos.profesionales.flatMap((p) =>
      p.servicioIds.map((servicioId) => ({ profesionalId: p.id, servicioId })),
    );
    if (relaciones.length > 0) {
      await tx.profesionalServicio.createMany({ data: relaciones });
    }

    const horarios = datos.profesionales.flatMap((p) =>
      p.horarios.map((h) => ({ profesionalId: p.id, ...h })),
    );
    if (horarios.length > 0) {
      await tx.horario.createMany({ data: horarios });
    }

    await tx.cliente.createMany({
      data: datos.clientes,
    });

    await tx.bloqueo.createMany({
      data: datos.bloqueos,
    });

    await tx.cita.createMany({
      data: datos.citas.map((c) => ({
        id: c.id,
        clienteId: c.clienteId,
        nombreReserva: c.nombreReserva,
        profesionalId: c.profesionalId,
        servicioId: c.servicioId,
        inicio: c.inicio,
        fin: c.fin,
        precioCentavos: c.precioCentavos,
        estado: c.estado,
        origen: c.origen,
        tokenHash: hashToken(generarToken()),
        notas: c.notas,
        creadaEn: c.creadaEn,
        canceladaEn: c.estado === 'CANCELADA' ? c.creadaEn : null,
      })),
    });

    await tx.usuario.createMany({
      data: clavesHasheadas.map(({ id, correo, nombre, claveHash, rol, profesionalId }) => ({
        id,
        correo,
        nombre,
        claveHash,
        rol,
        activo: true,
        profesionalId,
        creadoEn: ahora,
      })),
    });
  });

  return reiniciar ? 'reiniciada' : 'cargada';
}

/** Usada al arrancar con `MODO_DEMO=true`: carga o renueva los datos ficticios si tienen más de un día. */
export async function asegurarDemoAlArrancar(prisma: Bd, ahora = new Date()): Promise<void> {
  const usuarios = await prisma.usuario.findMany({ select: { correo: true, creadoEn: true } });
  const hayUsuariosReales = usuarios.some((u) => !CORREOS_DEMO.has(u.correo.toLowerCase()));
  if (hayUsuariosReales) return;

  if (usuarios.length === 0) {
    await cargarSemilla(prisma, { reiniciar: false, ahora });
    return;
  }

  const masReciente = usuarios.reduce(
    (max, u) => (u.creadoEn.getTime() > max ? u.creadoEn.getTime() : max),
    0,
  );
  if (ahora.getTime() - masReciente > UN_DIA_MS) {
    await cargarSemilla(prisma, { reiniciar: true, ahora });
  }
}
