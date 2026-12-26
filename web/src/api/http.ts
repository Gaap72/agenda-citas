// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type {
  Agenda,
  Bloqueo,
  CitaPanel,
  CitaPublica,
  ClienteDetalle,
  CodigoError,
  CuerpoError,
  Disponibilidad,
  Entrada,
  EntradaAuditoria,
  NegocioCompleto,
  NegocioPublico,
  PaginaClientes,
  ProfesionalPanel,
  ReservaCreada,
  Resumen,
  ServicioPanel,
  ServicioPublico,
  UsuarioPanel,
  UsuarioSesion,
  esquemaBloqueo,
  esquemaBuscarClientes,
  esquemaCrearCita,
  esquemaCrearUsuario,
  esquemaDisponibilidad,
  esquemaDisponibilidadCambio,
  esquemaEditarCita,
  esquemaEditarCliente,
  esquemaEditarUsuario,
  esquemaEntrar,
  esquemaNegocio,
  esquemaProfesional,
  esquemaRangoCitas,
  esquemaReprogramar,
  esquemaReservar,
  esquemaServicio,
} from '@agenda/compartido';
import { ErrorApi } from './api.ts';
import type { Api } from './api.ts';

/**
 * Validación exhaustiva contra CodigoError sin importar valores de @agenda/compartido en tiempo de
 * ejecución, evitando cargar Zod y Luxon en el paquete inicial de la parte pública.
 */
const CODIGOS_VALIDOS: Readonly<Record<CodigoError, true>> = {
  DATOS_NO_VALIDOS: true,
  SIN_SESION: true,
  CREDENCIALES: true,
  SIN_PERMISO: true,
  NO_ENCONTRADO: true,
  HUECO_OCUPADO: true,
  FUERA_DE_PLAZO: true,
  CAMBIO_NO_PERMITIDO: true,
  YA_EXISTE: true,
  LIMITE_RESERVAS: true,
  EN_USO: true,
  DEMASIADOS_INTENTOS: true,
  ERROR_INTERNO: true,
};

function esCodigoError(valor: unknown): valor is CodigoError {
  return typeof valor === 'string' && Object.prototype.hasOwnProperty.call(CODIGOS_VALIDOS, valor);
}

function crearConsulta(parametros: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor !== undefined && valor !== '') qs.set(clave, String(valor));
  }
  const texto = qs.toString();
  return texto ? `?${texto}` : '';
}

async function leerError(respuesta: Response): Promise<ErrorApi> {
  try {
    const cuerpo = (await respuesta.json()) as Partial<CuerpoError>;
    if (cuerpo.error && typeof cuerpo.error.mensaje === 'string') {
      const codigo = esCodigoError(cuerpo.error.codigo) ? cuerpo.error.codigo : 'ERROR_INTERNO';
      const campos = cuerpo.error.campos && typeof cuerpo.error.campos === 'object' ? cuerpo.error.campos : {};
      return new ErrorApi(codigo, cuerpo.error.mensaje, campos);
    }
  } catch {
    // Respuesta sin JSON válido (por ejemplo un corte del proxy).
  }
  if (respuesta.status === 401) {
    return new ErrorApi('SIN_SESION', 'Tu sesión terminó. Vuelve a entrar.');
  }
  if (respuesta.status === 403) {
    return new ErrorApi('SIN_PERMISO', 'No tienes permiso para realizar esta acción.');
  }
  if (respuesta.status === 404) {
    return new ErrorApi('NO_ENCONTRADO', 'No encontramos lo que buscabas.');
  }
  return new ErrorApi('ERROR_INTERNO', 'Ocurrió un problema inesperado. Inténtalo de nuevo.');
}

const enc = (valor: string) => encodeURIComponent(valor);

export interface OpcionesApiHttp {
  base?: string;
  fetch?: typeof fetch;
}

export function crearApiHttp(opciones?: OpcionesApiHttp): Api {
  const base = (opciones?.base ?? '/api').replace(/\/+$/, '');
  const usarFetch = opciones?.fetch ?? globalThis.fetch.bind(globalThis);

  async function pedirRespuesta(ruta: string, init: RequestInit = {}): Promise<Response> {
    const encabezados = new Headers(init.headers);
    if (init.body !== undefined && !encabezados.has('Content-Type')) {
      encabezados.set('Content-Type', 'application/json');
    }
    let respuesta: Response;
    try {
      respuesta = await usarFetch(`${base}${ruta}`, {
        ...init,
        credentials: 'same-origin',
        headers: encabezados,
      });
    } catch {
      throw new ErrorApi('SIN_CONEXION', 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
    }
    if (!respuesta.ok) {
      throw await leerError(respuesta);
    }
    return respuesta;
  }

  async function pedirJson<T>(ruta: string, init: RequestInit = {}): Promise<T> {
    const respuesta = await pedirRespuesta(ruta, init);
    return (await respuesta.json()) as T;
  }

  async function pedirTexto(ruta: string): Promise<string> {
    const respuesta = await pedirRespuesta(ruta);
    return respuesta.text();
  }

  async function pedirVacio(ruta: string, init: RequestInit = {}): Promise<void> {
    await pedirRespuesta(ruta, init);
  }

  return {
    publico: {
      negocio: () => pedirJson<NegocioPublico>('/publico/negocio'),
      servicios: () => pedirJson<ServicioPublico[]>('/publico/servicios'),
      disponibilidad: (consulta: Entrada<typeof esquemaDisponibilidad>) =>
        pedirJson<Disponibilidad>(
          `/publico/disponibilidad${crearConsulta({
            servicioId: consulta.servicioId,
            profesionalId: consulta.profesionalId,
            desde: consulta.desde,
            dias: consulta.dias !== undefined ? Number(consulta.dias) : undefined,
          })}`,
        ),
      reservar: (datos: Entrada<typeof esquemaReservar>) =>
        pedirJson<ReservaCreada>('/publico/citas', { method: 'POST', body: JSON.stringify(datos) }),
      cita: (token: string) => pedirJson<CitaPublica>(`/publico/citas/${enc(token)}`),
      disponibilidadCambio: (token: string, consulta: Entrada<typeof esquemaDisponibilidadCambio>) =>
        pedirJson<Disponibilidad>(
          `/publico/citas/${enc(token)}/disponibilidad${crearConsulta({
            profesionalId: consulta.profesionalId,
            desde: consulta.desde,
            dias: consulta.dias !== undefined ? Number(consulta.dias) : undefined,
          })}`,
        ),
      cancelar: (token: string) => pedirJson<CitaPublica>(`/publico/citas/${enc(token)}/cancelar`, { method: 'POST' }),
      reprogramar: (token: string, datos: Entrada<typeof esquemaReprogramar>) =>
        pedirJson<CitaPublica>(`/publico/citas/${enc(token)}/reprogramar`, {
          method: 'POST',
          body: JSON.stringify(datos),
        }),
      calendario: (token: string) => pedirTexto(`/publico/citas/${enc(token)}/calendario.ics`),
    },
    sesion: {
      actual: async () => {
        const res = await pedirJson<{ usuario: UsuarioSesion | null }>('/sesion');
        return res.usuario;
      },
      entrar: async (datos: Entrada<typeof esquemaEntrar>) => {
        const res = await pedirJson<{ usuario: UsuarioSesion }>('/sesion', {
          method: 'POST',
          body: JSON.stringify(datos),
        });
        return res.usuario;
      },
      salir: () => pedirVacio('/sesion', { method: 'DELETE' }),
    },
    panel: {
      agenda: (rango: Entrada<typeof esquemaRangoCitas>) =>
        pedirJson<Agenda>(
          `/panel/agenda${crearConsulta({
            desde: rango.desde,
            hasta: rango.hasta,
            profesionalId: rango.profesionalId,
            estado: rango.estado,
          })}`,
        ),
      crearCita: (datos: Entrada<typeof esquemaCrearCita>) =>
        pedirJson<CitaPanel>('/panel/citas', { method: 'POST', body: JSON.stringify(datos) }),
      editarCita: (id: string, cambios: Entrada<typeof esquemaEditarCita>) =>
        pedirJson<CitaPanel>(`/panel/citas/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(cambios) }),
      clientes: (consulta: Entrada<typeof esquemaBuscarClientes>) =>
        pedirJson<PaginaClientes>(
          `/panel/clientes${crearConsulta({
            buscar: consulta.buscar,
            pagina: consulta.pagina !== undefined ? Number(consulta.pagina) : undefined,
          })}`,
        ),
      cliente: (id: string) => pedirJson<ClienteDetalle>(`/panel/clientes/${enc(id)}`),
      editarCliente: (id: string, datos: Entrada<typeof esquemaEditarCliente>) =>
        pedirJson<ClienteDetalle>(`/panel/clientes/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(datos) }),
      crearBloqueo: (datos: Entrada<typeof esquemaBloqueo>) =>
        pedirJson<Bloqueo>('/panel/bloqueos', { method: 'POST', body: JSON.stringify(datos) }),
      borrarBloqueo: (id: string) => pedirVacio(`/panel/bloqueos/${enc(id)}`, { method: 'DELETE' }),
      resumen: (rango: { desde: string; hasta: string }) =>
        pedirJson<Resumen>(`/panel/resumen${crearConsulta({ desde: rango.desde, hasta: rango.hasta })}`),
      servicios: () => pedirJson<ServicioPanel[]>('/panel/servicios'),
      profesionales: () => pedirJson<ProfesionalPanel[]>('/panel/profesionales'),
      negocio: () => pedirJson<NegocioCompleto>('/panel/negocio'),
    },
    admin: {
      crearServicio: (datos: Entrada<typeof esquemaServicio>) =>
        pedirJson<ServicioPanel>('/admin/servicios', { method: 'POST', body: JSON.stringify(datos) }),
      editarServicio: (id: string, datos: Entrada<typeof esquemaServicio>) =>
        pedirJson<ServicioPanel>(`/admin/servicios/${enc(id)}`, { method: 'PUT', body: JSON.stringify(datos) }),
      crearProfesional: (datos: Entrada<typeof esquemaProfesional>) =>
        pedirJson<ProfesionalPanel>('/admin/profesionales', { method: 'POST', body: JSON.stringify(datos) }),
      editarProfesional: (id: string, datos: Entrada<typeof esquemaProfesional>) =>
        pedirJson<ProfesionalPanel>(`/admin/profesionales/${enc(id)}`, { method: 'PUT', body: JSON.stringify(datos) }),
      guardarNegocio: (datos: Entrada<typeof esquemaNegocio>) =>
        pedirJson<NegocioCompleto>('/admin/negocio', { method: 'PUT', body: JSON.stringify(datos) }),
      usuarios: () => pedirJson<UsuarioPanel[]>('/admin/usuarios'),
      crearUsuario: (datos: Entrada<typeof esquemaCrearUsuario>) =>
        pedirJson<UsuarioPanel>('/admin/usuarios', { method: 'POST', body: JSON.stringify(datos) }),
      editarUsuario: (id: string, cambios: Entrada<typeof esquemaEditarUsuario>) =>
        pedirJson<UsuarioPanel>(`/admin/usuarios/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(cambios) }),
      auditoria: () => pedirJson<EntradaAuditoria[]>('/admin/auditoria'),
    },
  };
}
