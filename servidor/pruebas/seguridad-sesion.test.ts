import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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

  it('gestiona cookie de sesión, hash en base, caducidad a 7 días con el reloj inyectado y cierre', async () => {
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

    // Inicio de sesión válido.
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

  it('protege métodos que modifican con CSRF (Origin / Sec-Fetch-Site)', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });

    // Sin Origin ni Sec-Fetch-Site -> 403.
    const sinCabeceras = await request(app)
      .post('/api/sesion')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(sinCabeceras.status).toBe(403);
    expect(sinCabeceras.body.error.codigo).toBe('SIN_PERMISO');

    // Origin externo -> 403.
    const origenExterno = await request(app)
      .post('/api/sesion')
      .set('Origin', 'https://otro-sitio.example')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(origenExterno.status).toBe(403);

    // Sec-Fetch-Site: cross-site -> 403 incluso si viene solo.
    const crossSite = await request(app)
      .post('/api/sesion')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(crossSite.status).toBe(403);

    // Sec-Fetch-Site: same-origin sin Origin -> permitido.
    const sameOrigin = await request(app)
      .post('/api/sesion')
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(sameOrigin.status).toBe(200);
  });

  it('aplica cabeceras helmet con CSP estricta, límite de cuerpo 50 KB y JSON inválido', async () => {
    const res = await request(app).get('/api/publico/negocio');
    expect(res.headers['x-powered-by']).toBeUndefined();
    const csp = String(res.headers['content-security-policy'] ?? '');
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-inline');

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

  it('aplica límites de tasa configurables en inicio de sesión y reservas', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    const srv = await crearServicio(prisma, { duracionMin: 30 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Ana',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }],
    });

    const appLimitada = crearApp({
      prisma,
      reloj,
      config: configPruebas({
        limites: {
          sesion: { ventanaMs: 60_000, max: 2 },
          reservas: { ventanaMs: 60_000, max: 2 },
          publico: { ventanaMs: 60_000, max: 100 },
        },
      }),
    });

    // Los inicios exitosos no consumen el límite de intentos fallidos.
    const ok1 = await request(appLimitada)
      .post('/api/sesion')
      .set('Origin', ORIGEN)
      .send({ correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    expect(ok1.status).toBe(200);

    // 2 fallos permitidos, el 3.º da 429 DEMASIADOS_INTENTOS.
    for (let i = 0; i < 2; i += 1) {
      const fallo = await request(appLimitada)
        .post('/api/sesion')
        .set('Origin', ORIGEN)
        .send({ correo: 'admin@ejemplo.test', clave: 'mala' });
      expect(fallo.status).toBe(401);
    }
    const bloqueado = await request(appLimitada)
      .post('/api/sesion')
      .set('Origin', ORIGEN)
      .send({ correo: 'admin@ejemplo.test', clave: 'mala' });
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.body.error.codigo).toBe('DEMASIADOS_INTENTOS');

    // Reservas: 2 permitidas, la 3.ª da 429.
    for (let i = 0; i < 2; i += 1) {
      const hora = String(9 + i).padStart(2, '0');
      const r = await request(appLimitada)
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
    const tercera = await request(appLimitada)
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

  it('responde 503 en /api/salud si la base de datos no está disponible', async () => {
    const prismaCaido = crearPrisma('postgresql://agenda:agenda@127.0.0.1:1/agenda');
    try {
      const appCaida = crearApp({ prisma: prismaCaido, reloj, config: configPruebas() });
      const res = await request(appCaida).get('/api/salud');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ estado: 'error' });
    } finally {
      await prismaCaido.$disconnect();
    }
  });
});
