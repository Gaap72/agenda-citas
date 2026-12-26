import { NOMBRE_ESTADO } from '@agenda/compartido';
import type { EntradaAuditoria, EstadoCita } from '@agenda/compartido';

function textoCadena(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

function numeroCadena(valor: unknown): string | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? String(valor) : null;
}

function esEstado(valor: unknown): valor is EstadoCita {
  return typeof valor === 'string' && valor in NOMBRE_ESTADO;
}

function nombreEntidad(entidad: string, detalle: Record<string, unknown>): string {
  const normal = entidad.toLowerCase();
  const folio = numeroCadena(detalle.folio);
  const nombre = textoCadena(detalle.nombre);
  const motivo = textoCadena(detalle.motivo);

  if (normal.includes('cita')) return folio ? `la cita #${folio}` : 'una cita';
  if (normal.includes('bloqueo')) return motivo ? `el bloqueo «${motivo}»` : 'un bloqueo de horario';
  if (normal.includes('servicio')) return nombre ? `el servicio «${nombre}»` : 'un servicio';
  if (normal.includes('profesional')) return nombre ? `el perfil de ${nombre}` : 'un profesional';
  if (normal.includes('cliente')) return nombre ? `la ficha de ${nombre}` : 'un cliente';
  if (normal.includes('usuario')) return nombre ? `la cuenta de ${nombre}` : 'un usuario del panel';
  if (normal.includes('negocio')) return 'la configuración del negocio';
  return entidad.toLowerCase();
}

/**
 * Traduce un registro de auditoría a una frase clara en español para la vista de Actividad,
 * evitando mostrar JSON crudo al usuario.
 */
export function describirAuditoria(entrada: EntradaAuditoria): string {
  const actor = entrada.usuario ?? 'El cliente desde su enlace';
  const accion = entrada.accion.toLowerCase();
  const entidad = nombreEntidad(entrada.entidad, entrada.detalle);
  const estadoNuevo = entrada.detalle.estado ?? entrada.detalle.estadoNuevo;

  if (accion.includes('cancel')) {
    return `${actor} canceló ${entidad}.`;
  }
  if (accion.includes('reprogram')) {
    return `${actor} reprogramó ${entidad}.`;
  }
  if (accion.includes('estado') && esEstado(estadoNuevo)) {
    return `${actor} marcó ${entidad} como ${NOMBRE_ESTADO[estadoNuevo].toLowerCase()}.`;
  }
  if (accion.includes('crear') || accion.includes('reserv') || accion.includes('alta')) {
    return `${actor} creó ${entidad}.`;
  }
  if (accion.includes('borr') || accion.includes('elimin')) {
    return `${actor} eliminó ${entidad}.`;
  }
  if (accion.includes('editar') || accion.includes('actualiz') || accion.includes('modif') || accion.includes('guard')) {
    if (esEstado(estadoNuevo)) {
      return `${actor} actualizó ${entidad} a ${NOMBRE_ESTADO[estadoNuevo].toLowerCase()}.`;
    }
    return `${actor} actualizó ${entidad}.`;
  }
  if (accion.includes('entrar') || accion.includes('login') || accion.includes('sesion')) {
    return `${actor} inició sesión en el panel.`;
  }
  return `${actor} realizó «${entrada.accion}» sobre ${entidad}.`;
}
