// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/**
 * Contrato de la API: lo que se envía (esquemas de Zod) y lo que se recibe (tipos).
 * El servidor valida con estos esquemas, la web valida los formularios con los mismos y la demo del
 * navegador implementa la misma interfaz, así que no se pueden separar sin que falle la compilación.
 */
import { z } from 'zod';
import es from 'zod/v4/locales/es.js';
import { esFechaLocal, esZonaValida } from './fechas.ts';
import { normalizarTelefono } from './telefono.ts';

// Los mensajes que no se escriben a mano también salen en español.
z.config(es());

// ---------- Piezas ----------

const id = z.uuid('Identificador no válido');
/** PostgreSQL no admite el carácter nulo y los demás de control solo sirven para ensuciar (salvo el salto de línea). */
// oxlint-disable-next-line no-control-regex -- justo se buscan caracteres de control
const limpio = z.string().regex(/^[^\u0000-\u0009\u000b-\u001f\u007f]*$/, 'Hay caracteres que no se admiten').trim();
const texto = (min: number, max: number, nombre: string) =>
  limpio
    .min(min, min === 1 ? `Escribe ${nombre}` : `Escribe ${nombre} (mínimo ${min} caracteres)`)
    .max(max, `Máximo ${max} caracteres`);
const notas = limpio.max(500, 'Máximo 500 caracteres');
const instante = z.iso
  .datetime({ offset: true, error: 'Fecha y hora no válidas' })
  .refine((v) => /^(19|20)\d\d-/.test(v), 'Fecha y hora no válidas');
export const esquemaFecha = z
  .string()
  .refine((v) => esFechaLocal(v) && /^(19|20)\d\d-/.test(v), 'Fecha no válida (AAAA-MM-DD)');
export const esquemaTelefono = z
  .string()
  .transform((valor, ctx) => {
    const normal = normalizarTelefono(valor);
    if (normal) return normal;
    ctx.addIssue({ code: 'custom', message: 'Escribe un teléfono de 10 dígitos' });
    return z.NEVER;
  });
/** Vacío equivale a no darlo. */
const correoOpcional = z
  .union([z.literal(''), z.email('Correo no válido').max(200)])
  .optional()
  .transform((v) => (v ? v.toLowerCase() : undefined));
const correo = z.email('Correo no válido').max(200).transform((v) => v.toLowerCase());
const clave = z.string().min(10, 'La contraseña necesita al menos 10 caracteres').max(200);

export const ESTADOS = ['CONFIRMADA', 'ATENDIDA', 'NO_ASISTIO', 'CANCELADA'] as const;
export type EstadoCita = (typeof ESTADOS)[number];
export const ROLES = ['ADMIN', 'EMPLEADO'] as const;
export type Rol = (typeof ROLES)[number];

/** Citas futuras confirmadas que puede tener un teléfono reservando en línea. El panel no tiene límite. */
export const MAX_CITAS_ACTIVAS = 3;

/** Cambios de estado permitidos en el panel. Una cita cancelada no se reactiva: se crea otra. */
export const TRANSICIONES: Readonly<Record<EstadoCita, readonly EstadoCita[]>> = {
  CONFIRMADA: ['ATENDIDA', 'NO_ASISTIO', 'CANCELADA'],
  ATENDIDA: ['CONFIRMADA', 'NO_ASISTIO'],
  NO_ASISTIO: ['CONFIRMADA', 'ATENDIDA'],
  CANCELADA: [],
};

// ---------- Entradas públicas ----------

export const esquemaCliente = z.object({
  nombre: texto(2, 80, 'tu nombre'),
  telefono: esquemaTelefono,
  correo: correoOpcional,
});

const semana = { desde: esquemaFecha, dias: z.coerce.number().int().min(1).max(14).default(7) };
export const esquemaDisponibilidad = z.object({ servicioId: id, profesionalId: id.optional(), ...semana });
/** Huecos para cambiar de hora una cita: su propio horario no cuenta como ocupado. */
export const esquemaDisponibilidadCambio = z.object({ profesionalId: id.optional(), ...semana });

export const esquemaReservar = z.object({
  servicioId: id,
  /** null = «cualquier profesional». */
  profesionalId: id.nullable(),
  inicio: instante,
  cliente: esquemaCliente,
  notas: notas.default(''),
});

export const esquemaReprogramar = z.object({ inicio: instante, profesionalId: id.nullable() });

// ---------- Entradas del panel ----------

export const esquemaEntrar = z.object({ correo, clave: z.string().min(1, 'Escribe tu contraseña').max(200) });

export const esquemaRangoCitas = z
  .object({ desde: esquemaFecha, hasta: esquemaFecha, profesionalId: id.optional(), estado: z.enum(ESTADOS).optional() })
  .refine((r) => r.desde <= r.hasta, { path: ['hasta'], message: 'Debe ser igual o posterior a la fecha inicial' })
  .refine((r) => Date.parse(r.hasta) - Date.parse(r.desde) <= 62 * 86_400_000, {
    path: ['hasta'],
    message: 'Máximo 62 días',
  });

/** El panel puede reservar fuera de horario y sin antelación, pero nunca encima de otra cita. */
export const esquemaCrearCita = z.object({
  servicioId: id,
  profesionalId: id,
  inicio: instante,
  cliente: esquemaCliente,
  notasInternas: notas.default(''),
});

export const esquemaEditarCita = z
  .object({ estado: z.enum(ESTADOS), inicio: instante, profesionalId: id, notasInternas: notas })
  .partial()
  .refine((c) => Object.keys(c).length > 0, 'No hay cambios');

export const esquemaBuscarClientes = z.object({
  buscar: limpio.max(80).default(''),
  pagina: z.coerce.number().int().min(1).default(1),
});

export const esquemaEditarCliente = z.object({ nombre: texto(2, 80, 'el nombre'), correo: correoOpcional, notas });

export const esquemaBloqueo = z
  .object({ profesionalId: id.nullable(), inicio: instante, fin: instante, motivo: limpio.max(120).default('') })
  .refine((b) => Date.parse(b.fin) > Date.parse(b.inicio), { path: ['fin'], message: 'Debe terminar después de empezar' })
  .refine((b) => Date.parse(b.fin) - Date.parse(b.inicio) <= 60 * 86_400_000, { path: ['fin'], message: 'Máximo 60 días' });

export const esquemaServicio = z.object({
  nombre: texto(2, 80, 'el nombre'),
  descripcion: limpio.max(300).default(''),
  duracionMin: z.number().int().min(5, 'Mínimo 5 minutos').max(600, 'Máximo 600 minutos'),
  precioCentavos: z.number().int().min(0, 'No puede ser negativo').max(100_000_000),
  activo: z.boolean().default(true),
  orden: z.number().int().min(0).max(999).default(0),
});

const tramo = z
  .object({ diaSemana: z.number().int().min(1).max(7), inicioMin: z.number().int().min(0).max(1439), finMin: z.number().int().min(1).max(1440) })
  .refine((t) => t.finMin > t.inicioMin, { path: ['finMin'], message: 'Debe terminar después de empezar' });

export const esquemaProfesional = z.object({
  nombre: texto(2, 80, 'el nombre'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Color no válido'),
  activo: z.boolean().default(true),
  orden: z.number().int().min(0).max(999).default(0),
  servicioIds: z.array(id).max(100),
  horarios: z
    .array(tramo)
    .max(42)
    .refine(
      (ts) => ts.every((a, i) => ts.every((b, j) => i >= j || a.diaSemana !== b.diaSemana || a.finMin <= b.inicioMin || b.finMin <= a.inicioMin)),
      'Hay horarios que se pisan el mismo día',
    ),
});

export const esquemaNegocio = z.object({
  nombre: texto(2, 80, 'el nombre'),
  direccion: limpio.max(200),
  telefono: esquemaTelefono,
  zonaHoraria: z.string().refine(esZonaValida, 'Zona horaria no válida'),
  intervaloMin: z.number().int().min(5).max(120),
  antelacionMinimaMin: z.number().int().min(0).max(10_080),
  diasMaximos: z.number().int().min(1).max(365),
  horasCancelacion: z.number().int().min(0).max(168),
});

export const esquemaCrearUsuario = z.object({
  correo,
  nombre: texto(2, 80, 'el nombre'),
  clave,
  rol: z.enum(ROLES),
  profesionalId: id.nullable(),
});

export const esquemaEditarUsuario = z
  .object({ nombre: texto(2, 80, 'el nombre'), clave, rol: z.enum(ROLES), activo: z.boolean(), profesionalId: id.nullable() })
  .partial()
  .refine((c) => Object.keys(c).length > 0, 'No hay cambios');

/** Lo que se escribe en un formulario (antes de validar) y lo que queda después. */
export type Entrada<T extends z.ZodType> = z.input<T>;
export type Validado<T extends z.ZodType> = z.output<T>;

// ---------- Salidas ----------

export interface NegocioPublico {
  nombre: string;
  direccion: string;
  telefono: string;
  zonaHoraria: string;
  diasMaximos: number;
  horasCancelacion: number;
  /** Instalación de demostración: los datos son ficticios y se renuevan solos. */
  modoDemo: boolean;
}

export interface NegocioCompleto extends Omit<NegocioPublico, 'modoDemo'> {
  intervaloMin: number;
  antelacionMinimaMin: number;
}

export interface ProfesionalBreve {
  id: string;
  nombre: string;
  color: string;
}

export interface ServicioPublico {
  id: string;
  nombre: string;
  descripcion: string;
  duracionMin: number;
  precioCentavos: number;
  profesionales: ProfesionalBreve[];
}

export interface Disponibilidad {
  dias: { fecha: string; huecos: { inicio: string; profesionalIds: string[] }[] }[];
}

/** Lo que ve el cliente desde su enlace: sin datos de otros ni notas internas. */
export interface CitaPublica {
  folio: number;
  estado: EstadoCita;
  inicio: string;
  fin: string;
  precioCentavos: number;
  servicio: { id: string; nombre: string; duracionMin: number };
  profesional: ProfesionalBreve;
  /** El nombre que se escribió al reservar, nunca el del cliente registrado con ese teléfono. */
  nombre: string;
  notas: string;
  /** Si todavía está a tiempo de cancelar o cambiar la cita. */
  modificable: boolean;
}

export interface ReservaCreada {
  /** Solo se entrega aquí: en la base se guarda su hash. */
  token: string;
  cita: CitaPublica;
}

export interface UsuarioSesion {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  profesionalId: string | null;
}

export interface CitaPanel {
  id: string;
  folio: number;
  estado: EstadoCita;
  origen: 'WEB' | 'PANEL';
  /** Nombre escrito al reservar: puede no coincidir con el del cliente registrado. */
  nombreReserva: string;
  inicio: string;
  fin: string;
  precioCentavos: number;
  /** Lo que escribió el cliente. Solo lectura. */
  notas: string;
  /** Solo para el personal. */
  notasInternas: string;
  creadaEn: string;
  servicio: { id: string; nombre: string; duracionMin: number };
  profesional: ProfesionalBreve;
  cliente: { id: string; nombre: string; telefono: string; correo: string | null };
}

export interface Bloqueo {
  id: string;
  profesionalId: string | null;
  inicio: string;
  fin: string;
  motivo: string;
}

/** Todo lo que necesita la vista de agenda en una sola petición. */
export interface Agenda {
  citas: CitaPanel[];
  bloqueos: Bloqueo[];
}

export interface ClienteResumen {
  id: string;
  nombre: string;
  telefono: string;
  correo: string | null;
  totalCitas: number;
  ultimaCita: string | null;
}

export interface PaginaClientes {
  /** Por nombre, en orden alfabético. */
  clientes: ClienteResumen[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface ClienteDetalle {
  id: string;
  nombre: string;
  telefono: string;
  correo: string | null;
  notas: string;
  creadoEn: string;
  citas: CitaPanel[];
}

export interface Resumen {
  desde: string;
  hasta: string;
  citas: Record<EstadoCita, number>;
  /** Suma de las citas atendidas. */
  ingresosCentavos: number;
  /** Suma de las confirmadas que aún no se atienden. */
  porCobrarCentavos: number;
  /**
   * Minutos con cita entre minutos de horario disponible (0 a 1), o null si no hay horario. Cuenta a los
   * profesionales activos y a los inactivos que tuvieron citas en el periodo.
   */
  ocupacion: number | null;
  /** NO_ASISTIO entre ATENDIDA + NO_ASISTIO (0 a 1), o null si no hay datos. */
  tasaAusencias: number | null;
  porDia: { fecha: string; citas: number }[];
  /** De más a menos citas; con empate, por nombre. */
  porServicio: { servicioId: string; nombre: string; citas: number; ingresosCentavos: number }[];
}

export interface ServicioPanel extends Omit<ServicioPublico, 'profesionales'> {
  activo: boolean;
  orden: number;
}

export interface ProfesionalPanel extends ProfesionalBreve {
  activo: boolean;
  orden: number;
  servicioIds: string[];
  horarios: { diaSemana: number; inicioMin: number; finMin: number }[];
}

export interface UsuarioPanel extends UsuarioSesion {
  activo: boolean;
}

export interface EntradaAuditoria {
  id: string;
  fecha: string;
  /** null = lo hizo el cliente desde su enlace. */
  usuario: string | null;
  accion: Accion;
  entidadId: string;
  /** Con qué reconocerlo: «cita #12», «Corte de cabello», «Paola Canché»… Sin teléfonos ni correos. */
  asunto: string;
}

// ---------- Auditoría ----------

/** Todo lo que se registra. La web tiene una frase para cada acción. */
export const ACCIONES = [
  'CITA_CREADA',
  'CITA_REPROGRAMADA',
  'CITA_CANCELADA',
  'CITA_ATENDIDA',
  'CITA_NO_ASISTIO',
  'CITA_REABIERTA',
  'CITA_ANOTADA',
  'CLIENTE_EDITADO',
  'BLOQUEO_CREADO',
  'BLOQUEO_BORRADO',
  'SERVICIO_CREADO',
  'SERVICIO_EDITADO',
  'PROFESIONAL_CREADO',
  'PROFESIONAL_EDITADO',
  'NEGOCIO_EDITADO',
  'USUARIO_CREADO',
  'USUARIO_EDITADO',
] as const;
export type Accion = (typeof ACCIONES)[number];

// ---------- Errores ----------

export const CODIGOS_ERROR = [
  'DATOS_NO_VALIDOS',
  'SIN_SESION',
  'CREDENCIALES',
  'SIN_PERMISO',
  'NO_ENCONTRADO',
  'HUECO_OCUPADO',
  'FUERA_DE_PLAZO',
  'CAMBIO_NO_PERMITIDO',
  'YA_EXISTE',
  'LIMITE_RESERVAS',
  'EN_USO',
  'DEMASIADOS_INTENTOS',
  'ERROR_INTERNO',
] as const;
export type CodigoError = (typeof CODIGOS_ERROR)[number];

export interface CuerpoError {
  error: { codigo: CodigoError; mensaje: string; campos?: Record<string, string> };
}

/** Convierte los fallos de Zod en { «cliente.telefono»: «Escribe un teléfono…» } (el primero de cada campo). */
export function camposConError(error: z.ZodError): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const fallo of error.issues) campos[fallo.path.join('.') || '_'] ??= fallo.message;
  return campos;
}
