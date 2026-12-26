import type { UsuarioSesion } from '@agenda/compartido';
import { screen, within } from '@testing-library/react';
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

describe('panel de administración y permisos', () => {
  it('redirige a /entrar cuando la sesión caduca y regresa a la misma ruta al volver a entrar', async () => {
    const usuario = userEvent.setup();
    const { api, fijarSesion } = crearApiFalsa({ usuarioInicial: ADMIN });

    // La primera llamada a clientes devuelve SIN_SESION (sesión caducada).
    const clientesMock = vi.mocked(api.panel.clientes);
    const respuestaOriginal = await clientesMock({ buscar: '', pagina: 1 });
    clientesMock.mockClear();
    clientesMock.mockRejectedValueOnce(new ErrorApi('SIN_SESION', 'Tu sesión expiró'));
    clientesMock.mockResolvedValue(respuestaOriginal);

    renderizarApp(api, { rutaInicial: '/panel/clientes' });

    // Debe llevarlo a /entrar automáticamente
    expect(await screen.findByRole('heading', { name: /Panel de administración/i })).toBeInTheDocument();

    fijarSesion(null);
    await usuario.type(screen.getByLabelText(/Correo electrónico/i), 'admin@flamboyan.example');
    await usuario.type(screen.getByLabelText(/Contraseña/i), 'demo-admin-2026');
    await usuario.click(screen.getByRole('button', { name: /Entrar al panel/i }));

    // Al entrar, regresa directamente a /panel/clientes
    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument();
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
    expect(within(navEmp).getByRole('link', { name: 'Clientes' })).toBeInTheDocument();
    expect(within(navEmp).getByRole('link', { name: 'Resumen' })).toBeInTheDocument();
    expect(within(navEmp).queryByRole('link', { name: 'Servicios' })).not.toBeInTheDocument();
    expect(within(navEmp).queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument();
    expect(within(navEmp).queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument();
    expect(within(navEmp).queryByRole('link', { name: 'Actividad' })).not.toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: /Sección reservada para administración/i })).toBeInTheDocument();
  });

  it('permite cambiar el estado de una cita desde la agenda y muestra la hora en la zona del negocio', async () => {
    const usuario = userEvent.setup();
    const { api, citaPanelBase } = crearApiFalsa({ usuarioInicial: ADMIN, zonaHoraria: 'America/Merida' });

    // Ajustamos la cita al día de hoy en Mérida para que aparezca en la vista inicial de Día.
    const hoyMerida = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
    const inicioHoy = `${hoyMerida}T16:00:00.000Z`; // 10:00 Mérida
    const finHoy = `${hoyMerida}T16:45:00.000Z`;
    const citaHoy = { ...citaPanelBase, inicio: inicioHoy, fin: finHoy };

    vi.mocked(api.panel.agenda).mockResolvedValue({ citas: [citaHoy], bloqueos: [] });
    vi.mocked(api.panel.editarCita).mockResolvedValue({ ...citaHoy, estado: 'ATENDIDA' });

    renderizarApp(api, { rutaInicial: '/panel/agenda' });

    const botonCita = await screen.findByRole('button', { name: /10:00.*Sofía Ejemplo/i });
    await usuario.click(botonCita);

    const dialogo = screen.getByRole('dialog');
    await usuario.click(within(dialogo).getByRole('button', { name: /Marcar atendida/i }));

    expect(api.panel.editarCita).toHaveBeenCalledWith(citaHoy.id, { estado: 'ATENDIDA' });
  });
});
