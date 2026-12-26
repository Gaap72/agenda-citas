// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { crearSemilla, normalizarBusqueda, normalizarTelefono } from '@agenda/compartido';
import type {
  Accion,
  Bloqueo,
  CitaPanel,
  CitaPublica,
  Disponibilidad,
  EntradaAuditoria,
  ProfesionalPanel,
  ServicioPanel,
  ServicioPublico,
  UsuarioPanel,
  UsuarioSesion,
} from '@agenda/compartido';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { RouterProvider, createHashRouter, createMemoryRouter } from 'react-router';
import type { RouteObject } from 'react-router';
import { vi } from 'vitest';
import { ErrorApi } from '../api/api.ts';
import type { Api } from '../api/api.ts';
import { ProveedorApi } from '../api/contexto.tsx';
import { crearClienteConsultas } from '../app/Aplicacion.tsx';
import { crearRutas } from '../app/rutas.tsx';
import { ProveedorAvisos } from '../componentes/Avisos.tsx';

export const FECHA_BASE_PRUEBA = new Date('2026-05-12T15:00:00.000Z');

export interface OpcionesApiFalsa {
  usuarioInicial?: UsuarioSesion | null;
  zonaHoraria?: string;
  modoDemo?: boolean;
  citasPanelIniciales?: CitaPanel[];
  bloqueosIniciales?: Bloqueo[];
  auditoriaInicial?: EntradaAuditoria[];
  disponibilidadInicial?: Disponibilidad;
}

export function crearApiFalsa(opciones?: OpcionesApiFalsa) {
  const semilla = crearSemilla(FECHA_BASE_PRUEBA);
  let negocio = {
    ...semilla.negocio,
    zonaHoraria: opciones?.zonaHoraria ?? semilla.negocio.zonaHoraria,
  };
  const modoDemo = opciones?.modoDemo ?? false;

  let servicios: ServicioPanel[] = semilla.servicios.map((s) => ({ ...s }));
  let profesionales: ProfesionalPanel[] = semilla.profesionales.map((p) => ({
    ...p,
    servicioIds: [...p.servicioIds],
    horarios: p.horarios.map((h) => ({ ...h })),
  }));
  const clientes = semilla.clientes.map((c) => ({ ...c, creadoEn: '2026-01-10T15:00:00.000Z' }));
  let usuarios: UsuarioPanel[] = [
    {
      id: '00000006-0000-4000-8000-000000000001',
      nombre: 'Renata Solís',
      correo: 'admin@flamboyan.example',
      rol: 'ADMIN',
      profesionalId: null,
      activo: true,
    },
    {
      id: '00000006-0000-4000-8000-000000000002',
      nombre: 'Paola Canché',
      correo: 'paola@flamboyan.example',
      rol: 'EMPLEADO',
      profesionalId: profesionales[0]!.id,
      activo: true,
    },
  ];

  let folioSiguiente = 102;
  let contadorId = 100;

  const construirServiciosPublicos = (): ServicioPublico[] =>
    servicios
      .filter((s) => s.activo)
      .map((s) => ({
        id: s.id,
        nombre: s.nombre,
        descripcion: s.descripcion,
        duracionMin: s.duracionMin,
        precioCentavos: s.precioCentavos,
        profesionales: profesionales
          .filter((p) => p.activo && p.servicioIds.includes(s.id))
          .map((p) => ({ id: p.id, nombre: p.nombre, color: p.color })),
      }))
      .filter((s) => s.profesionales.length > 0);

  const disponibilidadBase: Disponibilidad = opciones?.disponibilidadInicial ?? {
    dias: [
      { fecha: '2026-05-12', huecos: [] },
      {
        fecha: '2026-05-13',
        huecos: [
          { inicio: '2026-05-13T16:00:00.000Z', profesionalIds: [profesionales[0]!.id] }, // 10:00 Mérida
          { inicio: '2026-05-13T22:00:00.000Z', profesionalIds: [profesionales[0]!.id] }, // 16:00 Mérida
        ],
      },
      {
        fecha: '2026-05-14',
        huecos: [
          { inicio: '2026-05-14T17:00:00.000Z', profesionalIds: [profesionales[0]!.id] }, // 11:00 Mérida
        ],
      },
      { fecha: '2026-05-15', huecos: [] },
      { fecha: '2026-05-16', huecos: [] },
      { fecha: '2026-05-17', huecos: [] },
      { fecha: '2026-05-18', huecos: [] },
    ],
  };

  // Inicios ocupados para que la disponibilidad refleje reservas, cancelaciones y conflictos.
  const iniciosOcupados = new Set<string>();

  const citaPublicaBase: CitaPublica = {
    folio: 101,
    estado: 'CONFIRMADA',
    inicio: '2026-05-13T16:00:00.000Z',
    fin: '2026-05-13T16:45:00.000Z',
    precioCentavos: servicios[0]!.precioCentavos,
    servicio: {
      id: servicios[0]!.id,
      nombre: servicios[0]!.nombre,
      duracionMin: servicios[0]!.duracionMin,
    },
    profesional: {
      id: profesionales[0]!.id,
      nombre: profesionales[0]!.nombre,
      color: profesionales[0]!.color,
    },
    nombre: 'Sofía Ejemplo',
    notas: 'Cabello largo',
    modificable: true,
  };

  const citasPublicas = new Map<string, CitaPublica>([
    ['tok-demo', { ...citaPublicaBase }],
    ['tok-plazo', { ...citaPublicaBase, modificable: false }],
    ['tok-zona', { ...citaPublicaBase }],
  ]);

  const citaPanelBase: CitaPanel = {
    id: '00000004-0000-4000-8000-000000000099',
    folio: 42,
    estado: 'CONFIRMADA',
    origen: 'WEB',
    nombreReserva: 'Sofía Ejemplo',
    inicio: '2026-05-12T16:00:00.000Z',
    fin: '2026-05-12T16:45:00.000Z',
    precioCentavos: servicios[0]!.precioCentavos,
    notas: 'Cabello largo',
    notasInternas: '',
    creadaEn: '2026-05-10T15:00:00.000Z',
    servicio: {
      id: servicios[0]!.id,
      nombre: servicios[0]!.nombre,
      duracionMin: servicios[0]!.duracionMin,
    },
    profesional: {
      id: profesionales[0]!.id,
      nombre: profesionales[0]!.nombre,
      color: profesionales[0]!.color,
    },
    cliente: {
      id: clientes[0]!.id,
      nombre: clientes[0]!.nombre,
      telefono: clientes[0]!.telefono,
      correo: clientes[0]!.correo,
    },
  };

  let citasPanel: CitaPanel[] = (opciones?.citasPanelIniciales ?? [citaPanelBase]).map((c) => ({ ...c }));
  let bloqueos: Bloqueo[] = (opciones?.bloqueosIniciales ?? []).map((b) => ({ ...b }));
  const auditoria: EntradaAuditoria[] = (opciones?.auditoriaInicial ?? []).map((a) => ({ ...a }));

  let sesionActual: UsuarioSesion | null = opciones?.usuarioInicial ?? null;

  function registrarAuditoria(accion: Accion, entidadId: string, asunto: string, usuarioNombre: string | null) {
    auditoria.unshift({
      id: `aud-${++contadorId}`,
      fecha: '2026-05-12T16:30:00.000Z',
      usuario: usuarioNombre,
      accion,
      entidadId,
      asunto,
    });
  }

  function filtrarDisponibilidad(excluirInicio?: string): Disponibilidad {
    return {
      dias: disponibilidadBase.dias.map((d) => ({
        fecha: d.fecha,
        huecos: d.huecos.filter((h) => h.inicio === excluirInicio || !iniciosOcupados.has(h.inicio)),
      })),
    };
  }

  const api: Api = {
    publico: {
      negocio: vi.fn<Api['publico']['negocio']>(async () => ({
        nombre: negocio.nombre,
        direccion: negocio.direccion,
        telefono: negocio.telefono,
        zonaHoraria: negocio.zonaHoraria,
        diasMaximos: negocio.diasMaximos,
        horasCancelacion: negocio.horasCancelacion,
        modoDemo,
      })),
      servicios: vi.fn<Api['publico']['servicios']>(async () => construirServiciosPublicos()),
      disponibilidad: vi.fn<Api['publico']['disponibilidad']>(async () => filtrarDisponibilidad()),
      reservar: vi.fn<Api['publico']['reservar']>(async (datos) => {
        if (iniciosOcupados.has(datos.inicio)) {
          throw new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }
        const serv = servicios.find((s) => s.id === datos.servicioId) ?? servicios[0]!;
        const prof = profesionales.find((p) => p.id === datos.profesionalId) ?? profesionales[0]!;
        const token = `token-cita-${++contadorId}`;
        const folio = folioSiguiente++;
        const fin = new Date(Date.parse(datos.inicio) + serv.duracionMin * 60_000).toISOString();
        const nueva: CitaPublica = {
          folio,
          estado: 'CONFIRMADA',
          inicio: datos.inicio,
          fin,
          precioCentavos: serv.precioCentavos,
          servicio: { id: serv.id, nombre: serv.nombre, duracionMin: serv.duracionMin },
          profesional: { id: prof.id, nombre: prof.nombre, color: prof.color },
          nombre: datos.cliente.nombre,
          notas: datos.notas ?? '',
          modificable: true,
        };
        iniciosOcupados.add(datos.inicio);
        citasPublicas.set(token, nueva);
        registrarAuditoria('CITA_CREADA', token, `cita #${folio}`, null);
        return { token, cita: { ...nueva } };
      }),
      cita: vi.fn<Api['publico']['cita']>(async (token) => {
        const encontrada = citasPublicas.get(token);
        if (!encontrada) {
          throw new ErrorApi('NO_ENCONTRADO', 'Cita no encontrada');
        }
        return { ...encontrada };
      }),
      disponibilidadCambio: vi.fn<Api['publico']['disponibilidadCambio']>(async (token) => {
        const encontrada = citasPublicas.get(token);
        return filtrarDisponibilidad(encontrada?.inicio);
      }),
      cancelar: vi.fn<Api['publico']['cancelar']>(async (token) => {
        const encontrada = citasPublicas.get(token);
        if (!encontrada) throw new ErrorApi('NO_ENCONTRADO', 'Cita no encontrada');
        iniciosOcupados.delete(encontrada.inicio);
        const actualizada: CitaPublica = { ...encontrada, estado: 'CANCELADA', modificable: false };
        citasPublicas.set(token, actualizada);
        registrarAuditoria('CITA_CANCELADA', token, `cita #${actualizada.folio}`, null);
        return { ...actualizada };
      }),
      reprogramar: vi.fn<Api['publico']['reprogramar']>(async (token, datos) => {
        const encontrada = citasPublicas.get(token);
        if (!encontrada) throw new ErrorApi('NO_ENCONTRADO', 'Cita no encontrada');
        if (datos.inicio !== encontrada.inicio && iniciosOcupados.has(datos.inicio)) {
          throw new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible');
        }
        iniciosOcupados.delete(encontrada.inicio);
        iniciosOcupados.add(datos.inicio);
        const fin = new Date(Date.parse(datos.inicio) + encontrada.servicio.duracionMin * 60_000).toISOString();
        const actualizada: CitaPublica = { ...encontrada, inicio: datos.inicio, fin };
        citasPublicas.set(token, actualizada);
        registrarAuditoria('CITA_REPROGRAMADA', token, `cita #${actualizada.folio}`, null);
        return { ...actualizada };
      }),
      calendario: vi.fn<Api['publico']['calendario']>(async () => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR'),
    },
    sesion: {
      actual: vi.fn<Api['sesion']['actual']>(async () => (sesionActual ? { ...sesionActual } : null)),
      entrar: vi.fn<Api['sesion']['entrar']>(async (datos) => {
        const encontrado = usuarios.find((u) => u.correo.toLowerCase() === datos.correo.toLowerCase());
        sesionActual = encontrado
          ? {
              id: encontrado.id,
              nombre: encontrado.nombre,
              correo: encontrado.correo,
              rol: encontrado.rol,
              profesionalId: encontrado.profesionalId,
            }
          : {
              id: '00000006-0000-4000-8000-000000000001',
              nombre: 'Renata Solís',
              correo: datos.correo,
              rol: 'ADMIN',
              profesionalId: null,
            };
        return { ...sesionActual };
      }),
      salir: vi.fn<Api['sesion']['salir']>(async () => {
        sesionActual = null;
      }),
    },
    panel: {
      agenda: vi.fn<Api['panel']['agenda']>(async (rango) => {
        const citasFiltradas = citasPanel.filter((c) => {
          if (sesionActual?.rol === 'EMPLEADO' && c.profesional.id !== sesionActual.profesionalId) return false;
          if (rango.profesionalId && c.profesional.id !== rango.profesionalId) return false;
          if (rango.estado && c.estado !== rango.estado) return false;
          return true;
        });
        const bloqueosFiltrados = bloqueos.filter((b) => {
          if (sesionActual?.rol === 'EMPLEADO') {
            return b.profesionalId === null || b.profesionalId === sesionActual.profesionalId;
          }
          if (rango.profesionalId) {
            return b.profesionalId === null || b.profesionalId === rango.profesionalId;
          }
          return true;
        });
        return {
          citas: citasFiltradas.map((c) => ({ ...c })),
          bloqueos: bloqueosFiltrados.map((b) => ({ ...b })),
        };
      }),
      crearCita: vi.fn<Api['panel']['crearCita']>(async (datos) => {
        const serv = servicios.find((s) => s.id === datos.servicioId);
        const prof = profesionales.find((p) => p.id === datos.profesionalId);
        if (!serv || !prof || !prof.servicioIds.includes(serv.id)) {
          throw new ErrorApi('DATOS_NO_VALIDOS', 'Servicio o profesional no compatible');
        }
        const telefonoNormal = normalizarTelefono(datos.cliente.telefono) ?? datos.cliente.telefono;
        let cliente = clientes.find((c) => c.telefono === telefonoNormal);
        if (!cliente) {
          cliente = {
            id: `00000003-0000-4000-8000-${String(++contadorId).padStart(12, '0')}`,
            nombre: datos.cliente.nombre,
            telefono: telefonoNormal,
            correo: datos.cliente.correo || null,
            notas: '',
            creadoEn: new Date().toISOString(),
          };
          clientes.push(cliente);
        }
        const folio = folioSiguiente++;
        const nueva: CitaPanel = {
          id: `00000004-0000-4000-8000-${String(++contadorId).padStart(12, '0')}`,
          folio,
          estado: 'CONFIRMADA',
          origen: 'PANEL',
          nombreReserva: datos.cliente.nombre,
          inicio: datos.inicio,
          fin: new Date(Date.parse(datos.inicio) + serv.duracionMin * 60_000).toISOString(),
          precioCentavos: serv.precioCentavos,
          notas: '',
          notasInternas: datos.notasInternas ?? '',
          creadaEn: new Date().toISOString(),
          servicio: { id: serv.id, nombre: serv.nombre, duracionMin: serv.duracionMin },
          profesional: { id: prof.id, nombre: prof.nombre, color: prof.color },
          cliente: { id: cliente.id, nombre: cliente.nombre, telefono: cliente.telefono, correo: cliente.correo },
        };
        citasPanel = [...citasPanel, nueva];
        registrarAuditoria('CITA_CREADA', nueva.id, `cita #${folio}`, sesionActual?.nombre ?? null);
        return { ...nueva };
      }),
      editarCita: vi.fn<Api['panel']['editarCita']>(async (id, cambios) => {
        const idx = citasPanel.findIndex((c) => c.id === id);
        if (idx === -1) throw new ErrorApi('NO_ENCONTRADO', 'Cita no encontrada');
        const actual = citasPanel[idx]!;
        const prof = cambios.profesionalId
          ? (profesionales.find((p) => p.id === cambios.profesionalId) ?? actual.profesional)
          : actual.profesional;
        const inicio = cambios.inicio ?? actual.inicio;
        const fin = cambios.inicio
          ? new Date(Date.parse(cambios.inicio) + actual.servicio.duracionMin * 60_000).toISOString()
          : actual.fin;
        const actualizada: CitaPanel = {
          ...actual,
          estado: cambios.estado ?? actual.estado,
          inicio,
          fin,
          profesional: { id: prof.id, nombre: prof.nombre, color: prof.color },
          notasInternas: cambios.notasInternas !== undefined ? cambios.notasInternas : actual.notasInternas,
        };
        citasPanel = citasPanel.map((c, i) => (i === idx ? actualizada : c));
        const accion: Accion =
          cambios.estado === 'ATENDIDA'
            ? 'CITA_ATENDIDA'
            : cambios.estado === 'CANCELADA'
              ? 'CITA_CANCELADA'
              : cambios.estado === 'NO_ASISTIO'
                ? 'CITA_NO_ASISTIO'
                : cambios.estado === 'CONFIRMADA'
                  ? 'CITA_REABIERTA'
                  : cambios.inicio || cambios.profesionalId
                    ? 'CITA_REPROGRAMADA'
                    : 'CITA_ANOTADA';
        registrarAuditoria(accion, actual.id, `cita #${actual.folio}`, sesionActual?.nombre ?? null);
        return { ...actualizada };
      }),
      clientes: vi.fn<Api['panel']['clientes']>(async (consulta) => {
        const termino = normalizarBusqueda(consulta.buscar ?? '');
        const filtrados = clientes
          .filter((c) => {
            if (!termino) return true;
            return normalizarBusqueda(`${c.nombre} ${c.telefono} ${c.correo ?? ''}`).includes(termino);
          })
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        const porPagina = 20;
        const pagina = Number(consulta.pagina ?? 1);
        const inicio = (pagina - 1) * porPagina;
        const slice = filtrados.slice(inicio, inicio + porPagina);
        return {
          clientes: slice.map((c) => {
            const susCitas = citasPanel.filter((ct) => ct.cliente.id === c.id);
            return {
              id: c.id,
              nombre: c.nombre,
              telefono: c.telefono,
              correo: c.correo,
              totalCitas: susCitas.length,
              ultimaCita: susCitas[0]?.inicio ?? '2026-05-10T16:00:00.000Z',
            };
          }),
          total: filtrados.length,
          pagina,
          porPagina,
        };
      }),
      cliente: vi.fn<Api['panel']['cliente']>(async (id) => {
        const encontrado = clientes.find((c) => c.id === id);
        if (!encontrado) throw new ErrorApi('NO_ENCONTRADO', 'Cliente no encontrado');
        return {
          ...encontrado,
          citas: citasPanel.filter((c) => c.cliente.id === id).map((c) => ({ ...c })),
        };
      }),
      editarCliente: vi.fn<Api['panel']['editarCliente']>(async (id, datos) => {
        const encontrado = clientes.find((c) => c.id === id);
        if (!encontrado) throw new ErrorApi('NO_ENCONTRADO', 'Cliente no encontrado');
        encontrado.nombre = datos.nombre;
        encontrado.correo = datos.correo || null;
        encontrado.notas = datos.notas;
        registrarAuditoria('CLIENTE_EDITADO', id, datos.nombre, sesionActual?.nombre ?? null);
        return {
          ...encontrado,
          citas: citasPanel.filter((c) => c.cliente.id === id).map((c) => ({ ...c })),
        };
      }),
      crearBloqueo: vi.fn<Api['panel']['crearBloqueo']>(async (datos) => {
        if (sesionActual?.rol === 'EMPLEADO' && datos.profesionalId !== sesionActual.profesionalId) {
          throw new ErrorApi('SIN_PERMISO', 'No puedes bloquear el horario de otro profesional');
        }
        const nuevo: Bloqueo = {
          id: `00000005-0000-4000-8000-${String(++contadorId).padStart(12, '0')}`,
          profesionalId: datos.profesionalId,
          inicio: datos.inicio,
          fin: datos.fin,
          motivo: datos.motivo ?? '',
        };
        bloqueos = [...bloqueos, nuevo];
        registrarAuditoria('BLOQUEO_CREADO', nuevo.id, nuevo.motivo || 'Bloqueo', sesionActual?.nombre ?? null);
        return { ...nuevo };
      }),
      borrarBloqueo: vi.fn<Api['panel']['borrarBloqueo']>(async (id) => {
        const existe = bloqueos.find((b) => b.id === id);
        if (!existe) throw new ErrorApi('NO_ENCONTRADO', 'Bloqueo no encontrado');
        bloqueos = bloqueos.filter((b) => b.id !== id);
        registrarAuditoria('BLOQUEO_BORRADO', id, existe.motivo || 'Bloqueo', sesionActual?.nombre ?? null);
      }),
      resumen: vi.fn<Api['panel']['resumen']>(async ({ desde, hasta }) => ({
        desde,
        hasta,
        citas: { CONFIRMADA: 3, ATENDIDA: 8, NO_ASISTIO: 1, CANCELADA: 2 },
        ingresosCentavos: 280_000,
        porCobrarCentavos: 84_000,
        ocupacion: 0.65,
        tasaAusencias: 0.11,
        porDia: [
          { fecha: desde, citas: 4 },
          { fecha: hasta, citas: 6 },
        ],
        porServicio: [
          { servicioId: servicios[0]!.id, nombre: 'Corte de cabello', citas: 5, ingresosCentavos: 140_000 },
        ],
      })),
      servicios: vi.fn<Api['panel']['servicios']>(async () => servicios.map((s) => ({ ...s }))),
      profesionales: vi.fn<Api['panel']['profesionales']>(async () =>
        profesionales.map((p) => ({
          ...p,
          servicioIds: [...p.servicioIds],
          horarios: p.horarios.map((h) => ({ ...h })),
        })),
      ),
      negocio: vi.fn<Api['panel']['negocio']>(async () => ({ ...negocio })),
    },
    admin: {
      crearServicio: vi.fn<Api['admin']['crearServicio']>(async (d) => {
        const nuevo: ServicioPanel = {
          id: `00000001-0000-4000-8000-${String(++contadorId).padStart(12, '0')}`,
          nombre: d.nombre,
          descripcion: d.descripcion ?? '',
          duracionMin: d.duracionMin,
          precioCentavos: d.precioCentavos,
          activo: d.activo ?? true,
          orden: d.orden ?? servicios.length,
        };
        servicios = [...servicios, nuevo];
        registrarAuditoria('SERVICIO_CREADO', nuevo.id, nuevo.nombre, sesionActual?.nombre ?? null);
        return { ...nuevo };
      }),
      editarServicio: vi.fn<Api['admin']['editarServicio']>(async (id, d) => {
        const actualizado: ServicioPanel = {
          id,
          nombre: d.nombre,
          descripcion: d.descripcion ?? '',
          duracionMin: d.duracionMin,
          precioCentavos: d.precioCentavos,
          activo: d.activo ?? true,
          orden: d.orden ?? 0,
        };
        servicios = servicios.map((s) => (s.id === id ? actualizado : s));
        registrarAuditoria('SERVICIO_EDITADO', id, d.nombre, sesionActual?.nombre ?? null);
        return { ...actualizado };
      }),
      crearProfesional: vi.fn<Api['admin']['crearProfesional']>(async (d) => {
        const nuevo: ProfesionalPanel = {
          id: `00000002-0000-4000-8000-${String(++contadorId).padStart(12, '0')}`,
          nombre: d.nombre,
          color: d.color,
          activo: d.activo ?? true,
          orden: d.orden ?? profesionales.length,
          servicioIds: [...d.servicioIds],
          horarios: d.horarios.map((h) => ({ ...h })),
        };
        profesionales = [...profesionales, nuevo];
        registrarAuditoria('PROFESIONAL_CREADO', nuevo.id, nuevo.nombre, sesionActual?.nombre ?? null);
        return { ...nuevo };
      }),
      editarProfesional: vi.fn<Api['admin']['editarProfesional']>(async (id, d) => {
        const actualizado: ProfesionalPanel = {
          id,
          nombre: d.nombre,
          color: d.color,
          activo: d.activo ?? true,
          orden: d.orden ?? 0,
          servicioIds: [...d.servicioIds],
          horarios: d.horarios.map((h) => ({ ...h })),
        };
        profesionales = profesionales.map((p) => (p.id === id ? actualizado : p));
        registrarAuditoria('PROFESIONAL_EDITADO', id, d.nombre, sesionActual?.nombre ?? null);
        return { ...actualizado };
      }),
      guardarNegocio: vi.fn<Api['admin']['guardarNegocio']>(async (d) => {
        negocio = { ...negocio, ...d, telefono: normalizarTelefono(d.telefono) ?? d.telefono };
        registrarAuditoria('NEGOCIO_EDITADO', 'negocio', negocio.nombre, sesionActual?.nombre ?? null);
        return { ...negocio };
      }),
      usuarios: vi.fn<Api['admin']['usuarios']>(async () => usuarios.map((u) => ({ ...u }))),
      crearUsuario: vi.fn<Api['admin']['crearUsuario']>(async (d) => {
        const nuevo: UsuarioPanel = {
          id: `00000006-0000-4000-8000-${String(++contadorId).padStart(12, '0')}`,
          nombre: d.nombre,
          correo: d.correo,
          rol: d.rol,
          profesionalId: d.profesionalId,
          activo: true,
        };
        usuarios = [...usuarios, nuevo];
        registrarAuditoria('USUARIO_CREADO', nuevo.id, nuevo.nombre, sesionActual?.nombre ?? null);
        return { ...nuevo };
      }),
      editarUsuario: vi.fn<Api['admin']['editarUsuario']>(async (id, d) => {
        const actual = usuarios.find((u) => u.id === id) ?? usuarios[0]!;
        const actualizado: UsuarioPanel = {
          ...actual,
          nombre: d.nombre ?? actual.nombre,
          rol: d.rol ?? actual.rol,
          activo: d.activo ?? actual.activo,
          profesionalId: d.profesionalId !== undefined ? d.profesionalId : actual.profesionalId,
        };
        usuarios = usuarios.map((u) => (u.id === id ? actualizado : u));
        registrarAuditoria('USUARIO_EDITADO', id, actualizado.nombre, sesionActual?.nombre ?? null);
        return { ...actualizado };
      }),
      auditoria: vi.fn<Api['admin']['auditoria']>(async () => auditoria.map((a) => ({ ...a }))),
    },
  };

  return {
    api,
    semilla,
    citaPublicaBase,
    citaPanelBase,
    iniciosOcupados,
    fijarSesion: (u: UsuarioSesion | null) => {
      sesionActual = u;
    },
    obtenerCitasPanel: () => citasPanel,
    obtenerBloqueos: () => bloqueos,
    obtenerProfesionales: () => profesionales,
  };
}

export function renderizarApp(
  api: Api,
  opciones: { rutaInicial?: string; esDemo?: boolean; usarHash?: boolean; rutasPersonalizadas?: RouteObject[] } = {},
) {
  const cliente = crearClienteConsultas();
  const rutas = opciones.rutasPersonalizadas ?? crearRutas();
  if (opciones.usarHash && opciones.rutaInicial) {
    window.location.hash = `#${opciones.rutaInicial}`;
  }
  const enrutador = opciones.usarHash
    ? createHashRouter(rutas)
    : createMemoryRouter(rutas, {
        initialEntries: [opciones.rutaInicial ?? '/'],
      });
  const vista = render(
    <QueryClientProvider client={cliente}>
      <ProveedorApi api={api} esDemo={opciones.esDemo ?? false}>
        <ProveedorAvisos>
          <RouterProvider router={enrutador} />
        </ProveedorAvisos>
      </ProveedorApi>
    </QueryClientProvider>,
  );
  return { ...vista, cliente, enrutador };
}
