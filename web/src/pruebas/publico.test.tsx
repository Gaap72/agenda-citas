// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorApi } from '../api/api.ts';
import { crearRutas } from '../app/rutas.tsx';
import { crearApiFalsa, renderizarApp } from './auxiliar.tsx';

describe('flujo público de reservas y gestión de cita', () => {
  it('completa una reserva de principio a fin, muestra un solo resumen en el último paso y el pie con ciudad', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    renderizarApp(api, { rutaInicial: '/' });

    expect(await screen.findByText(/Horarios en hora de Mérida/i)).toBeInTheDocument();

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    await usuario.click(await screen.findByRole('button', { name: /Paola Canché/i }));
    await usuario.click(await screen.findByRole('button', { name: '10:00' }));

    // Un solo resumen y un solo botón para volver al horario
    expect(screen.getAllByRole('navigation', { name: /Resumen de tu reserva/i })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Volver a horarios/i })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Cambiar horario/i })).not.toBeInTheDocument();

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Sofía Ejemplo');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '999 555 0101');
    await usuario.type(screen.getByLabelText(/Correo electrónico/i), 'sofia@correo.example');
    await usuario.type(screen.getByLabelText(/Nota para el negocio/i), 'Cabello largo');
    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));

    expect(await screen.findByRole('heading', { name: /Tu cita quedó confirmada/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copiar enlace/i })).toBeInTheDocument();
    expect(api.publico.reservar).toHaveBeenCalledTimes(1);
  });

  it('al recargar tras reservar y cancelar muestra el estado real cancelado y no el aviso de confirmación', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    const vista = renderizarApp(api, { rutaInicial: '/' });

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    await usuario.click(await screen.findByRole('button', { name: /Paola Canché/i }));
    await usuario.click(await screen.findByRole('button', { name: '10:00' }));

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Sofía Ejemplo');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '999 555 0101');
    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));

    expect(await screen.findByRole('heading', { name: /Tu cita quedó confirmada/i })).toBeInTheDocument();
    const rutaCita = vista.enrutador.state.location.pathname;

    // Cancela la cita
    await usuario.click(screen.getByRole('button', { name: /Cancelar cita/i }));
    const dialogo = screen.getByRole('dialog');
    await usuario.click(within(dialogo).getByRole('button', { name: /Sí, cancelar cita/i }));
    expect(await screen.findByText('Cancelada')).toBeInTheDocument();

    // Simula F5: nuevo QueryClient y recarga de la misma ruta
    vista.unmount();
    renderizarApp(api, { rutaInicial: rutaCita });

    expect(await screen.findByText('Cancelada')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Tu cita quedó confirmada/i })).not.toBeInTheDocument();
  });

  it('muestra errores de validación en español junto a cada campo, enfoca el primero y muestra errores sin control en alerta', async () => {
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
    await waitFor(() => expect(screen.getByLabelText(/Nombre completo/i)).toHaveFocus());
    expect(api.publico.reservar).not.toHaveBeenCalled();

    // Error del servidor en un campo sin control propio (inicio) debe verse en la alerta general
    vi.mocked(api.publico.reservar).mockRejectedValueOnce(
      new ErrorApi('DATOS_NO_VALIDOS', 'Datos inválidos', { inicio: 'La hora seleccionada ya pasó' }),
    );
    await usuario.clear(screen.getByLabelText(/Nombre completo/i));
    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Sofía Ejemplo');
    await usuario.clear(screen.getByLabelText(/Teléfono/i));
    await usuario.type(screen.getByLabelText(/Teléfono/i), '9995550101');
    await usuario.clear(screen.getByLabelText(/Correo electrónico/i));
    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));

    expect(await screen.findByText('La hora seleccionada ya pasó')).toBeInTheDocument();
  });

  it('conserva los datos escritos y elimina el hueco ocupado al recargar disponibilidad tras un conflicto', async () => {
    const usuario = userEvent.setup();
    const { api, iniciosOcupados } = crearApiFalsa();

    const reservarOriginal = api.publico.reservar;
    vi.mocked(api.publico.reservar).mockImplementationOnce(async (datos) => {
      iniciosOcupados.add(datos.inicio);
      throw new ErrorApi('HUECO_OCUPADO', 'Ese horario ya no está disponible');
    });
    vi.mocked(api.publico.reservar).mockImplementationOnce(reservarOriginal);

    renderizarApp(api, { rutaInicial: '/' });

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    await usuario.click(await screen.findByRole('button', { name: /Paola Canché/i }));
    await usuario.click(await screen.findByRole('button', { name: '10:00' }));

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Valeria Prueba');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '9995550103');
    await usuario.type(screen.getByLabelText(/Nota para el negocio/i), 'Llego 5 min antes');
    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));

    // Regresa a horarios, el aviso aparece y el botón de las 10:00 ya no se ofrece
    expect(await screen.findByText(/Ese horario se acaba de ocupar/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: '10:00' })).not.toBeInTheDocument());

    await usuario.click(screen.getByRole('button', { name: '16:00' }));
    expect(screen.getByLabelText(/Nombre completo/i)).toHaveValue('Valeria Prueba');
    expect(screen.getByLabelText(/Teléfono/i)).toHaveValue('9995550103');
    expect(screen.getByLabelText(/Nota para el negocio/i)).toHaveValue('Llego 5 min antes');

    await usuario.click(screen.getByRole('button', { name: /Confirmar cita/i }));
    expect(await screen.findByRole('heading', { name: /Tu cita quedó confirmada/i })).toBeInTheDocument();
  });

  it('guarda cada paso en el historial, conserva el día elegido y regresa al primer paso faltante al recargar sin datos', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    const { enrutador } = renderizarApp(api, { rutaInicial: '/' });

    await usuario.click(await screen.findByRole('button', { name: /Corte de cabello/i }));
    expect(enrutador.state.location.search).toBe('?paso=profesional');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /¿Con quién prefieres atenderte/i })).toHaveFocus(),
    );

    await usuario.click(await screen.findByRole('button', { name: /Paola Canché/i }));
    expect(enrutador.state.location.search).toBe('?paso=horario');

    // Cambia al jueves 14 y elige 11:00
    await usuario.click(await screen.findByRole('button', { name: /jueves, 14 de mayo/i }));
    await usuario.click(await screen.findByRole('button', { name: '11:00' }));
    expect(enrutador.state.location.search).toBe('?paso=datos');

    await usuario.type(screen.getByLabelText(/Nombre completo/i), 'Diego Muestra');
    await usuario.type(screen.getByLabelText(/Teléfono/i), '9995550102');

    // Simula el botón «Atrás» del navegador
    await enrutador.navigate(-1);
    expect(await screen.findByRole('heading', { name: /Elige día y hora/i })).toBeInTheDocument();
    // Debe abrir directamente el jueves 14 elegido (11:00 visible), no el primer día
    expect(await screen.findByRole('button', { name: '11:00' })).toHaveAttribute('aria-pressed', 'true');

    // Avanza de nuevo y los datos siguen intactos
    await usuario.click(screen.getByRole('button', { name: '11:00' }));
    expect(screen.getByLabelText(/Nombre completo/i)).toHaveValue('Diego Muestra');
    expect(screen.getByLabelText(/Teléfono/i)).toHaveValue('9995550102');
  });

  it('vuelve al paso de servicio si se abre directamente ?paso=datos sin selección previa', async () => {
    const { api } = crearApiFalsa();
    const { enrutador } = renderizarApp(api, { rutaInicial: '/?paso=datos' });

    expect(await screen.findByRole('heading', { name: /1\. Elige un servicio/i })).toBeInTheDocument();
    await waitFor(() => expect(enrutador.state.location.search).toBe(''));
  });

  it('permite reprogramar una cita en línea con disponibilidadCambio y muestra el nuevo horario elegido al cambiar de día', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    renderizarApp(api, { rutaInicial: '/cita/tok-demo' });

    await usuario.click(await screen.findByRole('button', { name: /Cambiar de hora/i }));
    const dialogo = screen.getByRole('dialog');

    // Elige miércoles 16:00 y luego cambia la vista al jueves 14
    await usuario.click(await within(dialogo).findByRole('button', { name: '16:00' }));
    await usuario.click(within(dialogo).getByRole('button', { name: /jueves, 14 de mayo/i }));

    // Debe indicar explícitamente el día y hora que se va a confirmar
    expect(within(dialogo).getByText(/Nuevo horario:/i)).toBeInTheDocument();
    expect(within(dialogo).getByText(/miércoles, 13 de mayo · 16:00/i)).toBeInTheDocument();

    await usuario.click(within(dialogo).getByRole('button', { name: /Confirmar nuevo horario/i }));

    expect(api.publico.disponibilidadCambio).toHaveBeenCalled();
    expect(api.publico.reprogramar).toHaveBeenCalledWith('tok-demo', {
      inicio: '2026-05-13T22:00:00.000Z',
      profesionalId: expect.any(String),
    });
    expect(await screen.findByText(/16:00 – 16:45/)).toBeInTheDocument();
  });

  it('no muestra horas con zona inventada cuando falla la carga de negocio en el enlace de la cita', async () => {
    const { api } = crearApiFalsa();
    vi.mocked(api.publico.negocio).mockRejectedValueOnce(new ErrorApi('ERROR_INTERNO', 'Servidor no disponible'));

    renderizarApp(api, { rutaInicial: '/cita/tok-demo' });

    expect(await screen.findByRole('heading', { name: /No pudimos cargar tu cita/i })).toBeInTheDocument();
    expect(screen.queryByText(/10:00 – 10:45/)).not.toBeInTheDocument();
  });

  it('explica por qué no se puede modificar fuera de plazo y muestra el teléfono del negocio', async () => {
    const { api } = crearApiFalsa();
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

  it('en producción con modoDemo activo muestra la franja sin botón de reiniciar y los accesos de demostración en /entrar', async () => {
    const { api } = crearApiFalsa({ modoDemo: true });
    renderizarApp(api, { rutaInicial: '/entrar', esDemo: false });

    expect(
      await screen.findByText(/Demostración con datos ficticios que se renuevan solos/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reiniciar datos/i })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Prueba el panel con un clic' })).toBeInTheDocument();
    // Cada botón dice a quién corresponde: dos «Usar acceso» iguales no se distinguen con un lector de pantalla.
    expect(screen.getByRole('button', { name: 'Entrar como Renata' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar como Paola' })).toBeInTheDocument();
  });

  it('el enlace «Ir al contenido principal» enfoca <main> sin romper la ruta con enrutador hash', async () => {
    const usuario = userEvent.setup();
    const { api } = crearApiFalsa();
    const { enrutador } = renderizarApp(api, { rutaInicial: '/', esDemo: true, usarHash: true });

    await screen.findByRole('heading', { name: /Reserva tu cita/i });
    const enlaceSaltar = screen.getByRole('link', { name: /Ir al contenido principal/i });
    await usuario.click(enlaceSaltar);

    expect(document.getElementById('contenido-principal')).toHaveFocus();
    expect(enrutador.state.location.pathname).toBe('/');
    expect(screen.queryByText(/No encontramos esta página/i)).not.toBeInTheDocument();
  });

  it('muestra la pantalla de error en español cuando falla una ruta', async () => {
    const { api } = crearApiFalsa();
    const rutas = crearRutas();
    const raiz = rutas[0]!;
    function ComponenteRoto(): null {
      throw new Error('Error simulado de módulo');
    }
    raiz.children = [{ path: 'fallo', element: <ComponenteRoto /> }, ...(raiz.children ?? [])];

    const consolaError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      renderizarApp(api, { rutaInicial: '/fallo', rutasPersonalizadas: rutas });
      expect(await screen.findByRole('heading', { name: /Algo salió mal al cargar esta página/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Volver al inicio/i })).toBeInTheDocument();
    } finally {
      consolaError.mockRestore();
    }
  });
});
