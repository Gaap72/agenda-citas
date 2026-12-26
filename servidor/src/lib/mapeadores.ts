// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { ACCIONES } from '@agenda/compartido';
import type {
  Accion,
  Bloqueo as BloqueoDto,
  CitaPanel,
  CitaPublica,
  EntradaAuditoria,
  NegocioCompleto,
  NegocioPublico,
  ProfesionalBreve,
  ProfesionalPanel,
  ServicioPanel,
  ServicioPublico,
  UsuarioPanel,
  UsuarioSesion,
} from '@agenda/compartido';
import type {
  Bloqueo,
  Cita,
  Cliente,
  Horario,
  Negocio,
  Profesional,
  Servicio,
  Usuario,
} from '../generado/prisma/client.ts';

const ACCIONES_VALIDAS = new Set<string>(ACCIONES);

function esAccion(valor: string): valor is Accion {
  return ACCIONES_VALIDAS.has(valor);
}

export function mapNegocioPublico(n: Negocio, modoDemo: boolean): NegocioPublico {
  return {
    nombre: n.nombre,
    direccion: n.direccion,
    telefono: n.telefono,
    zonaHoraria: n.zonaHoraria,
    diasMaximos: n.diasMaximos,
    horasCancelacion: n.horasCancelacion,
    modoDemo,
  };
}

export function mapNegocioCompleto(n: Negocio): NegocioCompleto {
  return {
    nombre: n.nombre,
    direccion: n.direccion,
    telefono: n.telefono,
    zonaHoraria: n.zonaHoraria,
    diasMaximos: n.diasMaximos,
    horasCancelacion: n.horasCancelacion,
    intervaloMin: n.intervaloMin,
    antelacionMinimaMin: n.antelacionMinimaMin,
  };
}

export function mapProfesionalBreve(p: Pick<Profesional, 'id' | 'nombre' | 'color'>): ProfesionalBreve {
  return {
    id: p.id,
    nombre: p.nombre,
    color: p.color,
  };
}

export function mapServicioPublico(
  s: Servicio,
  profesionales: readonly Pick<Profesional, 'id' | 'nombre' | 'color'>[],
): ServicioPublico {
  return {
    id: s.id,
    nombre: s.nombre,
    descripcion: s.descripcion,
    duracionMin: s.duracionMin,
    precioCentavos: s.precioCentavos,
    profesionales: profesionales.map(mapProfesionalBreve),
  };
}

export function mapServicioPanel(s: Servicio): ServicioPanel {
  return {
    id: s.id,
    nombre: s.nombre,
    descripcion: s.descripcion,
    duracionMin: s.duracionMin,
    precioCentavos: s.precioCentavos,
    activo: s.activo,
    orden: s.orden,
  };
}

export function mapProfesionalPanel(
  p: Profesional,
  servicioIds: string[],
  horarios: readonly Pick<Horario, 'diaSemana' | 'inicioMin' | 'finMin'>[],
): ProfesionalPanel {
  return {
    id: p.id,
    nombre: p.nombre,
    color: p.color,
    activo: p.activo,
    orden: p.orden,
    servicioIds,
    horarios: horarios.map((h) => ({
      diaSemana: h.diaSemana,
      inicioMin: h.inicioMin,
      finMin: h.finMin,
    })),
  };
}

export function esModificableEnLinea(cita: Pick<Cita, 'estado' | 'inicio'>, horasCancelacion: number, ahora: Date): boolean {
  if (cita.estado !== 'CONFIRMADA') return false;
  return cita.inicio.getTime() - ahora.getTime() >= horasCancelacion * 3_600_000;
}

export function mapCitaPublica(
  cita: Cita & {
    servicio: Pick<Servicio, 'id' | 'nombre' | 'duracionMin'>;
    profesional: Pick<Profesional, 'id' | 'nombre' | 'color'>;
  },
  horasCancelacion: number,
  ahora: Date,
): CitaPublica {
  return {
    folio: cita.folio,
    estado: cita.estado,
    inicio: cita.inicio.toISOString(),
    fin: cita.fin.toISOString(),
    precioCentavos: cita.precioCentavos,
    servicio: {
      id: cita.servicio.id,
      nombre: cita.servicio.nombre,
      duracionMin: cita.servicio.duracionMin,
    },
    profesional: mapProfesionalBreve(cita.profesional),
    nombre: cita.nombreReserva,
    notas: cita.notas,
    modificable: esModificableEnLinea(cita, horasCancelacion, ahora),
  };
}

export function mapCitaPanel(
  cita: Cita & {
    servicio: Pick<Servicio, 'id' | 'nombre' | 'duracionMin'>;
    profesional: Pick<Profesional, 'id' | 'nombre' | 'color'>;
    cliente: Pick<Cliente, 'id' | 'nombre' | 'telefono' | 'correo'>;
  },
): CitaPanel {
  return {
    id: cita.id,
    folio: cita.folio,
    estado: cita.estado,
    origen: cita.origen,
    nombreReserva: cita.nombreReserva,
    inicio: cita.inicio.toISOString(),
    fin: cita.fin.toISOString(),
    precioCentavos: cita.precioCentavos,
    notas: cita.notas,
    notasInternas: cita.notasInternas,
    creadaEn: cita.creadaEn.toISOString(),
    servicio: {
      id: cita.servicio.id,
      nombre: cita.servicio.nombre,
      duracionMin: cita.servicio.duracionMin,
    },
    profesional: mapProfesionalBreve(cita.profesional),
    cliente: {
      id: cita.cliente.id,
      nombre: cita.cliente.nombre,
      telefono: cita.cliente.telefono,
      correo: cita.cliente.correo,
    },
  };
}

export function mapBloqueo(b: Bloqueo): BloqueoDto {
  return {
    id: b.id,
    profesionalId: b.profesionalId,
    inicio: b.inicio.toISOString(),
    fin: b.fin.toISOString(),
    motivo: b.motivo,
  };
}

export function mapUsuarioSesion(u: Pick<Usuario, 'id' | 'nombre' | 'correo' | 'rol' | 'profesionalId'>): UsuarioSesion {
  return {
    id: u.id,
    nombre: u.nombre,
    correo: u.correo,
    rol: u.rol,
    profesionalId: u.profesionalId,
  };
}

export function mapUsuarioPanel(
  u: Pick<Usuario, 'id' | 'nombre' | 'correo' | 'rol' | 'profesionalId' | 'activo'>,
): UsuarioPanel {
  return {
    ...mapUsuarioSesion(u),
    activo: u.activo,
  };
}

export function mapEntradaAuditoria(fila: {
  id: string;
  fecha: Date;
  accion: string;
  entidadId: string;
  asunto: string;
  usuario: { nombre: string } | null;
}): EntradaAuditoria {
  if (!esAccion(fila.accion)) {
    throw new Error(`Acción de auditoría desconocida: ${fila.accion}`);
  }
  return {
    id: fila.id,
    fecha: fila.fecha.toISOString(),
    usuario: fila.usuario?.nombre ?? null,
    accion: fila.accion,
    entidadId: fila.entidadId,
    asunto: fila.asunto,
  };
}
