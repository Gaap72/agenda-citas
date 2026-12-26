// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { describe, expect, it, vi } from 'vitest';
import { ErrorApi } from '../api/api.ts';
import { crearApiHttp } from '../api/http.ts';

function respuestaJson(datos: unknown, status = 200): Response {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('cliente HTTP (crearApiHttp)', () => {
  it('usa la base y la función fetch personalizadas y construye rutas y consultas correctamente', async () => {
    const fetchFalso = vi.fn<typeof fetch>(async (url) => {
      const ruta = String(url);
      if (ruta.endsWith('/calendario.ics')) {
        return new Response('BEGIN:VCALENDAR', { status: 200 });
      }
      if (ruta.includes('/sesion') && !ruta.includes('entrar')) {
        return respuestaJson({ usuario: null });
      }
      return respuestaJson({ ok: true });
    });

    const api = crearApiHttp({ base: 'https://ejemplo.test/api/', fetch: fetchFalso });

    await api.publico.negocio();
    expect(fetchFalso).toHaveBeenLastCalledWith(
      'https://ejemplo.test/api/publico/negocio',
      expect.objectContaining({ credentials: 'same-origin' }),
    );

    await api.publico.disponibilidadCambio('tok/1', {
      profesionalId: 'p-1',
      desde: '2026-05-12',
      dias: 7,
    });
    expect(fetchFalso).toHaveBeenLastCalledWith(
      'https://ejemplo.test/api/publico/citas/tok%2F1/disponibilidad?profesionalId=p-1&desde=2026-05-12&dias=7',
      expect.objectContaining({ credentials: 'same-origin' }),
    );

    const ics = await api.publico.calendario('tok/1');
    expect(ics).toBe('BEGIN:VCALENDAR');

    await api.panel.editarCita('c-1', { estado: 'ATENDIDA', notasInternas: 'Listo' });
    const [urlEditar, initEditar] = fetchFalso.mock.calls.at(-1)!;
    expect(urlEditar).toBe('https://ejemplo.test/api/panel/citas/c-1');
    expect(initEditar?.method).toBe('PATCH');
    expect(initEditar?.body).toBe(JSON.stringify({ estado: 'ATENDIDA', notasInternas: 'Listo' }));

    await api.panel.borrarBloqueo('b-1');
    expect(fetchFalso).toHaveBeenLastCalledWith(
      'https://ejemplo.test/api/panel/bloqueos/b-1',
      expect.objectContaining({ method: 'DELETE' }),
    );

    const sesion = await api.sesion.actual();
    expect(sesion).toBeNull();
  });

  it('traduce errores estructurados del servidor, códigos HTTP sin JSON y fallos de red a ErrorApi', async () => {
    const fetchFalso = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        respuestaJson(
          { error: { codigo: 'DATOS_NO_VALIDOS', mensaje: 'Revisa los datos', campos: { 'cliente.telefono': 'Inválido' } } },
          400,
        ),
      )
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      .mockResolvedValueOnce(new Response('Forbidden', { status: 403 }))
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const api = crearApiHttp({ base: '/api', fetch: fetchFalso });

    const fallo = await api.publico.negocio().catch((e: unknown) => e);
    expect(fallo).toBeInstanceOf(ErrorApi);
    expect(fallo).toMatchObject({
      codigo: 'DATOS_NO_VALIDOS',
      campos: { 'cliente.telefono': 'Inválido' },
    });

    await expect(api.publico.negocio()).rejects.toMatchObject({ codigo: 'SIN_SESION' });
    await expect(api.publico.negocio()).rejects.toMatchObject({ codigo: 'SIN_PERMISO' });
    await expect(api.publico.negocio()).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
    await expect(api.publico.negocio()).rejects.toMatchObject({ codigo: 'SIN_CONEXION' });
  });
});
