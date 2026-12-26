// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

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
  it('permite agendar fuera de horario y en el pasado, rechaza solapes, aplica TRANSICIONES y registra auditoría por cambio', async () => {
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
        notasInternas: 'Cliente puntual',
      });
    expect(pasada.status).toBe(201);
    expect(pasada.body.origen).toBe('PANEL');
    expect(pasada.body.notas).toBe('');
    expect(pasada.body.notasInternas).toBe('Cliente puntual');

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
      reloj.avanzarMs(1000);
      const r = await request(app)
        .patch(`/api/panel/citas/${pasada.body.id}`)
        .set('Origin', ORIGEN)
        .set('Cookie', cookie)
        .send({ estado });
      expect(r.status).toBe(200);
      expect(r.body.estado).toBe(estado);
    }

    // Edición combinada (nota + horario) registra dos entradas en auditoría.
    reloj.avanzarMs(1000);
    const doble = await request(app)
      .patch(`/api/panel/citas/${futura.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        inicio: merida('2027-01-05T16:00').toISOString(),
        notasInternas: 'Cambió a las 4',
      });
    expect(doble.status).toBe(200);

    const aud = await prisma.auditoria.findMany({ orderBy: [{ fecha: 'asc' }, { id: 'asc' }] });
    const accionesPasada = aud.filter((a) => a.entidadId === pasada.body.id).map((a) => a.accion);
    expect(accionesPasada).toEqual([
      'CITA_CREADA',
      'CITA_ATENDIDA',
      'CITA_NO_ASISTIO',
      'CITA_REABIERTA',
      'CITA_CANCELADA',
    ]);
    const accionesFutura = aud.filter((a) => a.entidadId === futura.body.id).map((a) => a.accion);
    expect(accionesFutura.sort()).toEqual(['CITA_ANOTADA', 'CITA_CREADA', 'CITA_REPROGRAMADA']);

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
        inicio: merida('2027-01-05T15:30').toISOString(),
        fin: merida('2027-01-05T17:30').toISOString(),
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

  it('valida servicio/profesional al crear y mover citas en el panel, pero permite editar citas antiguas', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const srvActivo = await crearServicio(prisma, { nombre: 'Corte', duracionMin: 60 });
    const srvInactivo = await crearServicio(prisma, { nombre: 'Viejo', duracionMin: 45, activo: false });
    const profA = await crearProfesional(prisma, { nombre: 'Paola', servicioIds: [srvActivo.id] });
    const profB = await crearProfesional(prisma, { nombre: 'Iván', servicioIds: [srvActivo.id] });
    const profSinSrv = await crearProfesional(prisma, { nombre: 'Lucía', servicioIds: [] });
    const profInactivo = await crearProfesional(prisma, { nombre: 'Ex', activo: false, servicioIds: [srvActivo.id] });
    const cookie = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');

    // No se puede crear con servicio inactivo, profesional inactivo ni profesional que no ofrece el servicio.
    for (const cuerpo of [
      { servicioId: srvInactivo.id, profesionalId: profA.id },
      { servicioId: srvActivo.id, profesionalId: profInactivo.id },
      { servicioId: srvActivo.id, profesionalId: profSinSrv.id },
    ]) {
      const r = await request(app)
        .post('/api/panel/citas')
        .set('Origin', ORIGEN)
        .set('Cookie', cookie)
        .send({
          ...cuerpo,
          inicio: merida('2027-01-06T10:00').toISOString(),
          cliente: { nombre: 'Sofía', telefono: '9991110001' },
        });
      expect(r.status).toBe(409);
      expect(r.body.error.codigo).toBe('CAMBIO_NO_PERMITIDO');
    }

    // Creamos dos citas válidas y un bloqueo para probar mover desde el panel.
    const c1 = await request(app)
      .post('/api/panel/citas')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        servicioId: srvActivo.id,
        profesionalId: profA.id,
        inicio: merida('2027-01-06T10:00').toISOString(),
        cliente: { nombre: 'Uno', telefono: '9991110002' },
      });
    const c2 = await request(app)
      .post('/api/panel/citas')
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({
        servicioId: srvActivo.id,
        profesionalId: profB.id,
        inicio: merida('2027-01-06T12:00').toISOString(),
        cliente: { nombre: 'Dos', telefono: '9991110003' },
      });
    await prisma.bloqueo.create({
      data: {
        profesionalId: profB.id,
        inicio: merida('2027-01-06T14:00'),
        fin: merida('2027-01-06T16:00'),
        motivo: 'Junta',
      },
    });

    // Mover c1 a profB en horario libre -> 200.
    const movida = await request(app)
      .patch(`/api/panel/citas/${c1.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ inicio: merida('2027-01-06T11:00').toISOString(), profesionalId: profB.id });
    expect(movida.status).toBe(200);
    expect(movida.body.profesional.id).toBe(profB.id);
    expect(movida.body.inicio).toBe(merida('2027-01-06T11:00').toISOString());
    expect(movida.body.fin).toBe(merida('2027-01-06T12:00').toISOString());

    // Mover encima de c2 -> 409 HUECO_OCUPADO.
    const chocaCita = await request(app)
      .patch(`/api/panel/citas/${c1.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ inicio: merida('2027-01-06T12:30').toISOString() });
    expect(chocaCita.status).toBe(409);
    expect(chocaCita.body.error.codigo).toBe('HUECO_OCUPADO');
    expect(c2.status).toBe(201);

    // Mover encima de un bloqueo -> 409 HUECO_OCUPADO.
    const chocaBloqueo = await request(app)
      .patch(`/api/panel/citas/${c1.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ inicio: merida('2027-01-06T14:30').toISOString() });
    expect(chocaBloqueo.status).toBe(409);
    expect(chocaBloqueo.body.error.codigo).toBe('HUECO_OCUPADO');

    // Mover a profesional inactivo o que no hace el servicio -> 409 CAMBIO_NO_PERMITIDO.
    const aInactivo = await request(app)
      .patch(`/api/panel/citas/${c1.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ profesionalId: profInactivo.id });
    expect(aInactivo.status).toBe(409);
    expect(aInactivo.body.error.codigo).toBe('CAMBIO_NO_PERMITIDO');

    const aSinSrv = await request(app)
      .patch(`/api/panel/citas/${c1.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ profesionalId: profSinSrv.id });
    expect(aSinSrv.status).toBe(409);
    expect(aSinSrv.body.error.codigo).toBe('CAMBIO_NO_PERMITIDO');

    // Si el servicio y el profesional de c1 se desactivan después, aún se puede anotar o cancelar c1.
    await prisma.servicio.update({ where: { id: srvActivo.id }, data: { activo: false } });
    await prisma.profesional.update({ where: { id: profB.id }, data: { activo: false } });

    const anotarAntigua = await request(app)
      .patch(`/api/panel/citas/${c1.body.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ notasInternas: 'Seguimiento cita vieja', estado: 'CANCELADA' });
    expect(anotarAntigua.status).toBe(200);
    expect(anotarAntigua.body.estado).toBe('CANCELADA');
    expect(anotarAntigua.body.notasInternas).toBe('Seguimiento cita vieja');
  });

  it('busca clientes sin acentos, escapa comodines SQL y pagina por nombre', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const srv = await crearServicio(prisma, { duracionMin: 30 });
    const prof = await crearProfesional(prisma, { nombre: 'Paola', servicioIds: [srv.id] });
    const cookie = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');

    const sofia = await crearCliente(prisma, {
      nombre: 'Sofía Muñoz',
      telefono: '+529995550101',
      correo: 'Sofia@correo.example',
    });
    await crearCitaBd(prisma, {
      clienteId: sofia.id,
      profesionalId: prof.id,
      servicioId: srv.id,
      inicio: merida('2027-01-04T10:00'),
      fin: merida('2027-01-04T10:30'),
    });
    await crearCitaBd(prisma, {
      clienteId: sofia.id,
      profesionalId: prof.id,
      servicioId: srv.id,
      inicio: merida('2027-01-05T11:00'),
      fin: merida('2027-01-05T11:30'),
    });
    await crearCliente(prisma, { nombre: 'Descuento 100%_especial', telefono: '+529995550199' });

    // Creamos 21 clientes más para probar paginación (total 23).
    for (let i = 1; i <= 21; i += 1) {
      await crearCliente(prisma, {
        nombre: `Cliente ${String(i).padStart(2, '0')}`,
        telefono: `+52999555${String(1000 + i)}`,
      });
    }

    // Búsqueda sin acentos y por teléfono con espacios.
    const porNombre = await request(app).get('/api/panel/clientes').set('Cookie', cookie).query({ buscar: 'sofia mu' });
    expect(porNombre.status).toBe(200);
    expect(porNombre.body.total).toBe(1);
    expect(porNombre.body.clientes[0]).toMatchObject({
      id: sofia.id,
      totalCitas: 2,
      ultimaCita: merida('2027-01-05T11:00').toISOString(),
    });

    const porTel = await request(app)
      .get('/api/panel/clientes')
      .set('Cookie', cookie)
      .query({ buscar: '(999) 555-0101' });
    expect(porTel.status).toBe(200);
    expect(porTel.body.clientes.map((c: { id: string }) => c.id)).toEqual([sofia.id]);

    // Comodines SQL escapados: buscar «_» o «%» solo encuentra a quien los tiene literalmente.
    const soloGuion = await request(app).get('/api/panel/clientes').set('Cookie', cookie).query({ buscar: '_' });
    expect(soloGuion.body.total).toBe(1);
    expect(soloGuion.body.clientes[0].nombre).toBe('Descuento 100%_especial');

    const soloPorc = await request(app).get('/api/panel/clientes').set('Cookie', cookie).query({ buscar: '%' });
    expect(soloPorc.body.total).toBe(1);
    expect(soloPorc.body.clientes[0].nombre).toBe('Descuento 100%_especial');

    // Al editar el nombre del cliente, el índice de búsqueda se actualiza.
    await request(app)
      .patch(`/api/panel/clientes/${sofia.id}`)
      .set('Origin', ORIGEN)
      .set('Cookie', cookie)
      .send({ nombre: 'Ángela Pérez', correo: 'angela@correo.example', notas: 'Actualizada' });
    const trasEditar = await request(app).get('/api/panel/clientes').set('Cookie', cookie).query({ buscar: 'angela' });
    expect(trasEditar.body.clientes.map((c: { id: string }) => c.id)).toEqual([sofia.id]);

    // Paginación ordenada alfabéticamente por nombre: página 1 tiene 20, página 2 tiene 3.
    const pag1 = await request(app).get('/api/panel/clientes').set('Cookie', cookie).query({ pagina: 1 });
    const pag2 = await request(app).get('/api/panel/clientes').set('Cookie', cookie).query({ pagina: 2 });
    expect(pag1.body.total).toBe(23);
    expect(pag1.body.clientes).toHaveLength(20);
    expect(pag2.body.clientes).toHaveLength(3);
    const todos = [...pag1.body.clientes, ...pag2.body.clientes].map((c: { nombre: string }) => c.nombre);
    expect(new Set(todos).size).toBe(23);
  });

  it('aísla a EMPLEADO a su propio profesional en todas las rutas (404 para lo ajeno, 403 en /admin/*)', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 60, precioCentavos: 30_000 });
    const profA = await crearProfesional(prisma, {
      nombre: 'Paola',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 780 }], // 4h el martes
    });
    const profB = await crearProfesional(prisma, {
      nombre: 'Iván',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 780 }],
    });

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
      inicio: merida('2027-01-05T09:00'),
      fin: merida('2027-01-05T10:00'),
      precioCentavos: 30_000,
      estado: 'ATENDIDA',
    });
    const { cita: citaB } = await crearCitaBd(prisma, {
      clienteId: cliCompartido.id,
      profesionalId: profB.id,
      servicioId: srv.id,
      inicio: merida('2027-01-05T13:00'),
      fin: merida('2027-01-05T14:00'),
      precioCentavos: 30_000,
      estado: 'ATENDIDA',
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

    // Pedir ?profesionalId= ajeno en agenda y resumen devuelve vacío.
    const agendaAjena = await request(app)
      .get('/api/panel/agenda')
      .set('Cookie', cookiePaola)
      .query({ desde: '2027-01-05', hasta: '2027-01-06', profesionalId: profB.id });
    expect(agendaAjena.status).toBe(200);
    expect(agendaAjena.body).toEqual({ citas: [], bloqueos: [] });

    const resumenAjeno = await request(app)
      .get('/api/panel/resumen')
      .set('Cookie', cookiePaola)
      .query({ desde: '2027-01-05', hasta: '2027-01-05', profesionalId: profB.id });
    expect(resumenAjeno.status).toBe(200);
    expect(resumenAjeno.body.ingresosCentavos).toBe(0);
    expect(resumenAjeno.body.ocupacion).toBeNull();

    // Resumen de Paola CON datos: solo su cita de 1 h (30_000) sobre sus 4 h disponibles = 0.25, nunca las de Iván.
    const resumenPaola = await request(app)
      .get('/api/panel/resumen')
      .set('Cookie', cookiePaola)
      .query({ desde: '2027-01-05', hasta: '2027-01-05' });
    expect(resumenPaola.status).toBe(200);
    expect(resumenPaola.body.citas).toEqual({ CONFIRMADA: 0, ATENDIDA: 1, NO_ASISTIO: 0, CANCELADA: 0 });
    expect(resumenPaola.body.ingresosCentavos).toBe(30_000);
    expect(resumenPaola.body.ocupacion).toBe(0.25);

    // Citas ajenas -> 404, y pasar una cita propia a otro profesional -> 404.
    expect(
      (
        await request(app)
          .patch(`/api/panel/citas/${citaB.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
          .send({ notasInternas: 'Intento' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/panel/citas/${citaA.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookiePaola)
          .send({ profesionalId: profB.id })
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

    // GET /panel/profesionales de un EMPLEADO devuelve solo el suyo; sin profesional devuelve [].
    const profsPaola = await request(app).get('/api/panel/profesionales').set('Cookie', cookiePaola);
    expect(profsPaola.status).toBe(200);
    expect(profsPaola.body.map((p: { id: string }) => p.id)).toEqual([profA.id]);

    const profsSinProf = await request(app).get('/api/panel/profesionales').set('Cookie', cookieSinProf);
    expect(profsSinProf.status).toBe(200);
    expect(profsSinProf.body).toEqual([]);

    // Lectura permitida de otros catálogos del panel.
    expect((await request(app).get('/api/panel/servicios').set('Cookie', cookiePaola)).status).toBe(200);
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
