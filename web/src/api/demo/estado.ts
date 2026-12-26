// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import {
  ACCIONES,
  camposConError,
  crearSemilla,
  esquemaNegocio,
  limitesDelDia,
  seSolapan,
} from '@agenda/compartido';
import type {
  Accion,
  AgendaProfesional,
  Bloqueo,
  CitaPanel,
  CitaPublica,
  EntradaAuditoria,
  EstadoCita,
  NegocioCompleto,
  ProfesionalPanel,
  Rol,
  ServicioPanel,
  UsuarioPanel,
  UsuarioSesion,
  Validado,
} from '@agenda/compartido';
import { z } from 'zod';
import { ErrorApi } from '../api.ts';

export const CLAVE_ALMACEN = 'agenda-demo-v1';
export const MAX_AUDITORIA = 200;
const VIGENCIA_SEMILLA_MS = 3 * 86_400_000;
const DURACION_SESION_MS = 7 * 86_400_000;
const RETARDO_DEFECTO_MS = 150;

const ACCIONES_VALIDAS = new Set<string>(ACCIONES);
const esquemaUuid = z.uuid('Identificador no válido');

export type AlmacenDemo = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface OpcionesApiDemo {
  almacen?: AlmacenDemo;
  ahora?: () => Date;
  retardoMs?: number;
  /**
   * Si es true, esta instancia guarda su propia cookie de sesión en memoria en lugar de compartirla
   * con otras pestañas del mismo almacenamiento (útil para simular navegadores independientes).
   */
  sesionAislada?: boolean;
}

export interface ClienteGuardado {
  id: string;
  nombre: string;
  telefono: string;
  correo: string | null;
  notas: string;
  creadoEn: string;
}

export interface CitaGuardada {
  id: string;
  folio: number;
  clienteId: string;
  nombreReserva: string;
  profesionalId: string;
  servicioId: string;
  inicio: string;
  fin: string;
  precioCentavos: number;
  estado: EstadoCita;
  origen: 'WEB' | 'PANEL';
  token: string;
  notas: string;
  notasInternas: string;
  creadaEn: string;
  canceladaEn: string | null;
}

/**
 * En la demo no hay servidor, así que las contraseñas (incluidas las de usuarios creados
 * desde el panel) se guardan en el almacenamiento del navegador y nunca se devuelven en la API.
 */
export interface UsuarioGuardado {
  id: string;
  correo: string;
  nombre: string;
  clave: string;
  rol: Rol;
  activo: boolean;
  profesionalId: string | null;
  creadoEn: string;
}

export interface SesionGuardada {
  token: string;
  usuarioId: string;
  expiraEn: string;
}

export interface EstadoDemo {
  version: 1;
  semillaCreadaEn: string;
  sesionActual: string | null;
  sesiones: SesionGuardada[];
  siguienteFolio: number;
  negocio: NegocioCompleto;
  servicios: ServicioPanel[];
  profesionales: ProfesionalPanel[];
  clientes: ClienteGuardado[];
  citas: CitaGuardada[];
  bloqueos: Bloqueo[];
  usuarios: UsuarioGuardado[];
  auditoria: EntradaAuditoria[];
}

export interface ControlSesion {
  token(): string | null;
  establecer(token: string | null): void;
}

export interface ContextoDemo {
  leer<T>(fn: (estado: EstadoDemo, ahora: Date, tokenSesion: string | null) => T): Promise<T>;
  mutar<T>(fn: (estado: EstadoDemo, ahora: Date, sesion: ControlSesion) => T): Promise<T>;
  reiniciar(): Promise<void>;
}

/** Crea una copia independiente para que mutar resultados nunca altere el estado guardado. */
export function clonar<T>(valor: T): T {
  return structuredClone(valor);
}

let contadorFallback = 0;

export function nuevoUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  contadorFallback += 1;
  const cola = `${Date.now().toString(16)}${contadorFallback.toString(16)}`.padStart(12, '0').slice(-12);
  return `00000000-0000-4000-8000-${cola}`;
}

export function nuevoToken(): string {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(24);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${nuevoUuid()}${nuevoUuid()}`.replaceAll('-', '');
}

export function validar<T extends z.ZodType>(esquema: T, datos: unknown): Validado<T> {
  const resultado = esquema.safeParse(datos);
  if (!resultado.success) {
    throw new ErrorApi('DATOS_NO_VALIDOS', 'Revisa los datos enviados', camposConError(resultado.error));
  }
  return resultado.data;
}

export function validarUuid(valor: string, nombre = 'id'): string {
  const resultado = esquemaUuid.safeParse(valor);
  if (!resultado.success) {
    throw new ErrorApi('DATOS_NO_VALIDOS', 'Revisa los datos enviados', { [nombre]: 'Identificador no válido' });
  }
  return resultado.data;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function esEstadoValido(valor: unknown): valor is EstadoDemo {
  if (!esObjeto(valor)) return false;
  if (valor.version !== 1) return false;
  if (typeof valor.semillaCreadaEn !== 'string' || Number.isNaN(Date.parse(valor.semillaCreadaEn))) return false;
  if (valor.sesionActual !== null && typeof valor.sesionActual !== 'string') return false;
  if (typeof valor.siguienteFolio !== 'number' || !Number.isInteger(valor.siguienteFolio) || valor.siguienteFolio < 1) {
    return false;
  }
  if (!esquemaNegocio.safeParse(valor.negocio).success) return false;

  const { sesiones, servicios, profesionales, clientes, citas, bloqueos, usuarios, auditoria } = valor;
  if (
    !Array.isArray(sesiones) ||
    !Array.isArray(servicios) ||
    !Array.isArray(profesionales) ||
    !Array.isArray(clientes) ||
    !Array.isArray(citas) ||
    !Array.isArray(bloqueos) ||
    !Array.isArray(usuarios) ||
    !Array.isArray(auditoria)
  ) {
    return false;
  }

  return (
    sesiones.every(
      (s) =>
        esObjeto(s) &&
        typeof s.token === 'string' &&
        typeof s.usuarioId === 'string' &&
        typeof s.expiraEn === 'string' &&
        !Number.isNaN(Date.parse(s.expiraEn)),
    ) &&
    servicios.every((s) => esObjeto(s) && typeof s.id === 'string' && typeof s.nombre === 'string') &&
    profesionales.every(
      (p) => esObjeto(p) && typeof p.id === 'string' && Array.isArray(p.servicioIds) && Array.isArray(p.horarios),
    ) &&
    clientes.every((c) => esObjeto(c) && typeof c.id === 'string' && typeof c.telefono === 'string') &&
    citas.every(
      (c) =>
        esObjeto(c) &&
        typeof c.id === 'string' &&
        typeof c.folio === 'number' &&
        typeof c.token === 'string' &&
        typeof c.notas === 'string' &&
        typeof c.notasInternas === 'string' &&
        typeof c.inicio === 'string' &&
        !Number.isNaN(Date.parse(c.inicio)) &&
        typeof c.fin === 'string' &&
        !Number.isNaN(Date.parse(c.fin)),
    ) &&
    bloqueos.every(
      (b) =>
        esObjeto(b) &&
        typeof b.id === 'string' &&
        typeof b.inicio === 'string' &&
        !Number.isNaN(Date.parse(b.inicio)) &&
        typeof b.fin === 'string' &&
        !Number.isNaN(Date.parse(b.fin)),
    ) &&
    usuarios.every(
      (u) =>
        esObjeto(u) &&
        typeof u.id === 'string' &&
        typeof u.correo === 'string' &&
        typeof u.clave === 'string' &&
        typeof u.creadoEn === 'string' &&
        !Number.isNaN(Date.parse(u.creadoEn)),
    ) &&
    auditoria.every(
      (a) =>
        esObjeto(a) &&
        typeof a.id === 'string' &&
        typeof a.accion === 'string' &&
        ACCIONES_VALIDAS.has(a.accion) &&
        typeof a.entidadId === 'string' &&
        typeof a.asunto === 'string',
    )
  );
}

function crearEstadoInicial(ahora: Date): EstadoDemo {
  const semilla = crearSemilla(ahora);
  const creadoDefecto = new Date(ahora.getTime() - 30 * 86_400_000).toISOString();

  const primeraCitaPorCliente = new Map<string, string>();
  for (const cita of semilla.citas) {
    const iso = cita.creadaEn.toISOString();
    const previa = primeraCitaPorCliente.get(cita.clienteId);
    if (!previa || iso < previa) primeraCitaPorCliente.set(cita.clienteId, iso);
  }

  const clientes: ClienteGuardado[] = semilla.clientes.map((c) => ({
    ...c,
    creadoEn: primeraCitaPorCliente.get(c.id) ?? creadoDefecto,
  }));

  const citas: CitaGuardada[] = semilla.citas.map((c, indice) => ({
    id: c.id,
    folio: indice + 1,
    clienteId: c.clienteId,
    nombreReserva: c.nombreReserva,
    profesionalId: c.profesionalId,
    servicioId: c.servicioId,
    inicio: c.inicio.toISOString(),
    fin: c.fin.toISOString(),
    precioCentavos: c.precioCentavos,
    estado: c.estado,
    origen: c.origen,
    token: `demo-cita-${String(indice + 1).padStart(4, '0')}`,
    notas: c.notas,
    notasInternas: '',
    creadaEn: c.creadaEn.toISOString(),
    canceladaEn: c.estado === 'CANCELADA' ? c.creadaEn.toISOString() : null,
  }));

  const bloqueos: Bloqueo[] = semilla.bloqueos.map((b) => ({
    id: b.id,
    profesionalId: b.profesionalId,
    inicio: b.inicio.toISOString(),
    fin: b.fin.toISOString(),
    motivo: b.motivo,
  }));

  const usuarios: UsuarioGuardado[] = semilla.usuarios.map((u) => ({
    id: u.id,
    correo: u.correo.toLowerCase(),
    nombre: u.nombre,
    clave: u.clave,
    rol: u.rol,
    activo: true,
    profesionalId: u.profesionalId,
    creadoEn: ahora.toISOString(),
  }));

  return {
    version: 1,
    semillaCreadaEn: ahora.toISOString(),
    sesionActual: null,
    sesiones: [],
    siguienteFolio: citas.length + 1,
    negocio: clonar(semilla.negocio),
    servicios: clonar(semilla.servicios),
    profesionales: clonar(semilla.profesionales),
    clientes,
    citas,
    bloqueos,
    usuarios,
    auditoria: [],
  };
}

function obtenerAlmacenPorDefecto(): AlmacenDemo | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // Algunos navegadores bloquean incluso leer la propiedad localStorage.
    return null;
  }
}

export function crearContexto(opciones?: OpcionesApiDemo): ContextoDemo {
  const ahoraFn = opciones?.ahora ?? (() => new Date());
  const retardoMs = opciones?.retardoMs ?? RETARDO_DEFECTO_MS;
  const almacen = opciones?.almacen ?? obtenerAlmacenPorDefecto();
  const sesionAislada = opciones?.sesionAislada ?? false;

  let memoria: EstadoDemo | null = null;
  let soloMemoria = false;
  let ultimoTextoAlmacen: string | null = null;
  let tokenAislado: string | null = null;

  const esperar = (): Promise<void> =>
    retardoMs > 0 ? new Promise((resolver) => setTimeout(resolver, retardoMs)) : Promise.resolve();

  const guardar = (siguiente: EstadoDemo): void => {
    const copia = clonar(siguiente);
    const serializado = JSON.stringify(copia);
    memoria = copia;
    if (!almacen) {
      soloMemoria = true;
      return;
    }
    try {
      // Escritura única para no dejar el estado a medias si falla el almacenamiento.
      almacen.setItem(CLAVE_ALMACEN, serializado);
      ultimoTextoAlmacen = serializado;
      soloMemoria = false;
    } catch {
      soloMemoria = true;
    }
  };

  const cargar = (ahora: Date): EstadoDemo => {
    let texto: string | null = null;
    let lecturaExitosa = false;

    if (almacen) {
      try {
        texto = almacen.getItem(CLAVE_ALMACEN);
        lecturaExitosa = true;
      } catch {
        lecturaExitosa = false;
      }
    }

    // Si una escritura previa falló por cuota llena, conserva la versión más nueva en memoria
    // salvo que otra pestaña haya escrito algo distinto en el almacenamiento.
    if (!lecturaExitosa || (soloMemoria && texto === ultimoTextoAlmacen)) {
      if (memoria && ahora.getTime() - Date.parse(memoria.semillaCreadaEn) <= VIGENCIA_SEMILLA_MS) {
        return clonar(memoria);
      }
      const nuevo = crearEstadoInicial(ahora);
      guardar(nuevo);
      return clonar(nuevo);
    }

    if (texto !== null) {
      try {
        const analizado: unknown = JSON.parse(texto);
        if (esEstadoValido(analizado) && ahora.getTime() - Date.parse(analizado.semillaCreadaEn) <= VIGENCIA_SEMILLA_MS) {
          memoria = clonar(analizado);
          ultimoTextoAlmacen = texto;
          soloMemoria = false;
          return clonar(analizado);
        }
      } catch {
        // Estado dañado: se regenera abajo con datos limpios.
      }
    }

    const regenerado = crearEstadoInicial(ahora);
    guardar(regenerado);
    return clonar(regenerado);
  };

  return {
    async leer<T>(fn: (estado: EstadoDemo, ahora: Date, tokenSesion: string | null) => T): Promise<T> {
      await esperar();
      const ahora = ahoraFn();
      const estado = cargar(ahora);
      const token = sesionAislada ? tokenAislado : estado.sesionActual;
      return clonar(fn(estado, ahora, token));
    },

    async mutar<T>(fn: (estado: EstadoDemo, ahora: Date, sesion: ControlSesion) => T): Promise<T> {
      await esperar();
      const ahora = ahoraFn();
      const borrador = cargar(ahora);
      let pendienteAislado = tokenAislado;
      const control: ControlSesion = {
        token: () => (sesionAislada ? pendienteAislado : borrador.sesionActual),
        establecer: (nuevo) => {
          if (sesionAislada) {
            pendienteAislado = nuevo;
          } else {
            borrador.sesionActual = nuevo;
          }
        },
      };
      const resultado = fn(borrador, ahora, control);
      guardar(borrador);
      if (sesionAislada) {
        tokenAislado = pendienteAislado;
      }
      return clonar(resultado);
    },

    async reiniciar(): Promise<void> {
      await esperar();
      const ahora = ahoraFn();
      tokenAislado = null;
      if (almacen) {
        try {
          almacen.removeItem(CLAVE_ALMACEN);
          ultimoTextoAlmacen = null;
        } catch {
          soloMemoria = true;
        }
      }
      const nuevo = crearEstadoInicial(ahora);
      guardar(nuevo);
    },
  };
}

export function crearSesionGuardada(usuarioId: string, ahora: Date): SesionGuardada {
  return {
    token: nuevoToken(),
    usuarioId,
    expiraEn: new Date(ahora.getTime() + DURACION_SESION_MS).toISOString(),
  };
}

export function obtenerUsuarioDeSesion(
  estado: EstadoDemo,
  ahora: Date,
  tokenSesion: string | null,
): UsuarioGuardado | null {
  if (!tokenSesion) return null;
  const sesion = estado.sesiones.find((s) => s.token === tokenSesion);
  if (!sesion || Date.parse(sesion.expiraEn) <= ahora.getTime()) return null;
  const usuario = estado.usuarios.find((u) => u.id === sesion.usuarioId && u.activo);
  return usuario ?? null;
}

export function cerrarSesionesDeUsuario(estado: EstadoDemo, usuarioId: string): void {
  estado.sesiones = estado.sesiones.filter((s) => s.usuarioId !== usuarioId);
  if (estado.sesionActual && !estado.sesiones.some((s) => s.token === estado.sesionActual)) {
    estado.sesionActual = null;
  }
}

export function registrarAuditoria(
  estado: EstadoDemo,
  entrada: {
    fecha: Date;
    usuario: UsuarioGuardado | null;
    accion: Accion;
    entidadId: string;
    asunto: string;
  },
): void {
  const registro: EntradaAuditoria = {
    id: nuevoUuid(),
    fecha: entrada.fecha.toISOString(),
    usuario: entrada.usuario ? entrada.usuario.nombre : null,
    accion: entrada.accion,
    entidadId: entrada.entidadId,
    asunto: entrada.asunto,
  };
  estado.auditoria.unshift(registro);
  if (estado.auditoria.length > MAX_AUDITORIA) {
    estado.auditoria.length = MAX_AUDITORIA;
  }
}

export function requerirSesion(estado: EstadoDemo, ahora: Date, tokenSesion: string | null): UsuarioGuardado {
  const usuario = obtenerUsuarioDeSesion(estado, ahora, tokenSesion);
  if (!usuario) {
    throw new ErrorApi('SIN_SESION', 'Inicia sesión para continuar');
  }
  return usuario;
}

export function requerirAdmin(estado: EstadoDemo, ahora: Date, tokenSesion: string | null): UsuarioGuardado {
  const usuario = requerirSesion(estado, ahora, tokenSesion);
  if (usuario.rol !== 'ADMIN') {
    throw new ErrorApi('SIN_PERMISO', 'Solo un administrador puede realizar esta acción');
  }
  return usuario;
}

export function aUsuarioSesion(usuario: UsuarioGuardado): UsuarioSesion {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    correo: usuario.correo,
    rol: usuario.rol,
    profesionalId: usuario.profesionalId,
  };
}

export function aUsuarioPanel(usuario: UsuarioGuardado): UsuarioPanel {
  return {
    ...aUsuarioSesion(usuario),
    activo: usuario.activo,
  };
}

export function esModificable(estado: EstadoDemo, cita: CitaGuardada, ahora: Date): boolean {
  if (cita.estado !== 'CONFIRMADA') return false;
  return Date.parse(cita.inicio) - ahora.getTime() >= estado.negocio.horasCancelacion * 3_600_000;
}

export function aCitaPublica(estado: EstadoDemo, cita: CitaGuardada, ahora: Date): CitaPublica {
  const servicio = estado.servicios.find((s) => s.id === cita.servicioId);
  const profesional = estado.profesionales.find((p) => p.id === cita.profesionalId);
  const duracionMin = servicio?.duracionMin ?? Math.round((Date.parse(cita.fin) - Date.parse(cita.inicio)) / 60_000);

  return {
    folio: cita.folio,
    estado: cita.estado,
    inicio: cita.inicio,
    fin: cita.fin,
    precioCentavos: cita.precioCentavos,
    servicio: {
      id: cita.servicioId,
      nombre: servicio?.nombre ?? 'Servicio',
      duracionMin,
    },
    profesional: {
      id: cita.profesionalId,
      nombre: profesional?.nombre ?? 'Profesional',
      color: profesional?.color ?? '#666666',
    },
    nombre: cita.nombreReserva,
    notas: cita.notas,
    modificable: esModificable(estado, cita, ahora),
  };
}

export function aCitaPanel(estado: EstadoDemo, cita: CitaGuardada): CitaPanel {
  const servicio = estado.servicios.find((s) => s.id === cita.servicioId);
  const profesional = estado.profesionales.find((p) => p.id === cita.profesionalId);
  const cliente = estado.clientes.find((c) => c.id === cita.clienteId);
  const duracionMin = servicio?.duracionMin ?? Math.round((Date.parse(cita.fin) - Date.parse(cita.inicio)) / 60_000);

  return {
    id: cita.id,
    folio: cita.folio,
    estado: cita.estado,
    origen: cita.origen,
    nombreReserva: cita.nombreReserva,
    inicio: cita.inicio,
    fin: cita.fin,
    precioCentavos: cita.precioCentavos,
    notas: cita.notas,
    notasInternas: cita.notasInternas,
    creadaEn: cita.creadaEn,
    servicio: {
      id: cita.servicioId,
      nombre: servicio?.nombre ?? 'Servicio',
      duracionMin,
    },
    profesional: {
      id: cita.profesionalId,
      nombre: profesional?.nombre ?? 'Profesional',
      color: profesional?.color ?? '#666666',
    },
    cliente: {
      id: cita.clienteId,
      nombre: cliente?.nombre ?? cita.nombreReserva,
      telefono: cliente?.telefono ?? '',
      correo: cliente?.correo ?? null,
    },
  };
}

export function agendaDeProfesional(
  estado: EstadoDemo,
  profesional: ProfesionalPanel,
  excluirCitaId?: string,
): AgendaProfesional {
  const citasOcupadas = estado.citas
    .filter((c) => c.id !== excluirCitaId && c.profesionalId === profesional.id && c.estado !== 'CANCELADA')
    .map((c) => ({ inicio: new Date(c.inicio), fin: new Date(c.fin) }));
  const bloqueosPropios = estado.bloqueos
    .filter((b) => b.profesionalId === profesional.id)
    .map((b) => ({ inicio: new Date(b.inicio), fin: new Date(b.fin) }));

  return {
    id: profesional.id,
    horarios: profesional.horarios,
    ocupado: [...citasOcupadas, ...bloqueosPropios],
  };
}

export function obtenerCierres(estado: EstadoDemo): { inicio: Date; fin: Date }[] {
  return estado.bloqueos
    .filter((b) => b.profesionalId === null)
    .map((b) => ({ inicio: new Date(b.inicio), fin: new Date(b.fin) }));
}

export function contarCitasPorDia(estado: EstadoDemo, fecha: string, excluirCitaId?: string): Map<string, number> {
  const rangoDia = limitesDelDia(fecha, estado.negocio.zonaHoraria);
  const conteo = new Map<string, number>();
  for (const cita of estado.citas) {
    if (cita.id === excluirCitaId || cita.estado === 'CANCELADA') continue;
    if (!seSolapan({ inicio: new Date(cita.inicio), fin: new Date(cita.fin) }, rangoDia)) continue;
    conteo.set(cita.profesionalId, (conteo.get(cita.profesionalId) ?? 0) + 1);
  }
  return conteo;
}

/** Busca el cliente por teléfono normalizado; si ya existe no lo modifica para no sobreescribir datos. */
export function obtenerOCrearCliente(
  estado: EstadoDemo,
  datos: { nombre: string; telefono: string; correo?: string },
  ahora: Date,
): ClienteGuardado {
  const existente = estado.clientes.find((c) => c.telefono === datos.telefono);
  if (existente) return existente;

  const nuevo: ClienteGuardado = {
    id: nuevoUuid(),
    nombre: datos.nombre,
    telefono: datos.telefono,
    correo: datos.correo ?? null,
    notas: '',
    creadoEn: ahora.toISOString(),
  };
  estado.clientes.push(nuevo);
  return nuevo;
}
