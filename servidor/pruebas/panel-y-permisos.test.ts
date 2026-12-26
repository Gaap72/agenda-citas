import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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
  reloj.fijar(merida('2027-01-05T10:00'));
  await limpiarBd(prisma);
  await crearNegocio(prisma);
});

describe('panel: citas, clientes, bloqueos y permisos de EMPLEADO', () => {
  it('permite agendar fuera de horario y en el pasado, rechaza solapes y aplica TRANSICIONES', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const prof = await crearProfesional(prisma, { nombre: 'Paola', servicioIds: [srv.id], horarios: [] });
    const cookie = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');

    // En el pasado y sin horario laboral definido -> permitido desde el panel.
    const pasada = await request(app)
      .post('/api/panel/citas')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-04T22:00').toISOString(),
        cliente: { nombre: 'Elena', telefono: '9991000001' },
      });
    expect(pasada.status).toBe(201);
    expect(pasada.body.origen).toBe('PANEL');

    // Encima de otra cita -> 409 HUECO_OCUPADO.
    const encimada = await request(app)
      .post('/api/panel/citas')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-04T22:30').toISOString(),
        cliente: { nombre: 'Marco', telefono: '9991000002' },
      });
    expect(encimada.status).toBe(409);
    expect(encimada.body.error.codigo).toBe('HUECO_OCUPADO');

    // Cita futura: no se puede marcar ATENDIDA ni NO_ASISTIO antes de empezar.
    const futura = await request(app)
      .post('/api/panel/citas')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-05T15:00').toISOString(),
        cliente: { nombre: 'Diego', telefono: '9991000003' },
      });
    expect(futura.status).toBe(201);

    const atendidaAntes = await request(app)
      .patch(`/api/panel/citas/${futura.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ estado: 'ATENDIDA' });
    expect(atendidaAntes.status).toBe(409);
    expect(atendidaAntes.body.error.codigo).toBe('CAMBIO_NO_PERMITIDO');

    const noAsistioAntes = await request(app)
      .patch(`/api/panel/citas/${futura.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ estado: 'NO_ASISTIO' });
    expect(noAsistioAntes.status).toBe(409);
    expect(noAsistioAntes.body.error.codigo).toBe('CAMBIO_NO_PERMITIDO');

    // Transiciones válidas sobre cita pasada: CONFIRMADA -> ATENDIDA -> NO_ASISTIO -> CONFIRMADA -> CANCELADA.
    for (const estado of ['ATENDIDA', 'NO_ASISTIO', 'CONFIRMADA', 'CANCELADA'] as const) {
      const r = await request(app)
        .patch(`/api/panel/citas/${pasada.body.id}`)
        .set('Origin', ORIGEN)
        .set('Cookie', cookie)
        .send({ estado });
      expect(r.status).toBe(200);
      expect(r.body.estado).toBe(estado);
    }

    // Desde CANCELADA no se puede volver a CONFIRMADA.
    const reactivar = await request(app)
      .patch(`/api/panel/citas/${pasada.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ estado: 'CONFIRMADA' });
    expect(reactivar.status).toBe(409);
    expect(reactivar.body.error.codigo).toBe('CAMBIO_NO_PERMITIDO');

    // Bloqueo que pisa citas confirmadas: 409 indicando cuántas hay.
    const bloqueoEncima = await request(app)
      .post('/api/panel/bloqueos')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        profesionalId: prof.id,
        inicio: merida('2027-01-05T14:00').toISOString(),
        fin: merida('2027-01-05T17:00').toISOString(),
        motivo: 'Mantenimiento',
      });
    expect(bloqueoEncima.status).toBe(409);
    expect(bloqueoEncima.body.error.mensaje).toContain('1 cita confirmada');

    // Bloqueo en horario libre -> 201 y luego impide crear cita encima.
    const bloqueoOk = await request(app)
      .post('/api/panel/bloqueos')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        profesionalId: prof.id,
        inicio: merida('2027-01-06T09:00').toISOString(),
        fin: merida('2027-01-06T12:00').toISOString(),
        motivo: 'Curso',
      });
    expect(bloqueoOk.status).toBe(201);

    const citaEnBloqueo = await request(app)
      .post('/api/panel/citas')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-06T10:00').toISOString(),
        cliente: { nombre: 'Luis', telefono: '9991000004' },
      });
    expect(citaEnBloqueo.status).toBe(409);
    expect(citaEnBloqueo.body.error.codigo).toBe('HUECO_OCUPADO');
  });

  it('aísla a EMPLEADO a su propio profesional en todas las rutas (404 para lo ajeno, 403 en /admin/*)', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const profA = await crearProfesional(prisma, { nombre: 'Paola', servicioIds: [srv.id] });
    const profB = await crearProfesional(prisma, { nombre: 'Iván', servicioIds: [srv.id] });

    await crearUsuario(prisma, {
      correo: 'paola@ejemplo.test',
      clave: 'clave-super-segura',
      rol: 'EMPLEADO',
      profesionalId: profA.id,
    });
    await crearUsuario(prisma, {
      correo: 'sinprof@ejemplo.test',
      clave: 'clave-super-segura',
      rol: 'EMPLEADO',
      profesionalId: null,
    });

    const cliCompartido = await crearCliente(prisma, { nombre: 'Cliente Compartido', telefono: '+529992000001' });
    const cliAjeno = await crearCliente(prisma, { nombre: 'Cliente Ajeno', telefono: '+529992000002' });

    const { cita: citaA } = await crearCitaBd(prisma, {
      clienteId: cliCompartido.id,
      profesionalId: profA.id,
      servicioId: srv.id,
      inicio: merida('2027-01-05T11:00'),
      fin: merida('2027-01-05T12:00'),
    });
    const { cita: citaB } = await crearCitaBd(prisma, {
      clienteId: cliCompartido.id,
      profesionalId: profB.id,
      servicioId: srv.id,
      inicio: merida('2027-01-05T13:00'),
      fin: merida('2027-01-05T14:00'),
    });
    await crearCitaBd(prisma, {
      clienteId: cliAjeno.id,
      profesionalId: profB.id,
      servicioId: srv.id,
      inicio: merida('2027-01-05T15:00'),
      fin: merida('2027-01-05T16:00'),
    });

    const bloqueoA = await prisma.bloqueo.create({
      data: { profesionalId: profA.id, inicio: merida('2027-01-05T17:00'), fin: merida('2027-01-05T18:00'), motivo: 'A' },
    });
    const bloqueoB = await prisma.bloqueo.create({
      data: { profesionalId: profB.id, inicio: merida('2027-01-05T17:00'), fin: merida('2027-01-05T18:00'), motivo: 'B' },
    });
    const bloqueoGlobal = await prisma.bloqueo.create({
      data: { profesionalId: null, inicio: merida('2027-01-06T00:00'), fin: merida('2027-01-07T00:00'), motivo: 'Festivo' },
    });

    const cookiePaola = await iniciarSesion(app, 'paola@ejemplo.test', 'clave-super-segura');
    const cookieSinProf = await iniciarSesion(app, 'sinprof@ejemplo.test', 'clave-super-segura');

    // Agenda: solo sus citas y sus bloqueos (más cierres globales); nunca lo de Iván.
    const agenda = await request(app)
      .get('/api/panel/agenda')
      .set('Cookie', cookiePaola)
      .query({ desde: '2027-01-05', hasta: '2027-01-06' });
    expect(agenda.status).toBe(200);
    expect(agenda.body.citas.map((c: { id: string }) => c.id)).toEqual([citaA.id]);
    expect(agenda.body.bloqueos.map((b: { id: string }) => b.id)).toEqual([bloqueoA.id, bloqueoGlobal.id]);

    // Citas ajenas -> 404 (no 403).
    expect(
      (
        await request(app)
          .patch(`/api/panel/citas/${citaB.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
          .send({ notas: 'Intento' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post('/api/panel/citas')
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
          .send({
            servicioId: srv.id,
            profesionalId: profB.id,
            inicio: merida('2027-01-07T10:00').toISOString(),
            cliente: { nombre: 'Cliente Ajeno', telefono: '9992000099' },
          })
      ).status,
    ).toBe(404);

    // Clientes: solo el compartido y dentro del detalle solo la cita con Paola.
    const listaCli = await request(app).get('/api/panel/clientes').set('Cookie', cookiePaola);
    expect(listaCli.status).toBe(200);
    expect(listaCli.body.clientes).toHaveLength(1);
    expect(listaCli.body.clientes[0].id).toBe(cliCompartido.id);
    expect(listaCli.body.clientes[0].totalCitas).toBe(1);

    const detCompartido = await request(app).get(`/api/panel/clientes/${cliCompartido.id}`).set('Cookie', cookiePaola);
    expect(detCompartido.status).toBe(200);
    expect(detCompartido.body.citas.map((c: { id: string }) => c.id)).toEqual([citaA.id]);

    expect((await request(app).get(`/api/panel/clientes/${cliAjeno.id}`).set('Cookie', cookiePaola)).status).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/panel/clientes/${cliAjeno.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
          .send({ nombre: 'Editado', notas: '' })
      ).status,
    ).toBe(404);

    // Bloqueos: no puede crear global (403), ni ajeno (404), ni borrar ajeno o global (404), sí el suyo (204).
    expect(
      (
        await request(app)
          .post('/api/panel/bloqueos')
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
          .send({
            profesionalId: null,
            inicio: merida('2027-01-08T09:00').toISOString(),
            fin: merida('2027-01-08T11:00').toISOString(),
          })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/panel/bloqueos')
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
          .send({
            profesionalId: profB.id,
            inicio: merida('2027-01-08T09:00').toISOString(),
            fin: merida('2027-01-08T11:00').toISOString(),
          })
      ).status,
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/panel/bloqueos/${bloqueoB.id}`).set('Origin', ORIGEN).set('Cookie', cookiePaola))
        .status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/panel/bloqueos/${bloqueoGlobal.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
      ).status,
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/panel/bloqueos/${bloqueoA.id}`).set('Origin', ORIGEN).set('Cookie', cookiePaola))
        .status,
    ).toBe(204);

    // Lectura permitida de catálogos del panel.
    expect((await request(app).get('/api/panel/servicios').set('Cookie', cookiePaola)).status).toBe(200);
    expect((await request(app).get('/api/panel/profesionales').set('Cookie', cookiePaola)).status).toBe(200);
    expect((await request(app).get('/api/panel/negocio').set('Cookie', cookiePaola)).status).toBe(200);

    // Empleado sin profesional ligado no ve nada.
    const agendaVacia = await request(app)
      .get('/api/panel/agenda')
      .set('Cookie', cookieSinProf)
      .query({ desde: '2027-01-05', hasta: '2027-01-06' });
    expect(agendaVacia.body).toEqual({ citas: [], bloqueos: [] });
    const cliVacios = await request(app).get('/api/panel/clientes').set('Cookie', cookieSinProf);
    expect(cliVacios.body.clientes).toEqual([]);
    const resVacio = await request(app)
      .get('/api/panel/resumen')
      .set('Cookie', cookieSinProf)
      .query({ desde: '2027-01-05', hasta: '2027-01-05' });
    expect(resVacio.body.ocupacion).toBeNull();
    expect(resVacio.body.citas).toEqual({ CONFIRMADA: 0, ATENDIDA: 0, NO_ASISTIO: 0, CANCELADA: 0 });

    // Todas las rutas /api/admin/* devuelven 403 SIN_PERMISO para EMPLEADO.
    const rutasAdmin = [
      request(app).post('/api/admin/servicios').set('Origin', ORIGEN).set('Cookie', cookiePaola).send({}),
      request(app).put(`/api/admin/servicios/${srv.id}`).set('Origin', ORIGEN).set('Cookie', cookiePaola).send({}),
      request(app).post('/api/admin/profesionales').set('Origin', ORIGEN).set('Cookie', cookiePaola).send({}),
      request(app).put(`/api/admin/profesionales/${profA.id}`).set('Origin', ORIGEN).set('Cookie', cookiePaola).send({}),
      request(app).put('/api/admin/negocio').set('Origin', ORIGEN).set('Cookie', cookiePaola).send({}),
      request(app).get('/api/admin/usuarios').set('Cookie', cookiePaola),
      request(app).post('/api/admin/usuarios').set('Origin', ORIGEN).set('Cookie', cookiePaola).send({}),
      request(app).patch(`/api/admin/usuarios/${profA.id}`).set('Origin', ORIGEN).set('Cookie', cookiePaola).send({}),
      request(app).get('/api/admin/auditoria').set('Cookie', cookiePaola),
    ];
    for (const respuesta of await Promise.all(rutasAdmin)) {
      expect(respuesta.status).toBe(403);
      expect(respuesta.body.error.codigo).toBe('SIN_PERMISO');
    }
  });
});
