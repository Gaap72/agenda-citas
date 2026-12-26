// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { ACCIONES } from '@agenda/compartido';
import type { Bloqueo, UsuarioSesion } from '@agenda/compartido';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorApi } from '../api/api.ts';
import { crearApiFalsa, renderizarApp } from './auxiliar.tsx';

const ADMIN: UsuarioSesion = {
  id: '00000006-0000-4000-8000-000000000001',
  nombre: 'Renata Solís',
  correo: 'admin@flamboyan.example',
  rol: 'ADMIN',
  profesionalId: null,
};

const EMPLEADO: UsuarioSesion = {
  id: '00000006-0000-4000-8000-000000000002',
  nombre: 'Paola Canché',
  correo: 'paola@flamboyan.example',
  rol: 'EMPLEADO',
  profesionalId: '00000002-0000-4000-8000-000000000001',
};

function fechaHoyMerida(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
}

describe('panel de administración y permisos', () => {
  it('redirige a /entrar cuando la sesión caduca, limpia caché previa y regresa a la misma ruta al volver a entrar', async () => {
    const usuario = userEvent.setup();
    const { api, fijarSesion } = crearApiFalsa({ usuarioInicial: ADMIN });

    const clientesMock = vi.mocked(api.panel.clientes);
    const originalImpl = clientesMock.getMockImplementation()!;
    clientesMock.mockRejectedValueOnce(new ErrorApi('SIN_SESION', 'Tu sesión expiró'));
    clientesMock.mockImplementation(originalImpl);

    const { cliente } = renderizarApp(api, { rutaInicial: '/panel/clientes?buscar=sofia' });

    // Se mira en el instante en que aparece la pantalla de entrar: un momento después sería demasiado fácil.
    const restos = await new Promise<number>((resolver) => {
      const vigilante = new MutationObserver(() => {
        if (!screen.queryByRole('heading', { name: /Panel de administración/i })) return;
        vigilante.disconnect();
        resolver(cliente.getQueriesData({ queryKey: ['panel'] }).length);
      });
      vigilante.observe(document.body, { childList: true, subtree: true });
    });
    expect(restos).toBe(0);

    fijarSesion(null);
    await usuario.type(screen.getByLabelText(/Correo electrónico/i), 'admin@flamboyan.example');
    await usuario.type(screen.getByLabelText(/Contraseña/i), 'demo-admin-2026');
    await usuario.click(screen.getByRole('button', { name: /Entrar al panel/i }));

    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Buscar por nombre o teléfono/i)).toHaveValue('sofia');
  });

  it('muestra el menú completo para ADMIN y oculta secciones administrativas a EMPLEADO', async () => {
    const { api: apiAdmin } = crearApiFalsa({ usuarioInicial: ADMIN });
    const vistaAdmin = renderizarApp(apiAdmin, { rutaInicial: '/panel/agenda' });

    const navAdmin = await screen.findByRole('navigation', { name: /Secciones del panel/i });
    expect(within(navAdmin).getByRole('link', { name: 'Agenda' })).toBeInTheDocument();
    expect(within(navAdmin).getByRole('link', { name: 'Clientes' })).toBeInTheDocument();
    expect(within(navAdmin).getByRole('link', { name: 'Resumen' })).toBeInTheDocument();
    expect(within(navAdmin).getByRole('link', { name: 'Servicios' })).toBeInTheDocument();
    expect(within(navAdmin).getByRole('link', { name: 'Equipo' })).toBeInTheDocument();
    expect(within(navAdmin).getByRole('link', { name: 'Negocio' })).toBeInTheDocument();
    expect(within(navAdmin).getByRole('link', { name: 'Usuarios' })).toBeInTheDocument();
    expect(within(navAdmin).getByRole('link', { name: 'Actividad' })).toBeInTheDocument();

    vistaAdmin.unmount();

    const { api: apiEmp } = crearApiFalsa({ usuarioInicial: EMPLEADO });
    renderizarApp(apiEmp, { rutaInicial: '/panel/servicios' });

    const navEmp = await screen.findByRole('navigation', { name: /Secciones del panel/i });
    expect(within(navEmp).getByRole('link', { name: 'Agenda' })).toBeInTheDocument();
    expect(within(navEmp).queryByRole('link', { name: 'Servicios' })).not.toBeInTheDocument();
    expect(within(navEmp).queryByRole('link', { name: 'Actividad' })).not.toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: /Sección reservada para administración/i })).toBeInTheDocument();
  });

  it('cambia el estado conservando notas internas y refleja el nuevo estado en la agenda real', async () => {
    const usuario = userEvent.setup();
    const hoy = fechaHoyMerida();
    const { api, citaPanelBase } = crearApiFalsa({
      usuarioInicial: ADMIN,
      zonaHoraria: 'America/Merida',
      citasPanelIniciales: [
        {
          id: '00000004-0000-4000-8000-000000000099',
          folio: 42,
          estado: 'CONFIRMADA',
          origen: 'WEB',
          nombreReserva: 'Sofía Ejemplo',
          inicio: `${hoy}T16:00:00.000Z`,
          fin: `${hoy}T16:45:00.000Z`,
          precioCentavos: 28_000,
          notas: 'Nota del cliente original',
          notasInternas: '',
          creadaEn: '2026-05-10T15:00:00.000Z',
          servicio: { id: '00000001-0000-4000-8000-000000000001', nombre: 'Corte de cabello', duracionMin: 45 },
          profesional: { id: '00000002-0000-4000-8000-000000000001', nombre: 'Paola Canché', color: '#b03a6b' },
          cliente: {
            id: '00000003-0000-4000-8000-000000000001',
            nombre: 'Sofía Ejemplo',
            telefono: '+529995550101',
            correo: 'cliente1@correo.example',
          },
        },
      ],
    });

    renderizarApp(api, { rutaInicial: '/panel/agenda' });

    const botonCita = await screen.findByRole('button', { name: /10:00.*Sofía Ejemplo.*Confirmada/i });
    await usuario.click(botonCita);

    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByText('Nota del cliente original')).toBeInTheDocument();

    // Escribe nota interna y marca atendida sin guardar aparte: no debe perderse la nota
    await usuario.type(within(dialogo).getByLabelText(/Notas internas/i), 'Pagó con tarjeta');
    await usuario.click(within(dialogo).getByRole('button', { name: /Marcar atendida/i }));

    expect(api.panel.editarCita).toHaveBeenCalledWith(citaPanelBase.id, {
      estado: 'ATENDIDA',
      notasInternas: 'Pagó con tarjeta',
    });

    // La agenda ahora refleja el nuevo estado Atendida (no sigue como Confirmada)
    const botonActualizado = await screen.findByRole('button', { name: /10:00.*Sofía Ejemplo.*Atendida/i });
    await usuario.click(botonActualizado);
    const dialogoReabierto = screen.getByRole('dialog');
    expect(within(dialogoReabierto).getByLabelText(/Notas internas/i)).toHaveValue('Pagó con tarjeta');
  });

  it('exige confirmación antes de cancelar una cita o eliminar un bloqueo', async () => {
    const usuario = userEvent.setup();
    const hoy = fechaHoyMerida();
    const bloqueoInicial: Bloqueo = {
      id: '00000005-0000-4000-8000-000000000010',
      profesionalId: '00000002-0000-4000-8000-000000000001',
      inicio: `${hoy}T19:00:00.000Z`,
      fin: `${hoy}T20:00:00.000Z`,
      motivo: 'Comida',
    };
    const { api } = crearApiFalsa({
      usuarioInicial: ADMIN,
      citasPanelIniciales: [
        {
          id: '00000004-0000-4000-8000-000000000099',
          folio: 42,
          estado: 'CONFIRMADA',
          origen: 'WEB',
          nombreReserva: 'Sofía Ejemplo',
          inicio: `${hoy}T16:00:00.000Z`,
          fin: `${hoy}T16:45:00.000Z`,
          precioCentavos: 28_000,
          notas: '',
          notasInternas: '',
          creadaEn: '2026-05-10T15:00:00.000Z',
          servicio: { id: '00000001-0000-4000-8000-000000000001', nombre: 'Corte de cabello', duracionMin: 45 },
          profesional: { id: '00000002-0000-4000-8000-000000000001', nombre: 'Paola Canché', color: '#b03a6b' },
          cliente: {
            id: '00000003-0000-4000-8000-000000000001',
            nombre: 'Sofía Ejemplo',
            telefono: '+529995550101',
            correo: null,
          },
        },
      ],
      bloqueosIniciales: [bloqueoInicial],
    });

    renderizarApp(api, { rutaInicial: '/panel/agenda' });

    // Cancelar cita pide confirmación
    await usuario.click(await screen.findByRole('button', { name: /10:00.*Sofía Ejemplo.*Confirmada/i }));
    const dialogoCita = screen.getByRole('dialog');
    await usuario.click(within(dialogoCita).getByRole('button', { name: /^Cancelar cita$/i }));
    expect(api.panel.editarCita).not.toHaveBeenCalled();

    await usuario.click(within(dialogoCita).getByRole('button', { name: /Sí, cancelar cita/i }));
    expect(await screen.findByRole('button', { name: /10:00.*Sofía Ejemplo.*Cancelada/i })).toBeInTheDocument();

    // Borrar bloqueo pide confirmación
    await usuario.click(screen.getByRole('button', { name: /Eliminar bloqueo Comida/i }));
    expect(api.panel.borrarBloqueo).not.toHaveBeenCalled();
    const dialogoBloqueo = screen.getByRole('dialog');
    await usuario.click(within(dialogoBloqueo).getByRole('button', { name: /Sí, eliminar bloqueo/i }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Eliminar bloqueo Comida/i })).not.toBeInTheDocument(),
    );
  });

  it('aísla a EMPLEADO a su propia columna, limita sus servicios y oculta «Todo el negocio» en bloqueos', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa({ usuarioInicial: EMPLEADO });

    renderizarApp(api, { rutaInicial: '/panel/agenda' });

    expect(await screen.findByText('Paola Canché')).toBeInTheDocument();
    expect(screen.queryByText('Iván Pech')).not.toBeInTheDocument();
    expect(screen.queryByText('Lucía Uc')).not.toBeInTheDocument();

    // En Nueva cita solo aparecen los servicios que atiende Paola (no Manicure)
    await usuario.click(screen.getByRole('button', { name: /Nueva cita/i }));
    const dialogoCita = screen.getByRole('dialog');
    const selectServicio = within(dialogoCita).getByLabelText(/Servicio/i);
    expect(within(selectServicio).getByRole('option', { name: /Corte de cabello/i })).toBeInTheDocument();
    expect(within(selectServicio).queryByRole('option', { name: /Manicure/i })).not.toBeInTheDocument();
    await usuario.click(within(dialogoCita).getByRole('button', { name: /Cancelar/i }));

    // En Bloquear no se ofrece «Todo el negocio»
    await usuario.click(screen.getByRole('button', { name: /^Bloquear$/i }));
    const dialogoBloqueo = screen.getByRole('dialog');
    const selectAplica = within(dialogoBloqueo).getByLabelText(/Aplica a/i);
    expect(within(selectAplica).queryByRole('option', { name: /Todo el negocio/i })).not.toBeInTheDocument();
    expect(selectAplica).toHaveValue(EMPLEADO.profesionalId);
  });

  it('crea una cita y un bloqueo desde la agenda y navega la rejilla con una parada de Tab por columna y flechas', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa({ usuarioInicial: ADMIN, citasPanelIniciales: [] });

    // Fecha fija martes 2026-05-12 donde trabajan Paola e Iván
    renderizarApp(api, { rutaInicial: '/panel/agenda?fecha=2026-05-12' });

    const botonLibrePaola = await screen.findByRole('button', {
      name: /Horario libre con Paola Canché.*de 10:00 a 11:00/i,
    });
    const segundoLibrePaola = screen.getByRole('button', {
      name: /Horario libre con Paola Canché.*de 11:00 a 12:00/i,
    });
    expect(botonLibrePaola).toHaveAttribute('tabindex', '0');
    expect(segundoLibrePaola).toHaveAttribute('tabindex', '-1');

    botonLibrePaola.focus();
    await usuario.keyboard('{ArrowDown}');
    expect(segundoLibrePaola).toHaveFocus();
    expect(segundoLibrePaola).toHaveAttribute('tabindex', '0');
    expect(botonLibrePaola).toHaveAttribute('tabindex', '-1');

    // Crea una cita nueva
    await usuario.click(screen.getByRole('button', { name: /Nueva cita/i }));
    const dialogo = screen.getByRole('dialog');
    await usuario.selectOptions(within(dialogo).getByLabelText(/Servicio/i), '00000001-0000-4000-8000-000000000004');
    // Al elegir Manicure, Profesional debe filtrarse a Lucía Uc
    const selectProf = within(dialogo).getByLabelText(/Profesional/i);
    expect(selectProf).toHaveValue('00000002-0000-4000-8000-000000000003');
    expect(within(selectProf).queryByRole('option', { name: /Iván Pech/i })).not.toBeInTheDocument();

    await usuario.type(within(dialogo).getByLabelText(/Nombre del cliente/i), 'Elena Prueba');
    await usuario.type(within(dialogo).getByLabelText(/Teléfono/i), '9995550113');
    await usuario.click(within(dialogo).getByRole('button', { name: /Crear cita/i }));

    expect(await screen.findByRole('button', { name: /Elena Prueba.*Manicure/i })).toBeInTheDocument();

    // Crea un bloqueo y verifica que aparece en la agenda
    await usuario.click(screen.getByRole('button', { name: /^Bloquear$/i }));
    const dialogoBloq = screen.getByRole('dialog');
    await usuario.type(within(dialogoBloq).getByLabelText(/Motivo/i), 'Junta interna');
    await usuario.click(within(dialogoBloq).getByRole('button', { name: /Guardar bloqueo/i }));

    expect(await screen.findAllByText('Junta interna')).not.toHaveLength(0);
  });

  it('muestra clientes como filas de lista en pantallas menores de 700 px', async () => {
    const matchOriginal = window.matchMedia;
    window.matchMedia = vi.fn<(query: string) => MediaQueryList>().mockImplementation((query: string) => ({
      matches: query.includes('700px'),
      media: query,
      onchange: null,
      addEventListener: vi.fn<() => void>(),
      removeEventListener: vi.fn<() => void>(),
      addListener: vi.fn<() => void>(),
      removeListener: vi.fn<() => void>(),
      dispatchEvent: vi.fn<() => boolean>(() => false),
    }));

    try {
      const { api } = crearApiFalsa({ usuarioInicial: ADMIN });
      renderizarApp(api, { rutaInicial: '/panel/clientes' });

      expect(await screen.findByRole('list', { name: /Lista de clientes/i })).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    } finally {
      window.matchMedia = matchOriginal;
    }
  });

  it('muestra alerta sin esqueletos cuando el rango del Resumen es inválido y formatea el eje como «dd mes»', async () => {
    const { api } = crearApiFalsa({ usuarioInicial: ADMIN });
    renderizarApp(api, { rutaInicial: '/panel/resumen?desde=2026-11-27&hasta=2026-11-29' });

    expect(await screen.findByText('27 nov')).toBeInTheDocument();
    expect(screen.queryByText('11-27')).not.toBeInTheDocument();

    // Invertir fechas: desde > hasta
    const inputDesde = screen.getByLabelText(/^Desde$/i);
    fireEvent.change(inputDesde, { target: { value: '2026-12-10' } });

    expect(await screen.findByText(/debe ser igual o posterior a «Desde» para calcular el resumen/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Cargando indicadores/i)).not.toBeInTheDocument();
  });

  it('en Equipo muestra errores de tramos inválidos y permite guardar horarios hasta las 24:00', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa({ usuarioInicial: ADMIN });
    renderizarApp(api, { rutaInicial: '/panel/equipo' });

    await usuario.click(await screen.findByRole('button', { name: /Nuevo profesional/i }));
    const dialogo = screen.getByRole('dialog');

    await usuario.type(within(dialogo).getByLabelText(/^Nombre$/i), 'Carlos Turno');
    // Añade tramo el lunes
    const botonesAnadir = within(dialogo).getAllByRole('button', { name: /Añadir tramo/i });
    await usuario.click(botonesAnadir[0]!);

    const inicioLunes = within(dialogo).getByLabelText(/Inicio Lunes/i);
    const finLunes = within(dialogo).getByLabelText(/Fin Lunes/i);

    // Tramo inválido 16:00 a 14:00 debe mostrar alerta general (no fallar en silencio)
    await usuario.clear(inicioLunes);
    await usuario.type(inicioLunes, '16:00');
    await usuario.clear(finLunes);
    await usuario.type(finLunes, '14:00');
    await usuario.click(within(dialogo).getByRole('button', { name: /Guardar profesional/i }));

    expect(await within(dialogo).findByText(/Horario de lunes: Debe terminar después de empezar/i)).toBeInTheDocument();

    // Corrige a 16:00 – 24:00 y guarda
    await usuario.clear(finLunes);
    await usuario.type(finLunes, '24:00');
    await usuario.click(within(dialogo).getByRole('button', { name: /Guardar profesional/i }));

    expect(await screen.findByText('Carlos Turno')).toBeInTheDocument();
    expect(api.admin.crearProfesional).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'Carlos Turno',
        horarios: [{ diaSemana: 1, inicioMin: 960, finMin: 1440 }],
      }),
    );
  });

  it('muestra la actividad con frases legibles en español y el año en la fecha', async () => {
    const { api } = crearApiFalsa({
      usuarioInicial: ADMIN,
      auditoriaInicial: ACCIONES.slice(0, 3).map((accion, idx) => ({
        id: `a-${idx}`,
        fecha: '2026-05-12T16:00:00.000Z',
        usuario: 'Renata Solís',
        accion,
        entidadId: `e-${idx}`,
        asunto: `cita #${idx + 1}`,
      })),
    });

    renderizarApp(api, { rutaInicial: '/panel/actividad' });

    expect(await screen.findByText('Renata Solís creó la cita #1.')).toBeInTheDocument();
    expect(screen.getByText('Renata Solís reprogramó la cita #2.')).toBeInTheDocument();
    expect(screen.getByText('Renata Solís canceló la cita #3.')).toBeInTheDocument();
    expect(screen.getAllByText(/2026/).length).toBeGreaterThanOrEqual(3);
  });
});
