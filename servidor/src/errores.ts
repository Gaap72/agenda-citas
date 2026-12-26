import { camposConError } from '@agenda/compartido';
import type { CodigoError, CuerpoError } from '@agenda/compartido';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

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

function esErrorCuerpoHttp(err: unknown): err is { status: number; type?: string } {
  return typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number';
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

  if (esErrorCuerpoHttp(err)) {
    if (err.type === 'entity.too.large' || err.status === 413) {
      res.status(413).json(respuestaError('DATOS_NO_VALIDOS', 'La petición supera el tamaño máximo permitido'));
      return;
    }
    if (err.status === 400 && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      res.status(400).json(respuestaError('DATOS_NO_VALIDOS', 'El cuerpo JSON no es válido'));
      return;
    }
  }

  // Registro en una línea JSON sin datos personales ni tokens de la ruta.
  const ruta = typeof req.route?.path === 'string' ? `${req.baseUrl}${req.route.path}` : req.baseUrl || '/desconocida';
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
  };
  console.error(JSON.stringify(registro));

  res.status(500).json(respuestaError('ERROR_INTERNO', 'Ocurrió un error interno. Intenta de nuevo más tarde.'));
};
