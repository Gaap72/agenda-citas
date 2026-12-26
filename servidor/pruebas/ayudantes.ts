// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { textoBusquedaCliente } from '@agenda/compartido';
import type { Express } from 'express';
import request from 'supertest';
import { crearApp } from '../src/app.ts';
import { crearPrisma } from '../src/bd.ts';
import type { Bd } from '../src/bd.ts';
import { LIMITES_POR_DEFECTO } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { generarToken, hashClave, hashToken } from '../src/lib/seguridad.ts';

export const ORIGEN = 'http://localhost:5173';
export const ZONA = 'America/Merida';

/** Convierte una fecha-hora local de Mérida (UTC-6) a Date. */
export function merida(isoLocal: string): Date {
  return new Date(`${isoLocal}:00-06:00`);
}

export interface RelojControlable {
  (): Date;
  fijar(fecha: Date): void;
  avanzarMs(ms: number): void;
}

export function crearReloj(inicial: Date): RelojControlable {
  let actual = new Date(inicial.getTime());
  const reloj = (() => new Date(actual.getTime())) as RelojControlable;
  reloj.fijar = (fecha: Date) => {
    actual = new Date(fecha.getTime());
  };
  reloj.avanzarMs = (ms: number) => {
    actual = new Date(actual.getTime() + ms);
  };
  return reloj;
}

export function configPruebas(parcial?: Partial<Config>): Config {
  return {
    entorno: 'test',
    urlBd: process.env.URL_BD_PRUEBA!,
    puerto: 0,
    origenPublico: ORIGEN,
    proxiesConfiables: 0,
    cookieSegura: false,
    modoDemo: false,
    carpetaWeb: '',
    limites: {
      sesion: { ventanaMs: LIMITES_POR_DEFECTO.sesion.ventanaMs, max: 1000 },
      reservas: { ventanaMs: LIMITES_POR_DEFECTO.reservas.ventanaMs, max: 1000 },
      publico: { ventanaMs: LIMITES_POR_DEFECTO.publico.ventanaMs, max: 10_000 },
    },
    ...parcial,
  };
}

export function crearEntornoPruebas(opciones?: { ahora?: Date; config?: Partial<Config> }): {
  prisma: Bd;
  reloj: RelojControlable;
  config: Config;
  app: Express;
} {
  const config = configPruebas(opciones?.config);
  const prisma = crearPrisma(config.urlBd);
  const reloj = crearReloj(opciones?.ahora ?? merida('2027-01-04T08:00'));
  const app = crearApp({ prisma, config, reloj });
  return { prisma, reloj, config, app };
}

export async function limpiarBd(prisma: Bd): Promise<void> {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Auditoria",
      "Sesion",
      "Cita",
      "Bloqueo",
      "Horario",
      "ProfesionalServicio",
      "Usuario",
      "Cliente",
      "Profesional",
      "Servicio",
      "Negocio"
    RESTART IDENTITY CASCADE
  `);
}

export async function crearNegocio(
  prisma: Bd,
  cambios?: Partial<{
    nombre: string;
    direccion: string;
    telefono: string;
    zonaHoraria: string;
    intervaloMin: number;
    antelacionMinimaMin: number;
    diasMaximos: number;
    horasCancelacion: number;
  }>,
) {
  return prisma.negocio.create({
    data: {
      id: 1,
      nombre: 'Estética Flamboyán',
      direccion: 'Calle 00 #000, Mérida',
      telefono: '+529995550100',
      zonaHoraria: ZONA,
      intervaloMin: 30,
      antelacionMinimaMin: 60,
      diasMaximos: 30,
      horasCancelacion: 3,
      ...cambios,
    },
  });
}

export async function crearServicio(
  prisma: Bd,
  cambios?: Partial<{
    nombre: string;
    descripcion: string;
    duracionMin: number;
    precioCentavos: number;
    activo: boolean;
    orden: number;
  }>,
) {
  return prisma.servicio.create({
    data: {
      nombre: 'Corte clásico',
      descripcion: 'Lavado y corte.',
      duracionMin: 60,
      precioCentavos: 30_000,
      activo: true,
      orden: 0,
      ...cambios,
    },
  });
}

export async function crearProfesional(
  prisma: Bd,
  datos: {
    nombre: string;
    color?: string;
    activo?: boolean;
    orden?: number;
    servicioIds?: string[];
    horarios?: { diaSemana: number; inicioMin: number; finMin: number }[];
  },
) {
  return prisma.profesional.create({
    data: {
      nombre: datos.nombre,
      color: datos.color ?? '#8a3b6b',
      activo: datos.activo ?? true,
      orden: datos.orden ?? 0,
      servicios: datos.servicioIds
        ? { create: datos.servicioIds.map((servicioId) => ({ servicioId })) }
        : undefined,
      horarios: datos.horarios ? { create: datos.horarios } : undefined,
    },
  });
}

export async function crearUsuario(
  prisma: Bd,
  datos: {
    correo: string;
    clave: string;
    nombre?: string;
    rol?: 'ADMIN' | 'EMPLEADO';
    activo?: boolean;
    profesionalId?: string | null;
  },
) {
  return prisma.usuario.create({
    data: {
      correo: datos.correo.toLowerCase(),
      nombre: datos.nombre ?? 'Usuario Prueba',
      claveHash: await hashClave(datos.clave),
      rol: datos.rol ?? 'ADMIN',
      activo: datos.activo ?? true,
      profesionalId: datos.profesionalId ?? null,
    },
  });
}

export async function crearCliente(
  prisma: Bd,
  datos: { nombre: string; telefono: string; correo?: string | null; notas?: string },
) {
  const correo = datos.correo ?? null;
  return prisma.cliente.create({
    data: {
      nombre: datos.nombre,
      telefono: datos.telefono,
      correo,
      notas: datos.notas ?? '',
      busqueda: textoBusquedaCliente({ nombre: datos.nombre, telefono: datos.telefono, correo }),
    },
  });
}

export async function crearCitaBd(
  prisma: Bd,
  datos: {
    clienteId: string;
    nombreReserva?: string;
    profesionalId: string;
    servicioId: string;
    inicio: Date;
    fin: Date;
    precioCentavos?: number;
    estado?: 'CONFIRMADA' | 'ATENDIDA' | 'NO_ASISTIO' | 'CANCELADA';
    origen?: 'WEB' | 'PANEL';
    notas?: string;
    notasInternas?: string;
  },
) {
  const token = generarToken();
  const cita = await prisma.cita.create({
    data: {
      clienteId: datos.clienteId,
      nombreReserva: datos.nombreReserva ?? 'Cliente Reserva',
      profesionalId: datos.profesionalId,
      servicioId: datos.servicioId,
      inicio: datos.inicio,
      fin: datos.fin,
      precioCentavos: datos.precioCentavos ?? 30_000,
      estado: datos.estado ?? 'CONFIRMADA',
      origen: datos.origen ?? 'WEB',
      tokenHash: hashToken(token),
      notas: datos.notas ?? '',
      notasInternas: datos.notasInternas ?? '',
    },
  });
  return { cita, token };
}

export async function iniciarSesion(app: Express, correo: string, clave: string): Promise<string> {
  const res = await request(app)
    .post('/api/sesion')
    .set('Origin', ORIGEN)
    .send({ correo, clave });
  if (res.status !== 200) {
    throw new Error(`No se pudo iniciar sesión (${res.status}): ${JSON.stringify(res.body)}`);
  }
  const cookies = res.headers['set-cookie'];
  const primera = Array.isArray(cookies) ? cookies[0] : cookies;
  if (!primera) throw new Error('No se recibió cookie de sesión');
  return primera.split(';')[0]!;
}
