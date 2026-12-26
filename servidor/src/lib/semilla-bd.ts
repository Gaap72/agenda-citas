// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { USUARIOS_DEMO, crearSemilla, textoBusquedaCliente } from '@agenda/compartido';
import type { Bd } from '../bd.ts';
import type { Reloj } from '../tipos.ts';
import { generarToken, hashClave, hashToken } from './seguridad.ts';

const CORREOS_DEMO = new Set<string>(USUARIOS_DEMO.map((u) => u.correo.toLowerCase()));
export const INTERVALO_RENOVACION_DEMO_MS = 3 * 60 * 60 * 1000;

export interface OpcionesSemilla {
  reiniciar?: boolean;
  ahora?: Date;
}

export type ResultadoSemilla = 'cargada' | 'reiniciada' | 'omitida';

function hayUsuariosNoDemo(usuarios: readonly { correo: string }[]): boolean {
  return usuarios.some((u) => !CORREOS_DEMO.has(u.correo.toLowerCase()));
}

/**
 * Carga los datos de ejemplo de `@agenda/compartido` dentro de una única transacción.
 * Se niega si existen usuarios que no pertenezcan a `USUARIOS_DEMO` para no tocar bases reales.
 */
export async function cargarSemilla(prisma: Bd, opciones: OpcionesSemilla = {}): Promise<ResultadoSemilla> {
  const reiniciar = opciones.reiniciar ?? false;
  const ahora = opciones.ahora ?? new Date();

  const usuariosPrevios = await prisma.usuario.findMany({ select: { correo: true } });
  if (hayUsuariosNoDemo(usuariosPrevios)) {
    throw new Error(
      'Operación cancelada: la base de datos contiene usuarios que no son de demostración.',
    );
  }

  const hayNegocioPrevio = (await prisma.negocio.count()) > 0;
  if ((usuariosPrevios.length > 0 || hayNegocioPrevio) && !reiniciar) {
    return 'omitida';
  }

  const datos = crearSemilla(ahora);
  const clavesHasheadas = await Promise.all(
    datos.usuarios.map(async (u) => ({
      ...u,
      claveHash: await hashClave(u.clave),
    })),
  );

  return prisma.$transaction(async (tx) => {
    const usuariosActuales = await tx.usuario.findMany({ select: { correo: true } });
    if (hayUsuariosNoDemo(usuariosActuales)) {
      throw new Error(
        'Operación cancelada: la base de datos contiene usuarios que no son de demostración.',
      );
    }

    const hayNegocio = (await tx.negocio.count()) > 0;
    const habiaDatos = usuariosActuales.length > 0 || hayNegocio;
    if (habiaDatos && !reiniciar) {
      return 'omitida' as const;
    }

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
      data: datos.clientes.map((c) => ({
        ...c,
        busqueda: textoBusquedaCliente(c),
      })),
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
        notasInternas: '',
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

    return reiniciar && habiaDatos ? ('reiniciada' as const) : ('cargada' as const);
  });
}

/**
 * Usada al arrancar con `MODO_DEMO=true` y en las renovaciones periódicas: carga o renueva los datos
 * ficticios en una transacción, pero nunca toca una base con usuarios que no sean de demostración.
 */
export async function asegurarDemoAlArrancar(prisma: Bd, ahora = new Date()): Promise<ResultadoSemilla> {
  const usuarios = await prisma.usuario.findMany({ select: { correo: true } });
  if (hayUsuariosNoDemo(usuarios)) return 'omitida';

  return cargarSemilla(prisma, { reiniciar: true, ahora });
}

/** Renueva periódicamente la base de demostración sin impedir que Node termine al apagarse. */
export function programarRenovacionDemo(
  prisma: Bd,
  intervaloMs = INTERVALO_RENOVACION_DEMO_MS,
  reloj: Reloj = () => new Date(),
): () => void {
  let enCurso = false;
  const temporizador = setInterval(() => {
    if (enCurso) return;
    enCurso = true;
    void asegurarDemoAlArrancar(prisma, reloj())
      .catch((error: unknown) => {
        console.error(
          JSON.stringify({
            nivel: 'error',
            fecha: new Date().toISOString(),
            mensaje: 'No se pudo renovar la demostración',
            tipo: error instanceof Error ? error.name : 'Desconocido',
          }),
        );
      })
      .finally(() => {
        enCurso = false;
      });
  }, intervaloMs);
  temporizador.unref();

  return () => {
    clearInterval(temporizador);
  };
}
