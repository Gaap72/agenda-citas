import { crearSemilla } from '@agenda/compartido';
import type {
  CitaPanel,
  CitaPublica,
  Disponibilidad,
  ServicioPublico,
  UsuarioSesion,
} from '@agenda/compartido';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { vi } from 'vitest';
import type { Api } from '../api/api.ts';
import { ProveedorApi } from '../api/contexto.tsx';
import { crearClienteConsultas } from '../app/Aplicacion.tsx';
import { crearRutas } from '../app/rutas.tsx';
import { ProveedorAvisos } from '../componentes/Avisos.tsx';

export const FECHA_BASE_PRUEBA = new Date('2026-05-12T15:00:00.000Z');

export function crearApiFalsa(opciones?: {
  usuarioInicial?: UsuarioSesion | null;
  zonaHoraria?: string;
}) {
  const semilla = crearSemilla(FECHA_BASE_PRUEBA);
  const negocio = {
    ...semilla.negocio,
    zonaHoraria: opciones?.zonaHoraria ?? semilla.negocio.zonaHoraria,
  };

  const serviciosPublicos: ServicioPublico[] = semilla.servicios.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    descripcion: s.descripcion,
    duracionMin: s.duracionMin,
    precioCentavos: s.precioCentavos,
    profesionales: semilla.profesionales
      .filter((p) => p.servicioIds.includes(s.id))
      .map((p) => ({ id: p.id, nombre: p.nombre, color: p.color })),
  }));

  const disponibilidadPorDefecto: Disponibilidad = {
    dias: [
      { fecha: '2026-05-12', huecos: [] },
      {
        fecha: '2026-05-13',
        huecos: [
          { inicio: '2026-05-13T16:00:00.000Z', profesionalIds: [semilla.profesionales[0]!.id] }, // 10:00 Mérida
          { inicio: '2026-05-13T22:00:00.000Z', profesionalIds: [semilla.profesionales[0]!.id] }, // 16:00 Mérida
        ],
      },
      { fecha: '2026-05-14', huecos: [] },
      { fecha: '2026-05-15', huecos: [] },
      { fecha: '2026-05-16', huecos: [] },
      { fecha: '2026-05-17', huecos: [] },
      { fecha: '2026-05-18', huecos: [] },
    ],
  };

  const citaPublicaBase: CitaPublica = {
    folio: 101,
    estado: 'CONFIRMADA',
    inicio: '2026-05-13T16:00:00.000Z',
    fin: '2026-05-13T16:45:00.000Z',
    precioCentavos: serviciosPublicos[0]!.precioCentavos,
    servicio: {
      id: serviciosPublicos[0]!.id,
      nombre: serviciosPublicos[0]!.nombre,
      duracionMin: serviciosPublicos[0]!.duracionMin,
    },
    profesional: {
      id: semilla.profesionales[0]!.id,
      nombre: semilla.profesionales[0]!.nombre,
      color: semilla.profesionales[0]!.color,
    },
    nombre: 'Sofía Ejemplo',
    notas: 'Cabello largo',
    modificable: true,
  };

  const citaPanelBase: CitaPanel = {
    id: '00000004-0000-4000-8000-000000000099',
    folio: 42,
    estado: 'CONFIRMADA',
    origen: 'WEB',
    nombreReserva: 'Sofía Ejemplo',
    inicio: '2026-05-12T16:00:00.000Z',
    fin: '2026-05-12T16:45:00.000Z',
    precioCentavos: serviciosPublicos[0]!.precioCentavos,
    notas: '',
    creadaEn: '2026-05-10T15:00:00.000Z',
    servicio: {
      id: serviciosPublicos[0]!.id,
      nombre: serviciosPublicos[0]!.nombre,
      duracionMin: serviciosPublicos[0]!.duracionMin,
    },
    profesional: {
      id: semilla.profesionales[0]!.id,
      nombre: semilla.profesionales[0]!.nombre,
      color: semilla.profesionales[0]!.color,
    },
    cliente: {
      id: semilla.clientes[0]!.id,
      nombre: semilla.clientes[0]!.nombre,
      telefono: semilla.clientes[0]!.telefono,
      correo: semilla.clientes[0]!.correo,
    },
  };

  let sesionActual: UsuarioSesion | null = opciones?.usuarioInicial ?? null;

  const api: Api = {
    publico: {
      negocio: vi.fn<Api['publico']['negocio']>(async () => ({
        nombre: negocio.nombre,
        direccion: negocio.direccion,
        telefono: negocio.telefono,
        zonaHoraria: negocio.zonaHoraria,
        diasMaximos: negocio.diasMaximos,
        horasCancelacion: negocio.horasCancelacion,
      })),
      servicios: vi.fn<Api['publico']['servicios']>(async () => serviciosPublicos),
      disponibilidad: vi.fn<Api['publico']['disponibilidad']>(async () => disponibilidadPorDefecto),
      reservar: vi.fn<Api['publico']['reservar']>(async (datos) => ({
        token: 'token-cita-nueva',
        cita: {
          ...citaPublicaBase,
          inicio: datos.inicio,
          fin: new Date(Date.parse(datos.inicio) + serviciosPublicos[0]!.duracionMin * 60_000).toISOString(),
          nombre: datos.cliente.nombre,
          notas: datos.notas ?? '',
        },
      })),
      cita: vi.fn<Api['publico']['cita']>(async () => citaPublicaBase),
      cancelar: vi.fn<Api['publico']['cancelar']>(async () => ({
        ...citaPublicaBase,
        estado: 'CANCELADA',
        modificable: false,
      })),
      reprogramar: vi.fn<Api['publico']['reprogramar']>(async (_token, datos) => ({
        ...citaPublicaBase,
        inicio: datos.inicio,
      })),
      calendario: vi.fn<Api['publico']['calendario']>(async () => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR'),
    },
    sesion: {
      actual: vi.fn<Api['sesion']['actual']>(async () => sesionActual),
      entrar: vi.fn<Api['sesion']['entrar']>(async (datos) => {
        sesionActual = {
          id: '00000006-0000-4000-8000-000000000001',
          nombre: 'Renata Solís',
          correo: datos.correo,
          rol: 'ADMIN',
          profesionalId: null,
        };
        return sesionActual;
      }),
      salir: vi.fn<Api['sesion']['salir']>(async () => {
        sesionActual = null;
      }),
    },
    panel: {
      agenda: vi.fn<Api['panel']['agenda']>(async () => ({ citas: [citaPanelBase], bloqueos: [] })),
      crearCita: vi.fn<Api['panel']['crearCita']>(async () => citaPanelBase),
      editarCita: vi.fn<Api['panel']['editarCita']>(async (_id, cambios) => ({
        ...citaPanelBase,
        estado: cambios.estado ?? citaPanelBase.estado,
        notas: cambios.notas ?? citaPanelBase.notas,
      })),
      clientes: vi.fn<Api['panel']['clientes']>(async () => ({
        clientes: semilla.clientes.slice(0, 3).map((c) => ({
          id: c.id,
          nombre: c.nombre,
          telefono: c.telefono,
          correo: c.correo,
          totalCitas: 2,
          ultimaCita: '2026-05-10T16:00:00.000Z',
        })),
        total: 3,
        pagina: 1,
        porPagina: 20,
      })),
      cliente: vi.fn<Api['panel']['cliente']>(async () => ({
        id: semilla.clientes[0]!.id,
        nombre: semilla.clientes[0]!.nombre,
        telefono: semilla.clientes[0]!.telefono,
        correo: semilla.clientes[0]!.correo,
        notas: semilla.clientes[0]!.notas,
        creadoEn: '2026-01-10T15:00:00.000Z',
        citas: [citaPanelBase],
      })),
      editarCliente: vi.fn<Api['panel']['editarCliente']>(async (_id, datos) => ({
        id: semilla.clientes[0]!.id,
        nombre: datos.nombre,
        telefono: semilla.clientes[0]!.telefono,
        correo: datos.correo ?? null,
        notas: datos.notas,
        creadoEn: '2026-01-10T15:00:00.000Z',
        citas: [citaPanelBase],
      })),
      crearBloqueo: vi.fn<Api['panel']['crearBloqueo']>(async (datos) => ({
        id: '00000005-0000-4000-8000-000000000099',
        profesionalId: datos.profesionalId,
        inicio: datos.inicio,
        fin: datos.fin,
        motivo: datos.motivo ?? '',
      })),
      borrarBloqueo: vi.fn<Api['panel']['borrarBloqueo']>(async () => undefined),
      resumen: vi.fn<Api['panel']['resumen']>(async ({ desde, hasta }) => ({
        desde,
        hasta,
        citas: { CONFIRMADA: 3, ATENDIDA: 8, NO_ASISTIO: 1, CANCELADA: 2 },
        ingresosCentavos: 280_000,
        porCobrarCentavos: 84_000,
        ocupacion: 0.65,
        tasaAusencias: 0.11,
        porDia: [{ fecha: desde, citas: 4 }],
        porServicio: [
          { servicioId: serviciosPublicos[0]!.id, nombre: 'Corte de cabello', citas: 5, ingresosCentavos: 140_000 },
        ],
      })),
      servicios: vi.fn<Api['panel']['servicios']>(async () => semilla.servicios),
      profesionales: vi.fn<Api['panel']['profesionales']>(async () => semilla.profesionales),
      negocio: vi.fn<Api['panel']['negocio']>(async () => negocio),
    },
    admin: {
      crearServicio: vi.fn<Api['admin']['crearServicio']>(async (d) => ({ ...semilla.servicios[0]!, ...d })),
      editarServicio: vi.fn<Api['admin']['editarServicio']>(async (_id, d) => ({ ...semilla.servicios[0]!, ...d })),
      crearProfesional: vi.fn<Api['admin']['crearProfesional']>(async (d) => ({
        ...semilla.profesionales[0]!,
        ...d,
      })),
      editarProfesional: vi.fn<Api['admin']['editarProfesional']>(async (_id, d) => ({
        ...semilla.profesionales[0]!,
        ...d,
      })),
      guardarNegocio: vi.fn<Api['admin']['guardarNegocio']>(async (d) => ({ ...negocio, ...d })),
      usuarios: vi.fn<Api['admin']['usuarios']>(async () => [
        {
          id: '00000006-0000-4000-8000-000000000001',
          nombre: 'Renata Solís',
          correo: 'admin@flamboyan.example',
          rol: 'ADMIN',
          profesionalId: null,
          activo: true,
        },
      ]),
      crearUsuario: vi.fn<Api['admin']['crearUsuario']>(async (d) => ({
        id: '00000006-0000-4000-8000-000000000099',
        nombre: d.nombre,
        correo: d.correo,
        rol: d.rol,
        profesionalId: d.profesionalId,
        activo: true,
      })),
      editarUsuario: vi.fn<Api['admin']['editarUsuario']>(async () => ({
        id: '00000006-0000-4000-8000-000000000001',
        nombre: 'Renata Solís',
        correo: 'admin@flamboyan.example',
        rol: 'ADMIN',
        profesionalId: null,
        activo: true,
      })),
      auditoria: vi.fn<Api['admin']['auditoria']>(async () => []),
    },
  };

  return {
    api,
    semilla,
    citaPublicaBase,
    citaPanelBase,
    fijarSesion: (u: UsuarioSesion | null) => {
      sesionActual = u;
    },
  };
}

export function renderizarApp(
  api: Api,
  opciones: { rutaInicial?: string; esDemo?: boolean } = {},
) {
  const cliente = crearClienteConsultas();
  const enrutador = createMemoryRouter(crearRutas(), {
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
