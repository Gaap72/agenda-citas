// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearApp } from '../src/app.ts';
import { crearPrisma } from '../src/bd.ts';
import { DURACION_SESION_MS, hashClave, verificarClave } from '../src/lib/seguridad.ts';
import {
  ORIGEN,
  configPruebas,
  crearEntornoPruebas,
  crearNegocio,
  crearProfesional,
  crearServicio,
  crearUsuario,
  iniciarSesion,
  limpiarBd,
  merida,
} from './ayudantes.ts';

const { prisma, reloj, app } = crearEntornoPruebas();

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  reloj.fijar(merida('2027-01-04T08:00'));
  await limpiarBd(prisma);
  await crearNegocio(prisma);
});

describe('sesión, seguridad, CSRF, límites y archivos estáticos', () => {
  it('guarda parámetros scrypt en el hash y valida correctamente', async () => {
    const hash = await hashClave('mi-clave-segura-2026');
    expect(hash.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(await verificarClave('mi-clave-segura-2026', hash)).toBe(true);
    expect(await verificarClave('otra-clave-distinta', hash)).toBe(false);
  });

  it('gestiona cookie de sesión (con y sin Secure), hash en base, caducidad a 7 días y cierre', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', nombre: 'Renata' });
    await crearUsuario(prisma, {
      correo: 'inactivo@ejemplo.test',
      clave: 'clave-super-segura',
      activo: false,
    });

    // Sin sesión devuelve 200 con { usuario: null }.
    const vacia = await request(app).get('/api/sesion');
    expect(vacia.status).toBe(200);
    expect(vacia.body).toEqual({ usuario: null });

    // Credenciales erróneas, inexistentes o usuario inactivo -> 401 CREDENCIALES.
    expect(
      (await request(app).post('/api/sesion').set('Origin', ORIGEN).send({ correo: 'no@existe.test', clave: 'x' }))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/sesion')
          .set('Origin', ORIGEN)
          .send({ correo: 'admin@ejemplo.test', clave: 'incorrecta' })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/sesion')
          .set('Origin', ORIGEN)
          .send({ correo: 'inactivo@ejemplo.test', clave: 'clave-super-segura' })
      ).status,
    ).toBe(401);

    // Inicio de sesión válido con cookieSegura: false (no lleva Secure).
    const entrar = await request(app)
      .post('/api/sesion')
      .set('Origin', ORIGEN)
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(entrar.status).toBe(200);
    expect(entrar.body.usuario).toMatchObject({ correo: 'admin@ejemplo.test', nombre: 'Renata', rol: 'ADMIN' });
    expect(entrar.body.usuario).not.toHaveProperty('claveHash');

    const setCookie = entrar.headers['set-cookie'];
    const cabeceraCookie = Array.isArray(setCookie) ? setCookie[0]! : String(setCookie);
    expect(cabeceraCookie).toContain('HttpOnly');
    expect(cabeceraCookie).toContain('SameSite=Lax');
    expect(cabeceraCookie).toContain('Path=/');
    expect(cabeceraCookie).not.toContain('Secure');

    // Con cookieSegura: true sí lleva el atributo Secure.
    const appSegura = crearApp({
      prisma,
      reloj,
      config: configPruebas({ cookieSegura: true, origenPublico: 'https://citas.ejemplo.test' }),
    });
    const entrarSegura = await request(appSegura)
      .post('/api/sesion')
      .set('Origin', 'https://citas.ejemplo.test')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(entrarSegura.status).toBe(200);
    const cookieSegura = Array.isArray(entrarSegura.headers['set-cookie'])
      ? entrarSegura.headers['set-cookie'][0]!
      : String(entrarSegura.headers['set-cookie']);
    expect(cookieSegura).toContain('Secure');

    const cookie = cabeceraCookie.split(';')[0]!;
    const tokenPlano = cookie.split('=')[1]!;
    const sesionBd = await prisma.sesion.findFirstOrThrow();
    expect(sesionBd.tokenHash).not.toBe(tokenPlano);
    expect(sesionBd.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    // Antes de los 7 días sigue vigente.
    reloj.avanzarMs(DURACION_SESION_MS - 60_000);
    const vigente = await request(app).get('/api/sesion').set('Cookie', cookie);
    expect(vigente.status).toBe(200);
    expect(vigente.body.usuario.correo).toBe('admin@ejemplo.test');

    // Al cumplir los 7 días caduca.
    reloj.avanzarMs(60_000);
    const caducada = await request(app).get('/api/sesion').set('Cookie', cookie);
    expect(caducada.status).toBe(200);
    expect(caducada.body).toEqual({ usuario: null });

    const panelSinSesion = await request(app).get('/api/panel/negocio').set('Cookie', cookie);
    expect(panelSinSesion.status).toBe(401);
    expect(panelSinSesion.body.error.codigo).toBe('SIN_SESION');

    // Nueva sesión y cierre explícito con DELETE /api/sesion.
    const cookie2 = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');
    const salir = await request(app).delete('/api/sesion').set('Origin', ORIGEN).set('Cookie', cookie2);
    expect(salir.status).toBe(204);

    const despuesSalir = await request(app).get('/api/sesion').set('Cookie', cookie2);
    expect(despuesSalir.body).toEqual({ usuario: null });
  });

  it('protege métodos que modifican con CSRF (Origin, Origin: null, subdominios y Sec-Fetch-Site)', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });

    const appProd = crearApp({
      prisma,
      reloj,
      config: configPruebas({ origenPublico: 'https://ejemplo.test' }),
    });

    // Sin Origin ni Sec-Fetch-Site -> 403.
    const sinCabeceras = await request(appProd)
      .post('/api/sesion')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(sinCabeceras.status).toBe(403);
    expect(sinCabeceras.body.error.codigo).toBe('SIN_PERMISO');

    // Origin externo, Origin: null y subdominios -> 403.
    for (const origenMalo of [
      'https://otro-sitio.example',
      'null',
      'https://sub.ejemplo.test',
      'https://ejemplo.test.atacante.example',
      'http://ejemplo.test',
    ]) {
      const r = await request(appProd)
        .post('/api/sesion')
        .set('Origin', origenMalo)
        .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
    }

    // Sec-Fetch-Site: cross-site -> 403 incluso si viene solo o con Origin.
    const crossSite = await request(appProd)
      .post('/api/sesion')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(crossSite.status).toBe(403);

    // Sec-Fetch-Site: same-origin sin Origin -> permitido.
    const sameOrigin = await request(appProd)
      .post('/api/sesion')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(sameOrigin.status).toBe(200);
  });

  it('aplica cabeceras helmet con CSP estricta (sin upgrade-insecure-requests por HTTP), límite 50 KB y JSON inválido', async () => {
    const resHttp = await request(app).get('/api/publico/negocio');
    expect(resHttp.headers['x-powered-by']).toBeUndefined();
    const cspHttp = String(resHttp.headers['content-security-policy'] ?? '');
    expect(cspHttp).toContain("script-src 'self'");
    expect(cspHttp).not.toContain('unsafe-inline');
    expect(cspHttp).not.toContain('upgrade-insecure-requests');

    // Con cookieSegura: true sí incluye upgrade-insecure-requests.
    const appHttps = crearApp({ prisma, reloj, config: configPruebas({ cookieSegura: true }) });
    const resHttps = await request(appHttps).get('/api/publico/negocio');
    const cspHttps = String(resHttps.headers['content-security-policy'] ?? '');
    expect(cspHttps).toContain('upgrade-insecure-requests');

    const grande = 'a'.repeat(60_000);
    const resGrande = await request(app)
      .post('/api/sesion')
      .set('Origin', ORIGEN)
      .send({ correo: 'a@b.test', clave: grande });
    expect(resGrande.status).toBe(413);
    expect(resGrande.body.error.codigo).toBe('DATOS_NO_VALIDOS');

    const jsonMal = await request(app)
      .post('/api/sesion')
      .set('Origin', ORIGEN)
      .set('Content-Type', 'application/json')
      .send('{invalido');
    expect(jsonMal.status).toBe(400);
    expect(jsonMal.body.error.codigo).toBe('DATOS_NO_VALIDOS');
  });

  it('aplica límites de tasa y respeta X-Forwarded-For solo cuando proxiesConfiables > 0', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    const srv = await crearServicio(prisma, { duracionMin: 30 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Ana',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }],
    });

    const appSinProxy = crearApp({
      prisma,
      reloj,
      config: configPruebas({
        proxiesConfiables: 0,
        limites: {
          sesion: { ventanaMs: 60_000, max: 2 },
          reservas: { ventanaMs: 60_000, max: 2 },
          publico: { ventanaMs: 60_000, max: 100 },
        },
      }),
    });

    // Los inicios exitosos no consumen el límite de intentos fallidos.
    const ok1 = await request(appSinProxy)
      .post('/api/sesion')
      .set('Origin', ORIGEN)
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(ok1.status).toBe(200);

    // Con proxiesConfiables: 0 se ignora X-Forwarded-For: IPs falsas distintas comparten el límite.
    for (let i = 0; i < 2; i += 1) {
      const fallo = await request(appSinProxy)
        .post('/api/sesion')
        .set('Origin', ORIGEN)
        .set('X-Forwarded-For', `198.51.100.${i + 1}`)
        .send({ correo: 'admin@ejemplo.test', clave: 'mala' });
      expect(fallo.status).toBe(401);
    }
    const bloqueado = await request(appSinProxy)
      .post('/api/sesion')
      .set('Origin', ORIGEN)
      .set('X-Forwarded-For', '198.51.100.99')
      .send({ correo: 'admin@ejemplo.test', clave: 'mala' });
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.body.error.codigo).toBe('DEMASIADOS_INTENTOS');

    // Con proxiesConfiables: 1 se usa X-Forwarded-For: cada IP tiene su propio contador.
    const appConProxy = crearApp({
      prisma,
      reloj,
      config: configPruebas({
        proxiesConfiables: 1,
        limites: {
          sesion: { ventanaMs: 60_000, max: 1 },
          reservas: { ventanaMs: 60_000, max: 2 },
          publico: { ventanaMs: 60_000, max: 100 },
        },
      }),
    });
    expect(
      (
        await request(appConProxy)
          .post('/api/sesion')
          .set('Origin', ORIGEN)
          .set('X-Forwarded-For', '203.0.113.10')
          .send({ correo: 'admin@ejemplo.test', clave: 'mala' })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(appConProxy)
          .post('/api/sesion')
          .set('Origin', ORIGEN)
          .set('X-Forwarded-For', '203.0.113.10')
          .send({ correo: 'admin@ejemplo.test', clave: 'mala' })
      ).status,
    ).toBe(429);
    // Otra IP no queda bloqueada.
    expect(
      (
        await request(appConProxy)
          .post('/api/sesion')
          .set('Origin', ORIGEN)
          .set('X-Forwarded-For', '203.0.113.20')
          .send({ correo: 'admin@ejemplo.test', clave: 'mala' })
      ).status,
    ).toBe(401);

    // Reservas: 2 permitidas, la 3.ª da 429.
    for (let i = 0; i < 2; i += 1) {
      const hora = String(9 + i).padStart(2, '0');
      const r = await request(appSinProxy)
        .post('/api/publico/citas')
        .set('Origin', ORIGEN)
        .send({
          servicioId: srv.id,
          profesionalId: prof.id,
          inicio: merida(`2027-01-05T${hora}:00`).toISOString(),
          cliente: { nombre: `Persona ${i}`, telefono: `999888000${i}` },
        });
      expect(r.status).toBe(201);
    }
    const tercera = await request(appSinProxy)
      .post('/api/publico/citas')
      .set('Origin', ORIGEN)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-05T11:00').toISOString(),
        cliente: { nombre: 'Persona 3', telefono: '9998880003' },
      });
    expect(tercera.status).toBe(429);
    expect(tercera.body.error.codigo).toBe('DEMASIADOS_INTENTOS');
  });

  it('sirve web/dist en producción con caché larga en assets y no-cache en index.html', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'agenda-web-dist-'));
    try {
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body>Agenda</body></html>');
      writeFileSync(join(dir, 'assets', 'app-abc123.js'), 'console.log("ok");');

      const appProd = crearApp({
        prisma,
        reloj,
        config: configPruebas({ entorno: 'production', cookieSegura: true, carpetaWeb: dir }),
      });

      const asset = await request(appProd).get('/assets/app-abc123.js');
      expect(asset.status).toBe(200);
      expect(asset.headers['cache-control']).toContain('immutable');
      expect(asset.headers['cache-control']).toContain('max-age=31536000');

      const spa = await request(appProd).get('/panel/agenda');
      expect(spa.status).toBe(200);
      expect(spa.headers['cache-control']).toBe('no-cache');
      expect(spa.text).toContain('Agenda');

      const api404 = await request(appProd).get('/api/inexistente');
      expect(api404.status).toBe(404);
      expect(api404.body.error.codigo).toBe('NO_ENCONTRADO');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('registra en 500 la ruta completa del módulo, líneas at de la pila sin el mensaje y responde 503 en /api/salud si la BD cae', async () => {
    const prismaCaido = crearPrisma('postgresql://agenda:agenda@127.0.0.1:1/agenda');
    const espiaError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const appCaida = crearApp({ prisma: prismaCaido, reloj, config: configPruebas() });
      const resSalud = await request(appCaida).get('/api/salud');
      expect(resSalud.status).toBe(503);
      expect(resSalud.body).toEqual({ estado: 'error' });

      // Provocamos un 500 en una ruta anidada de /api/publico/citas/:token para comprobar el registro.
      const res500 = await request(appCaida).get('/api/publico/citas/token-secreto-no-registrar');
      expect(res500.status).toBe(500);
      expect(res500.body.error.codigo).toBe('ERROR_INTERNO');

      expect(espiaError).toHaveBeenCalled();
      const linea = String(espiaError.mock.calls[0]?.[0] ?? '');
      expect(linea).not.toContain('token-secreto-no-registrar');
      const registro = JSON.parse(linea) as { ruta: string; pila?: string[] };
      expect(registro.ruta).toBe('/api/publico/citas/:token');
      expect(Array.isArray(registro.pila)).toBe(true);
      expect(registro.pila!.length).toBeGreaterThan(0);
      expect(registro.pila!.every((l) => l.startsWith('at '))).toBe(true);
    } finally {
      espiaError.mockRestore();
      await prismaCaido.$disconnect();
    }
  });
});
