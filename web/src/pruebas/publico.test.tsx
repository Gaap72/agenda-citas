import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorApi } from '../api/api.ts';
import { crearApiFalsa, renderizarApp } from './auxiliar.tsx';

describe('flujo público de reservas y gestión de cita', () => {
  it('completa una reserva de principio a fin y muestra el aviso de guardar el enlace', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    renderizarApp(api, { rutaInicial: '/' });

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    await usuario.click(await screen.findByRole('button', { name: /Paola Canché/i }));
    await usuario.click(await screen.findByRole('button', { name: '10:00' }));

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Sofía Ejemplo');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '999 555 0101');
    await usuario.type(screen.getByLabelText(/Correo electrónico/i), 'sofia@correo.example');
    await usuario.type(screen.getByLabelText(/Nota para el negocio/i), 'Cabello largo');
    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));

    expect(await screen.findByRole('heading', { name: /Tu cita quedó confirmada/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copiar enlace/i })).toBeInTheDocument();
    expect(api.publico.reservar).toHaveBeenCalledTimes(1);
  });

  it('muestra errores de validación del contrato junto a cada campo sin enviar', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    renderizarApp(api, { rutaInicial: '/' });

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    await usuario.click(await screen.findByRole('button', { name: /Me da igual/i }));
    await usuario.click(await screen.findByRole('button', { name: '10:00' }));

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'A');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '123');
    await usuario.type(screen.getByLabelText(/Correo electrónico/i), 'no-es-correo');
    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));

    expect(await screen.findByText(/mínimo 2 caracteres/i)).toBeInTheDocument();
    expect(screen.getByText(/Escribe un teléfono de 10 dígitos/i)).toBeInTheDocument();
    expect(screen.getByText(/Correo no válido/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Teléfono/i)).toHaveAttribute('aria-invalid', 'true');
    expect(api.publico.reservar).not.toHaveBeenCalled();
  });

  it('conserva los datos escritos y recarga horarios cuando el hueco se ocupa a medio camino', async () => {
    const usuario = userEvent.setup();
    const { api, citaPublicaBase } = crearApiFalsa();

    const reservarMock = vi.mocked(api.publico.reservar);
    reservarMock.mockRejectedValueOnce(new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible'));
    reservarMock.mockResolvedValueOnce({
      token: 'token-recuperado',
      cita: { ...citaPublicaBase, inicio: '2026-05-13T22:00:00.000Z', nombre: 'Valeria Prueba' },
    });

    renderizarApp(api, { rutaInicial: '/' });

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    await usuario.click(await screen.findByRole('button', { name: /Paola Canché/i }));
    await usuario.click(await screen.findByRole('button', { name: '10:00' }));

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Valeria Prueba');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '9995550103');
    await usuario.type(screen.getByLabelText(/Nota para el negocio/i), 'Llego 5 min antes');
    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));

    // Regresa a horarios con aviso y disponibilidad recargada
    expect(await screen.findByText(/Ese horario se acaba de ocupar/i)).toBeInTheDocument();
    expect(api.publico.disponibilidad).toHaveBeenCalledTimes(2);

    // Elige la otra hora y verifica que todos sus datos siguen escritos
    await usuario.click(screen.getByRole('button', { name: '16:00' }));
    expect(screen.getByLabelText(/Nombre completo/i)).toHaveValue('Valeria Prueba');
    expect(screen.getByLabelText(/Teléfono/i)).toHaveValue('9995550103');
    expect(screen.getByLabelText(/Nota para el negocio/i)).toHaveValue('Llego 5 min antes');

    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));
    expect(await screen.findByRole('heading', { name: /Tu cita quedó confirmada/i })).toBeInTheDocument();
  });

  it('permite volver a pasos anteriores sin perder los datos escritos', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    renderizarApp(api, { rutaInicial: '/' });

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    await usuario.click(await screen.findByRole('button', { name: /Paola Canché/i }));
    await usuario.click(await screen.findByRole('button', { name: '10:00' }));

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Diego Muestra');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '9995550102');

    // Vuelve al paso de profesional usando el resumen persistente y vuelve a avanzar
    const resumen = screen.getByRole('navigation', { name: /Resumen de tu reserva/i });
    await usuario.click(within(resumen).getByRole('button', { name: /Profesional:/i }));
    await usuario.click(await screen.findByRole('button', { name: /Me da igual/i }));
    await usuario.click(await screen.findByRole('button', { name: '16:00' }));

    expect(screen.getByLabelText(/Nombre completo/i)).toHaveValue('Diego Muestra');
    expect(screen.getByLabelText(/Teléfono/i)).toHaveValue('9995550102');
  });

  it('permite cancelar la cita desde el enlace con diálogo de confirmación', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    renderizarApp(api, { rutaInicial: '/cita/tok-demo' });

    await usuario.click(await screen.findByRole('button', { name: /Cancelar cita/i }));
    const dialogo = screen.getByRole('dialog');
    await usuario.click(within(dialogo).getByRole('button', { name: /Sí, cancelar cita/i }));

    expect(api.publico.cancelar).toHaveBeenCalledWith('tok-demo');
    expect(await screen.findByText('Cancelada')).toBeInTheDocument();
  });

  it('explica por qué no se puede modificar fuera de plazo y muestra el teléfono del negocio', async () => {
    const { api, citaPublicaBase } = crearApiFalsa();
    vi.mocked(api.publico.cita).mockResolvedValueOnce({ ...citaPublicaBase, modificable: false });

    renderizarApp(api, { rutaInicial: '/cita/tok-plazo' });

    expect(await screen.findByText(/Ya no es posible cambiar ni cancelar esta cita en línea/i)).toBeInTheDocument();
    expect(screen.getByText(/3 horas/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /999 555 0100/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('button', { name: /Cancelar cita/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cambiar de hora/i })).not.toBeInTheDocument();
  });

  it('muestra las horas en la zona horaria del negocio aunque difiera de UTC o del dispositivo', async () => {
    // 2026-05-13T16:00:00.000Z son las 01:00 del día siguiente en Asia/Tokyo (UTC+9)
    const { api } = crearApiFalsa({ zonaHoraria: 'Asia/Tokyo' });
    renderizarApp(api, { rutaInicial: '/cita/tok-zona' });

    expect(await screen.findByText(/01:00 – 01:45/)).toBeInTheDocument();
  });
});
