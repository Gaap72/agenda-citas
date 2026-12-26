// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { camposConError } from '@agenda/compartido';
import type { CodigoError, CuerpoError } from '@agenda/compartido';
import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { codigoSql } from './bd.ts';

/**
 * Express restaura `req.baseUrl` al salir de un sub-router antes de invocar el manejador global de
 * errores. Guardar la ruta base al entrar en cada módulo permite registrar la ruta completa en los 500.
 */
const rutasBase = new WeakMap<Request, string>();

export const recordarRutaBase: RequestHandler = (req, _res, next) => {
  if (req.baseUrl) rutasBase.set(req, req.baseUrl);
  next();
};

export class ErrorApp extends Error {
  readonly estado: number;
  readonly codigo: CodigoError;
  readonly campos?: Record<string, string>;

  constructor(estado: number, codigo: CodigoError, mensaje: string, campos?: Record<string, string>) {
    super(mensaje);
    this.name = 'ErrorApp';
    this.estado = estado;
    this.codigo = codigo;
    this.campos = campos;
  }
}

export function errorValidacion(campos: Record<string, string>, mensaje = 'Revisa los datos enviados'): ErrorApp {
  return new ErrorApp(400, 'DATOS_NO_VALIDOS', mensaje, campos);
}

export function sinSesion(mensaje = 'Inicia sesión para continuar'): ErrorApp {
  return new ErrorApp(401, 'SIN_SESION', mensaje);
}

export function credencialesInvalidas(): ErrorApp {
  return new ErrorApp(401, 'CREDENCIALES', 'Correo o contraseña incorrectos');
}

export function sinPermiso(mensaje = 'No tienes permiso para realizar esta acción'): ErrorApp {
  return new ErrorApp(403, 'SIN_PERMISO', mensaje);
}

export function noEncontrado(mensaje = 'No encontrado'): ErrorApp {
  return new ErrorApp(404, 'NO_ENCONTRADO', mensaje);
}

export function conflicto(codigo: CodigoError, mensaje: string): ErrorApp {
  return new ErrorApp(409, codigo, mensaje);
}

function obtenerEstadoHttp(err: unknown): { status: number; type?: string } | null {
  if (typeof err !== 'object' || err === null) return null;
  const registro: Record<string, unknown> = Object(err);
  const status =
    typeof registro.status === 'number'
      ? registro.status
      : typeof registro.statusCode === 'number'
        ? registro.statusCode
        : null;
  if (status === null) return null;
  const type = typeof registro.type === 'string' ? registro.type : undefined;
  return { status, type };
}

function lineasPila(err: unknown): string[] | undefined {
  if (!(err instanceof Error) || !err.stack) return undefined;
  // Solo las líneas `at …`, nunca la primera línea del mensaje (puede contener valores de la consulta).
  const lineas = err.stack
    .split('\n')
    .map((linea) => linea.trim())
    .filter((linea) => linea.startsWith('at '))
    .slice(0, 8);
  return lineas.length > 0 ? lineas : undefined;
}

function respuestaError(codigo: CodigoError, mensaje: string, campos?: Record<string, string>): CuerpoError {
  return campos && Object.keys(campos).length > 0
    ? { error: { codigo, mensaje, campos } }
    : { error: { codigo, mensaje } };
}

export const manejadorErrores: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ErrorApp) {
    res.status(err.estado).json(respuestaError(err.codigo, err.message, err.campos));
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json(respuestaError('DATOS_NO_VALIDOS', 'Revisa los datos enviados', camposConError(err)));
    return;
  }

  const http = obtenerEstadoHttp(err);
  if (http && http.status >= 400 && http.status < 500) {
    if (http.type === 'entity.too.large' || http.status === 413) {
      res.status(413).json(respuestaError('DATOS_NO_VALIDOS', 'La petición supera el tamaño máximo permitido'));
      return;
    }
    if (http.status === 400 && (http.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      res.status(400).json(respuestaError('DATOS_NO_VALIDOS', 'El cuerpo JSON no es válido'));
      return;
    }
    res.status(http.status).json(respuestaError('DATOS_NO_VALIDOS', 'La petición no es válida'));
    return;
  }

  if (err instanceof URIError) {
    res.status(400).json(respuestaError('DATOS_NO_VALIDOS', 'La petición no es válida'));
    return;
  }

  // Registro en una línea JSON sin datos personales, mensaje ni tokens de la ruta.
  const base = rutasBase.get(req) ?? req.baseUrl;
  const ruta = typeof req.route?.path === 'string' ? `${base}${req.route.path}` : base || '/desconocida';
  const registro = {
    nivel: 'error',
    fecha: new Date().toISOString(),
    metodo: req.method,
    ruta,
    tipo: err instanceof Error ? err.name : 'Desconocido',
    codigo:
      typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
        ? err.code
        : undefined,
    sqlstate: codigoSql(err) ?? undefined,
    pila: lineasPila(err),
  };
  console.error(JSON.stringify(registro));

  res.status(500).json(respuestaError('ERROR_INTERNO', 'Ocurrió un error interno. Intenta de nuevo más tarde.'));
};
