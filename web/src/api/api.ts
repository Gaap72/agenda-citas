// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/**
 * Todo lo que la interfaz puede pedir. Hay dos implementaciones intercambiables:
 * `http.ts` habla con el servidor y `demo/` guarda los datos en el navegador.
 */
import type {
  Agenda, Bloqueo, CitaPanel, CitaPublica, ClienteDetalle, CodigoError, Disponibilidad, Entrada, EntradaAuditoria, NegocioCompleto,
  NegocioPublico, PaginaClientes, ProfesionalPanel, ReservaCreada, Resumen, ServicioPanel, ServicioPublico, UsuarioPanel, UsuarioSesion,
  esquemaBloqueo, esquemaBuscarClientes, esquemaCrearCita, esquemaCrearUsuario, esquemaDisponibilidad, esquemaDisponibilidadCambio, esquemaEditarCita, esquemaEditarCliente,
  esquemaEditarUsuario, esquemaEntrar, esquemaNegocio, esquemaProfesional, esquemaRangoCitas, esquemaReprogramar, esquemaReservar, esquemaServicio,
} from '@agenda/compartido';

/** Fallo que la interfaz sabe mostrar. `campos` usa rutas como «cliente.telefono». */
export class ErrorApi extends Error {
  readonly codigo: CodigoError | 'SIN_CONEXION';
  readonly campos: Record<string, string>;
  constructor(codigo: CodigoError | 'SIN_CONEXION', mensaje: string, campos: Record<string, string> = {}) {
    super(mensaje);
    this.name = 'ErrorApi';
    this.codigo = codigo;
    this.campos = campos;
  }
}

export interface Api {
  publico: {
    negocio(): Promise<NegocioPublico>;
    servicios(): Promise<ServicioPublico[]>;
    disponibilidad(consulta: Entrada<typeof esquemaDisponibilidad>): Promise<Disponibilidad>;
    reservar(datos: Entrada<typeof esquemaReservar>): Promise<ReservaCreada>;
    cita(token: string): Promise<CitaPublica>;
    /** Huecos para cambiar de hora esa cita. Funciona aunque el servicio ya no se ofrezca. */
    disponibilidadCambio(token: string, consulta: Entrada<typeof esquemaDisponibilidadCambio>): Promise<Disponibilidad>;
    cancelar(token: string): Promise<CitaPublica>;
    reprogramar(token: string, datos: Entrada<typeof esquemaReprogramar>): Promise<CitaPublica>;
    /** Contenido del archivo .ics para añadir la cita al calendario. */
    calendario(token: string): Promise<string>;
  };
  sesion: {
    /** null si no hay sesión. */
    actual(): Promise<UsuarioSesion | null>;
    entrar(datos: Entrada<typeof esquemaEntrar>): Promise<UsuarioSesion>;
    salir(): Promise<void>;
  };
  panel: {
    agenda(rango: Entrada<typeof esquemaRangoCitas>): Promise<Agenda>;
    crearCita(datos: Entrada<typeof esquemaCrearCita>): Promise<CitaPanel>;
    editarCita(id: string, cambios: Entrada<typeof esquemaEditarCita>): Promise<CitaPanel>;
    clientes(consulta: Entrada<typeof esquemaBuscarClientes>): Promise<PaginaClientes>;
    cliente(id: string): Promise<ClienteDetalle>;
    editarCliente(id: string, datos: Entrada<typeof esquemaEditarCliente>): Promise<ClienteDetalle>;
    crearBloqueo(datos: Entrada<typeof esquemaBloqueo>): Promise<Bloqueo>;
    borrarBloqueo(id: string): Promise<void>;
    resumen(rango: { desde: string; hasta: string }): Promise<Resumen>;
    /** El personal puede leer servicios y profesionales; solo ADMIN los cambia. */
    servicios(): Promise<ServicioPanel[]>;
    profesionales(): Promise<ProfesionalPanel[]>;
    negocio(): Promise<NegocioCompleto>;
  };
  /** Solo ADMIN. */
  admin: {
    crearServicio(datos: Entrada<typeof esquemaServicio>): Promise<ServicioPanel>;
    editarServicio(id: string, datos: Entrada<typeof esquemaServicio>): Promise<ServicioPanel>;
    crearProfesional(datos: Entrada<typeof esquemaProfesional>): Promise<ProfesionalPanel>;
    editarProfesional(id: string, datos: Entrada<typeof esquemaProfesional>): Promise<ProfesionalPanel>;
    guardarNegocio(datos: Entrada<typeof esquemaNegocio>): Promise<NegocioCompleto>;
    usuarios(): Promise<UsuarioPanel[]>;
    crearUsuario(datos: Entrada<typeof esquemaCrearUsuario>): Promise<UsuarioPanel>;
    editarUsuario(id: string, cambios: Entrada<typeof esquemaEditarUsuario>): Promise<UsuarioPanel>;
    auditoria(): Promise<EntradaAuditoria[]>;
  };
}
