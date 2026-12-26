import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { cargarConfig } from '../src/config.ts';
import { crearPrimerAdmin } from '../src/crear-admin.ts';
import { cargarSemilla } from '../src/lib/semilla-bd.ts';
import {
  ORIGEN,
  crearCitaBd,
  crearCliente,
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
  reloj.fijar(merida('2027-01-06T18:00'));
  await limpiarBd(prisma);
  await crearNegocio(prisma);
});

describe('administración, resumen exacto, auditoría, semilla y configuración', () => {
  it('calcula el resumen con cifras exactas descontando bloqueos y cierres', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const srvCorte = await crearServicio(prisma, { nombre: 'Corte', duracionMin: 60, precioCentavos: 30_000 });
    const srvBarba = await crearServicio(prisma, { nombre: 'Barba', duracionMin: 30, precioCentavos: 15_000 });

    // Horario martes (2) y miércoles (3): 09:00 a 13:00 = 240 min/día -> 480 min totales.
    const prof = await crearProfesional(prisma, {
      nombre: 'Iván',
      servicioIds: [srvCorte.id, srvBarba.id],
      horarios: [
        { diaSemana: 2, inicioMin: 540, finMin: 780 },
        { diaSemana: 3, inicioMin: 540, finMin: 780 },
      ],
    });

    // Descontamos 60 min por bloqueo propio (martes 12:00-13:00) y 60 min por cierre global (miércoles 09:00-10:00).
    // Tiempo disponible efectivo = 480 - 60 - 60 = 360 min.
    await prisma.bloqueo.create({
      data: { profesionalId: prof.id, inicio: merida('2027-01-05T12:00'), fin: merida('2027-01-05T13:00'), motivo: 'P' },
    });
    await prisma.bloqueo.create({
      data: { profesionalId: null, inicio: merida('2027-01-06T09:00'), fin: merida('2027-01-06T10:00'), motivo: 'G' },
    });

    const cli = await crearCliente(prisma, { nombre: 'Cliente', telefono: '+529993000001' });

    // Martes: 1 ATENDIDA (60 min, 30_000) + 1 CONFIRMADA (30 min, 15_000).
    await crearCitaBd(prisma, {
      clienteId: cli.id,
      profesionalId: prof.id,
      servicioId: srvCorte.id,
      inicio: merida('2027-01-05T09:00'),
      fin: merida('2027-01-05T10:00'),
      precioCentavos: 30_000,
      estado: 'ATENDIDA',
    });
    await crearCitaBd(prisma, {
      clienteId: cli.id,
      profesionalId: prof.id,
      servicioId: srvBarba.id,
      inicio: merida('2027-01-05T10:00'),
      fin: merida('2027-01-05T10:30'),
      precioCentavos: 15_000,
      estado: 'CONFIRMADA',
    });

    // Miércoles: 1 NO_ASISTIO (90 min, 45_000) + 1 CANCELADA (60 min, 30_000).
    await crearCitaBd(prisma, {
      clienteId: cli.id,
      profesionalId: prof.id,
      servicioId: srvCorte.id,
      inicio: merida('2027-01-06T10:00'),
      fin: merida('2027-01-06T11:30'),
      precioCentavos: 45_000,
      estado: 'NO_ASISTIO',
    });
    await crearCitaBd(prisma, {
      clienteId: cli.id,
      profesionalId: prof.id,
      servicioId: srvCorte.id,
      inicio: merida('2027-01-06T11:30'),
      fin: merida('2027-01-06T12:30'),
      precioCentavos: 30_000,
      estado: 'CANCELADA',
    });

    const cookie = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');
    const res = await request(app)
      .get('/api/panel/resumen')
      .set('Cookie', cookie)
      .query({ desde: '2027-01-05', hasta: '2027-01-06' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      desde: '2027-01-05',
      hasta: '2027-01-06',
      citas: { CONFIRMADA: 1, ATENDIDA: 1, NO_ASISTIO: 1, CANCELADA: 1 },
      ingresosCentavos: 30_000,
      porCobrarCentavos: 15_000,
      // Minutos con cita no cancelada = 60 + 30 + 90 = 180; disponibles = 360 -> 0.5 exacto.
      ocupacion: 0.5,
      // NO_ASISTIO (1) / (ATENDIDA (1) + NO_ASISTIO (1)) = 0.5 exacto.
      tasaAusencias: 0.5,
      porDia: [
        { fecha: '2027-01-05', citas: 2 },
        { fecha: '2027-01-06', citas: 1 },
      ],
      porServicio: [
        { servicioId: srvCorte.id, nombre: 'Corte', citas: 2, ingresosCentavos: 30_000 },
        { servicioId: srvBarba.id, nombre: 'Barba', citas: 1, ingresosCentavos: 0 },
      ],
    });
  });

  it('gestiona usuarios, protege al último ADMIN, cierra sesiones al cambiar clave/rol/activo y registra auditoría segura', async () => {
    const admin1 = await crearUsuario(prisma, { correo: 'admin1@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const srv = await crearServicio(prisma, { nombre: 'Corte' });
    const prof = await crearProfesional(prisma, { nombre: 'Paola', servicioIds: [srv.id] });
    const cookieAdmin1 = await iniciarSesion(app, 'admin1@ejemplo.test', 'clave-super-segura');

    // Un ADMIN no puede desactivarse ni quitarse el rol a sí mismo.
    expect(
      (
        await request(app)
          .patch(`/api/admin/usuarios/${admin1.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookieAdmin1)
          .send({ activo: false })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .patch(`/api/admin/usuarios/${admin1.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookieAdmin1)
          .send({ rol: 'EMPLEADO' })
      ).status,
    ).toBe(409);

    // Crear segundo admin y un empleado ligado al profesional.
    const resAdmin2 = await request(app)
      .post('/api/admin/usuarios')
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({
        correo: 'admin2@ejemplo.test',
        nombre: 'Admin Dos',
        clave: 'clave-admin-dos',
        rol: 'ADMIN',
        profesionalId: null,
      });
    expect(resAdmin2.status).toBe(201);

    // Correo duplicado -> 409 YA_EXISTE.
    const dupCorreo = await request(app)
      .post('/api/admin/usuarios')
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({
        correo: 'admin2@ejemplo.test',
        nombre: 'Otro',
        clave: 'clave-admin-dos',
        rol: 'EMPLEADO',
        profesionalId: null,
      });
    expect(dupCorreo.status).toBe(409);
    expect(dupCorreo.body.error.codigo).toBe('YA_EXISTE');

    const resEmp = await request(app)
      .post('/api/admin/usuarios')
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({
        correo: 'emp@ejemplo.test',
        nombre: 'Paola',
        clave: 'clave-empleada-1',
        rol: 'EMPLEADO',
        profesionalId: prof.id,
      });
    expect(resEmp.status).toBe(201);

    // Profesional ya ligado a otro usuario -> 409 EN_USO.
    const dupProf = await request(app)
      .post('/api/admin/usuarios')
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({
        correo: 'emp2@ejemplo.test',
        nombre: 'Otra',
        clave: 'clave-empleada-2',
        rol: 'EMPLEADO',
        profesionalId: prof.id,
      });
    expect(dupProf.status).toBe(409);
    expect(dupProf.body.error.codigo).toBe('EN_USO');

    // Cambiar clave de emp cierra su sesión activa.
    const cookieEmp = await iniciarSesion(app, 'emp@ejemplo.test', 'clave-empleada-1');
    expect((await request(app).get('/api/sesion').set('Cookie', cookieEmp)).body.usuario.id).toBe(resEmp.body.id);

    const cambioClave = await request(app)
      .patch(`/api/admin/usuarios/${resEmp.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({ clave: 'nueva-clave-muy-segura' });
    expect(cambioClave.status).toBe(200);

    expect((await request(app).get('/api/sesion').set('Cookie', cookieEmp)).body).toEqual({ usuario: null });

    // Admin1 degrada a admin2 (quedan 1 admin activo) y luego la sesión de admin2 queda cerrada.
    const cookieAdmin2 = await iniciarSesion(app, 'admin2@ejemplo.test', 'clave-admin-dos');
    const degradar = await request(app)
      .patch(`/api/admin/usuarios/${resAdmin2.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({ rol: 'EMPLEADO' });
    expect(degradar.status).toBe(200);
    expect((await request(app).get('/api/sesion').set('Cookie', cookieAdmin2)).body).toEqual({ usuario: null });

    // CRUD de servicios, profesionales y negocio.
    const srvNuevo = await request(app)
      .post('/api/admin/servicios')
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({ nombre: 'Manicure', descripcion: 'Básico', duracionMin: 40, precioCentavos: 22_000 });
    expect(srvNuevo.status).toBe(201);

    const srvDesactivado = await request(app)
      .put(`/api/admin/servicios/${srvNuevo.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({ nombre: 'Manicure', descripcion: 'Básico', duracionMin: 40, precioCentavos: 22_000, activo: false });
    expect(srvDesactivado.status).toBe(200);
    expect(srvDesactivado.body.activo).toBe(false);

    const profNuevo = await request(app)
      .post('/api/admin/profesionales')
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({
        nombre: 'Lucía',
        color: '#5b7f2a',
        servicioIds: [srv.id],
        horarios: [{ diaSemana: 1, inicioMin: 600, finMin: 900 }],
      });
    expect(profNuevo.status).toBe(201);

    const profEdit = await request(app)
      .put(`/api/admin/profesionales/${profNuevo.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({
        nombre: 'Lucía Uc',
        color: '#5b7f2a',
        activo: false,
        servicioIds: [srv.id],
        horarios: [],
      });
    expect(profEdit.status).toBe(200);
    expect(profEdit.body.activo).toBe(false);

    const negGuardado = await request(app)
      .put('/api/admin/negocio')
      .set('Origin', ORIGEN)
      .set('Cookie', cookieAdmin1)
      .send({
        nombre: 'Flamboyán Renovado',
        direccion: 'Calle 10 #20',
        telefono: '999 555 0199',
        zonaHoraria: 'America/Merida',
        intervaloMin: 15,
        antelacionMinimaMin: 30,
        diasMaximos: 45,
        horasCancelacion: 4,
      });
    expect(negGuardado.status).toBe(200);
    expect(negGuardado.body.telefono).toBe('+529995550199');

    // Auditoría: ordenada descendente, sin claves, tokens ni teléfonos en detalle.
    const aud = await request(app).get('/api/admin/auditoria').set('Cookie', cookieAdmin1);
    expect(aud.status).toBe(200);
    expect(aud.body.length).toBeGreaterThanOrEqual(6);
    const audTexto = JSON.stringify(aud.body);
    expect(audTexto).not.toContain('nueva-clave-muy-segura');
    expect(audTexto).not.toContain('clave-admin-dos');
    expect(audTexto).not.toContain('9995550199');
  });

  it('cargarSemilla respeta usuarios reales, soporta --reiniciar y crearPrimerAdmin inicializa negocio y admin', async () => {
    await limpiarBd(prisma);

    // Carga inicial en base vacía.
    expect(await cargarSemilla(prisma, { ahora: merida('2027-01-05T10:00') })).toBe('cargada');
    expect(await prisma.usuario.count()).toBe(2);
    expect(await prisma.cita.count()).toBeGreaterThan(20);

    // Sin --reiniciar omite limpiamente.
    expect(await cargarSemilla(prisma, { ahora: merida('2027-01-05T10:00') })).toBe('omitida');

    // Con --reiniciar recarga cuando solo hay usuarios demo.
    expect(await cargarSemilla(prisma, { reiniciar: true, ahora: merida('2027-01-06T10:00') })).toBe('reiniciada');

    // Si existe un usuario real (no demo), se niega siempre.
    await crearUsuario(prisma, { correo: 'duena@negocio-real.example', clave: 'clave-real-segura' });
    await expect(cargarSemilla(prisma)).rejects.toThrow(/no son de demostración/i);
    await expect(cargarSemilla(prisma, { reiniciar: true })).rejects.toThrow(/no son de demostración/i);

    // crearPrimerAdmin en base limpia crea Negocio y el primer ADMIN.
    await limpiarBd(prisma);
    const primer = await crearPrimerAdmin(prisma, {
      correo: 'duena@negocio.example',
      nombre: 'Dueña',
      clave: 'clave-muy-segura-2026',
    });
    expect(primer.correo).toBe('duena@negocio.example');
    expect(await prisma.negocio.count()).toBe(1);
    await expect(
      crearPrimerAdmin(prisma, { correo: 'duena@negocio.example', clave: 'otra-clave-segura' }),
    ).rejects.toThrow(/Ya existe/i);

    // cargarConfig valida variables faltantes con mensajes claros.
    expect(() => cargarConfig({})).toThrow(/DATABASE_URL/);
    expect(() => cargarConfig({ DATABASE_URL: 'postgresql://a:b@localhost/c', PROXIES_CONFIABLES: '-1' })).toThrow(
      /PROXIES_CONFIABLES/,
    );
  });
});
