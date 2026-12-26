// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { MAX_CITAS_ACTIVAS } from '@agenda/compartido';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  codigoSql,
  conReintentos,
  esErrorConflictoTransaccion,
  esErrorSolapeCita,
} from '../src/bd.ts';
import { generarToken, hashToken } from '../src/lib/seguridad.ts';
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
  reloj.fijar(merida('2027-01-04T08:00'));
  await limpiarBd(prisma);
  await crearNegocio(prisma);
});

describe('concurrencia real contra PostgreSQL', () => {
  it('20 reservas simultáneas del mismo hueco: entra exactamente una y 19 dan 409 HUECO_OCUPADO', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Paola',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }],
    });

    const inicio = merida('2027-01-05T10:00').toISOString();
    const peticiones = Array.from({ length: 20 }, (_, i) =>
      request(app)
        .post('/api/publico/citas')
        .set('Origin', ORIGEN)
        .send({
          servicioId: srv.id,
          profesionalId: prof.id,
          inicio,
          cliente: {
            nombre: `Persona ${i + 1}`,
            telefono: `999555${String(1000 + i)}`,
          },
        }),
    );

    const respuestas = await Promise.all(peticiones);
    const creadas = respuestas.filter((r) => r.status === 201);
    const rechazadas = respuestas.filter((r) => r.status === 409 && r.body.error?.codigo === 'HUECO_OCUPADO');

    expect(creadas).toHaveLength(1);
    expect(rechazadas).toHaveLength(19);
    expect(await prisma.cita.count()).toBe(1);
  });

  it('con profesionalId: null en simultáneo reparte a ambos profesionales y rechaza el resto', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const profA = await crearProfesional(prisma, {
      nombre: 'Ana',
      orden: 0,
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }],
    });
    const profB = await crearProfesional(prisma, {
      nombre: 'Beto',
      orden: 1,
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }],
    });

    const inicio = merida('2027-01-05T10:00').toISOString();
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        request(app)
          .post('/api/publico/citas')
          .set('Origin', ORIGEN)
          .send({
            servicioId: srv.id,
            profesionalId: null,
            inicio,
            cliente: {
              nombre: `Cliente ${i + 1}`,
              telefono: `999555${String(2000 + i)}`,
            },
          }),
      ),
    );

    const creadas = respuestas.filter((r) => r.status === 201);
    const rechazadas = respuestas.filter((r) => r.status === 409 && r.body.error?.codigo === 'HUECO_OCUPADO');

    expect(creadas).toHaveLength(2);
    expect(rechazadas).toHaveLength(6);
    const profsAsignados = creadas.map((r) => r.body.cita.profesional.id).sort();
    expect(profsAsignados).toEqual([profA.id, profB.id].sort());
  });

  it('respeta MAX_CITAS_ACTIVAS por teléfono bajo peticiones simultáneas', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 30 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Paola',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 1080 }],
    });

    // 8 horarios distintos a la vez para el mismo teléfono nuevo.
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, (_, i) => {
        const hora = `${String(9 + i).padStart(2, '0')}:00`;
        return request(app)
          .post('/api/publico/citas')
          .set('Origin', ORIGEN)
          .send({
            servicioId: srv.id,
            profesionalId: prof.id,
            inicio: merida(`2027-01-05T${hora}`).toISOString(),
            cliente: { nombre: 'Sofía Concurrente', telefono: '9997778899' },
          });
      }),
    );

    const creadas = respuestas.filter((r) => r.status === 201);
    const limite = respuestas.filter((r) => r.status === 409 && r.body.error?.codigo === 'LIMITE_RESERVAS');

    expect(creadas).toHaveLength(MAX_CITAS_ACTIVAS);
    expect(limite).toHaveLength(8 - MAX_CITAS_ACTIVAS);
    expect(await prisma.cita.count()).toBe(MAX_CITAS_ACTIVAS);
    expect(await prisma.cliente.count()).toBe(1);
  });

  it('bloqueo (propio o global) contra reserva y contra mover cita en el panel: nunca entran ambos (12 rondas)', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Paola',
      servicioIds: [srv.id],
      horarios: [
        { diaSemana: 2, inicioMin: 540, finMin: 1200 },
        { diaSemana: 3, inicioMin: 540, finMin: 1200 },
      ],
    });
    const cookie = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');

    // 12 rondas alternando bloqueo de profesional y bloqueo global contra reserva pública simultánea.
    for (let ronda = 0; ronda < 12; ronda += 1) {
      await prisma.cita.deleteMany();
      await prisma.bloqueo.deleteMany();

      const esGlobal = ronda % 2 === 0;
      const [resReserva, resBloqueo] = await Promise.all([
        request(app)
          .post('/api/publico/citas')
          .set('Origin', ORIGEN)
          .send({
            servicioId: srv.id,
            profesionalId: prof.id,
            inicio: merida('2027-01-05T10:00').toISOString(),
            cliente: { nombre: `Cliente ${ronda}`, telefono: `999400${String(1000 + ronda)}` },
          }),
        request(app)
          .post('/api/panel/bloqueos')
          .set('Origin', ORIGEN)
          .set('Cookie', cookie)
          .send({
            profesionalId: esGlobal ? null : prof.id,
            inicio: merida('2027-01-05T09:00').toISOString(),
            fin: merida('2027-01-05T12:00').toISOString(),
            motivo: esGlobal ? 'Cierre global' : 'Bloqueo propio',
          }),
      ]);

      const estados = [resReserva.status, resBloqueo.status].sort((a, b) => a - b);
      expect(estados).toEqual([201, 409]);

      const [citasCount, bloqueosCount] = await Promise.all([prisma.cita.count(), prisma.bloqueo.count()]);
      expect(citasCount + bloqueosCount).toBe(1);
    }

    // 8 rondas: mover una cita desde el panel hacia un horario que simultáneamente se bloquea.
    const cli = await crearCliente(prisma, { nombre: 'Cliente Mover', telefono: '+529994009999' });
    for (let ronda = 0; ronda < 8; ronda += 1) {
      await prisma.cita.deleteMany();
      await prisma.bloqueo.deleteMany();

      const { cita } = await crearCitaBd(prisma, {
        clienteId: cli.id,
        profesionalId: prof.id,
        servicioId: srv.id,
        inicio: merida('2027-01-06T09:00'),
        fin: merida('2027-01-06T10:00'),
      });

      const [resMover, resBloqueo] = await Promise.all([
        request(app)
          .patch(`/api/panel/citas/${cita.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookie)
          .send({ inicio: merida('2027-01-06T11:00').toISOString() }),
        request(app)
          .post('/api/panel/bloqueos')
          .set('Origin', ORIGEN)
          .set('Cookie', cookie)
          .send({
            profesionalId: ronda % 2 === 0 ? null : prof.id,
            inicio: merida('2027-01-06T10:30').toISOString(),
            fin: merida('2027-01-06T12:30').toISOString(),
            motivo: 'Junta',
          }),
      ]);

      const moverGano = resMover.status === 200 && resBloqueo.status === 409;
      const bloqueoGano = resMover.status === 409 && resBloqueo.status === 201;
      expect(moverGano || bloqueoGano).toBe(true);

      const actual = await prisma.cita.findUniqueOrThrow({ where: { id: cita.id } });
      const bloqueos = await prisma.bloqueo.findMany();
      const haySolape = bloqueos.some((b) => b.inicio < actual.fin && actual.inicio < b.fin);
      expect(haySolape).toBe(false);
    }
  });

  it('dos ADMIN que se desactivan a la vez: siempre queda exactamente un ADMIN activo (10 rondas)', async () => {
    for (let ronda = 0; ronda < 10; ronda += 1) {
      await prisma.sesion.deleteMany();
      await prisma.usuario.deleteMany();

      const adminA = await crearUsuario(prisma, {
        correo: `admin-a-${ronda}@ejemplo.test`,
        clave: 'clave-super-segura',
        nombre: 'Admin A',
        rol: 'ADMIN',
      });
      const adminB = await crearUsuario(prisma, {
        correo: `admin-b-${ronda}@ejemplo.test`,
        clave: 'clave-super-segura',
        nombre: 'Admin B',
        rol: 'ADMIN',
      });

      const [cookieA, cookieB] = await Promise.all([
        iniciarSesion(app, adminA.correo, 'clave-super-segura'),
        iniciarSesion(app, adminB.correo, 'clave-super-segura'),
      ]);

      const [resA, resB] = await Promise.all([
        request(app)
          .patch(`/api/admin/usuarios/${adminB.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookieA)
          .send({ activo: false }),
        request(app)
          .patch(`/api/admin/usuarios/${adminA.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookieB)
          .send({ activo: false }),
      ]);

      const exitosas = [resA, resB].filter((r) => r.status === 200);
      const rechazadas = [resA, resB].filter((r) => r.status !== 200);
      expect(exitosas).toHaveLength(1);
      expect(rechazadas).toHaveLength(1);
      expect([401, 403, 409]).toContain(rechazadas[0]!.status);

      const adminsActivos = await prisma.usuario.count({ where: { rol: 'ADMIN', activo: true } });
      expect(adminsActivos).toBe(1);
    }
  });

  it('cancelar contra reprogramar en línea y dos cambios de estado en el panel no se pisan (12 rondas)', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Paola',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 900 }],
    });
    const cli = await crearCliente(prisma, { nombre: 'Cliente Estado', telefono: '+529995001111' });
    const cookie = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');

    // 1) Cancelar contra reprogramar en línea simultáneamente (12 rondas).
    for (let ronda = 0; ronda < 12; ronda += 1) {
      await prisma.cita.deleteMany();
      const { cita, token } = await crearCitaBd(prisma, {
        clienteId: cli.id,
        profesionalId: prof.id,
        servicioId: srv.id,
        inicio: merida('2027-01-05T09:00'),
        fin: merida('2027-01-05T10:00'),
      });

      const nuevaHora = merida('2027-01-05T11:00').toISOString();
      const [resCancelar, resRepro] = await Promise.all([
        request(app).post(`/api/publico/citas/${token}/cancelar`).set('Origin', ORIGEN),
        request(app)
          .post(`/api/publico/citas/${token}/reprogramar`)
          .set('Origin', ORIGEN)
          .send({ inicio: nuevaHora, profesionalId: prof.id }),
      ]);

      expect(resCancelar.status).toBe(200);
      expect([200, 409]).toContain(resRepro.status);

      const final = await prisma.cita.findUniqueOrThrow({ where: { id: cita.id } });
      expect(final.estado).toBe('CANCELADA');
      // Si cancelar ganó, reprogramar da 409 CAMBIO_NO_PERMITIDO y la hora no cambia;
      // si reprogramar entró primero, cancelar se aplicó después sobre la nueva hora.
      const codigoEsperado = resRepro.status === 409 ? 'CAMBIO_NO_PERMITIDO' : undefined;
      const inicioEsperado =
        resRepro.status === 409 ? merida('2027-01-05T09:00').toISOString() : nuevaHora;
      expect(resRepro.body.error?.codigo).toBe(codigoEsperado);
      expect(final.inicio.toISOString()).toBe(inicioEsperado);
    }

    // 2) Dos cancelaciones simultáneas en línea: una 200, una 409 CAMBIO_NO_PERMITIDO y 1 auditoría.
    await prisma.auditoria.deleteMany();
    await prisma.cita.deleteMany();
    const { cita: citaDup, token: tokenDup } = await crearCitaBd(prisma, {
      clienteId: cli.id,
      profesionalId: prof.id,
      servicioId: srv.id,
      inicio: merida('2027-01-05T09:00'),
      fin: merida('2027-01-05T10:00'),
    });
    const [c1, c2] = await Promise.all([
      request(app).post(`/api/publico/citas/${tokenDup}/cancelar`).set('Origin', ORIGEN),
      request(app).post(`/api/publico/citas/${tokenDup}/cancelar`).set('Origin', ORIGEN),
    ]);
    expect([c1.status, c2.status].sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await prisma.auditoria.count({ where: { entidadId: citaDup.id, accion: 'CITA_CANCELADA' } })).toBe(1);

    // 3) Dos cambios de estado simultáneos en el panel (CANCELADA vs ATENDIDA, 12 rondas): nunca revive.
    reloj.fijar(merida('2027-01-05T14:00'));
    for (let ronda = 0; ronda < 12; ronda += 1) {
      await prisma.cita.deleteMany();
      const { cita } = await crearCitaBd(prisma, {
        clienteId: cli.id,
        profesionalId: prof.id,
        servicioId: srv.id,
        inicio: merida('2027-01-05T09:00'),
        fin: merida('2027-01-05T10:00'),
      });

      const [resCancel, resAtendida] = await Promise.all([
        request(app)
          .patch(`/api/panel/citas/${cita.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookie)
          .send({ estado: 'CANCELADA' }),
        request(app)
          .patch(`/api/panel/citas/${cita.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookie)
          .send({ estado: 'ATENDIDA' }),
      ]);

      expect([resCancel.status, resAtendida.status].sort((a, b) => a - b)).toEqual([200, 409]);
      const final = await prisma.cita.findUniqueOrThrow({ where: { id: cita.id } });
      expect(final.estado).toBe(resCancel.status === 200 ? 'CANCELADA' : 'ATENDIDA');
    }
  });

  it('guardar un profesional dos veces a la vez y borrar un bloqueo dos veces a la vez nunca dan 500', async () => {
    await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const s1 = await crearServicio(prisma, { nombre: 'Corte' });
    const s2 = await crearServicio(prisma, { nombre: 'Tinte' });
    const prof = await crearProfesional(prisma, { nombre: 'Paola', servicioIds: [s1.id] });
    const cookie = await iniciarSesion(app, 'admin@ejemplo.test', 'clave-super-segura');

    // Guardar profesional concurrentemente con servicios compartidos y horarios distintos: nunca 500 ni mezcla.
    for (let ronda = 0; ronda < 6; ronda += 1) {
      const horariosA = [{ diaSemana: 1, inicioMin: 540, finMin: 720 }];
      const horariosB = [{ diaSemana: 3, inicioMin: 600, finMin: 840 }];
      const [rA, rB] = await Promise.all([
        request(app)
          .put(`/api/admin/profesionales/${prof.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookie)
          .send({ nombre: 'Paola A', color: '#111111', activo: true, orden: 0, servicioIds: [s1.id, s2.id], horarios: horariosA }),
        request(app)
          .put(`/api/admin/profesionales/${prof.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookie)
          .send({ nombre: 'Paola B', color: '#222222', activo: true, orden: 1, servicioIds: [s1.id], horarios: horariosB }),
      ]);
      expect(rA.status).toBe(200);
      expect(rB.status).toBe(200);

      const final = await prisma.profesional.findUniqueOrThrow({
        where: { id: prof.id },
        include: { horarios: true },
      });
      const tramos = final.horarios.map(({ diaSemana, inicioMin, finMin }) => ({ diaSemana, inicioMin, finMin }));
      expect(tramos).toEqual(final.nombre === 'Paola A' ? horariosA : horariosB);
    }

    // Borrar dos veces a la vez el mismo bloqueo: uno 204, uno 404 y una sola auditoría BLOQUEO_BORRADO.
    const bloqueo = await prisma.bloqueo.create({
      data: {
        profesionalId: prof.id,
        inicio: merida('2027-01-06T09:00'),
        fin: merida('2027-01-06T11:00'),
        motivo: 'Mantenimiento',
      },
    });
    const [b1, b2] = await Promise.all([
      request(app).delete(`/api/panel/bloqueos/${bloqueo.id}`).set('Origin', ORIGEN).set('Cookie', cookie),
      request(app).delete(`/api/panel/bloqueos/${bloqueo.id}`).set('Origin', ORIGEN).set('Cookie', cookie),
    ]);
    expect([b1.status, b2.status].sort((a, b) => a - b)).toEqual([204, 404]);
    expect(await prisma.auditoria.count({ where: { entidadId: bloqueo.id, accion: 'BLOQUEO_BORRADO' } })).toBe(1);
  });

  it('evita que una sesión sobreviva a un cambio de contraseña concurrente', async () => {
    const admin = await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura', rol: 'ADMIN' });
    const emp = await crearUsuario(prisma, {
      correo: 'emp@ejemplo.test',
      clave: 'clave-anterior-123',
      rol: 'EMPLEADO',
    });
    const cookieAdmin = await iniciarSesion(app, admin.correo, 'clave-super-segura');

    // Ejecutamos varias rondas de login con clave vieja contra cambio de clave simultáneo.
    for (let ronda = 0; ronda < 5; ronda += 1) {
      const claveVieja = `clave-vieja-ronda-${ronda}`;
      const claveNueva = `clave-nueva-ronda-${ronda}`;
      await request(app)
        .patch(`/api/admin/usuarios/${emp.id}`)
        .set('Origin', ORIGEN)
        .set('Cookie', cookieAdmin)
        .send({ clave: claveVieja });

      const [resLogin, resCambio] = await Promise.all([
        request(app)
          .post('/api/sesion')
          .set('Origin', ORIGEN)
          .send({ correo: emp.correo, clave: claveVieja }),
        request(app)
          .patch(`/api/admin/usuarios/${emp.id}`)
          .set('Origin', ORIGEN)
          .set('Cookie', cookieAdmin)
          .send({ clave: claveNueva }),
      ]);

      expect(resCambio.status).toBe(200);
      expect([200, 401]).toContain(resLogin.status);

      // Si el login terminó con 200, fue antes del cambio y la sesión ya debe haber sido borrada.
      expect(await prisma.sesion.count({ where: { usuarioId: emp.id } })).toBe(0);
    }
  });

  it('detecta errores reales de PostgreSQL por Prisma: 23P01, interbloqueo 40P01 y serialización 40001', async () => {
    // 1) 23P01 real (Cita_sin_solapes) directamente a través de Prisma.
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const prof = await crearProfesional(prisma, { nombre: 'Paola', servicioIds: [srv.id] });
    const cli = await crearCliente(prisma, { nombre: 'Solape', telefono: '+529996001234' });
    await crearCitaBd(prisma, {
      clienteId: cli.id,
      profesionalId: prof.id,
      servicioId: srv.id,
      inicio: merida('2027-01-05T10:00'),
      fin: merida('2027-01-05T11:00'),
    });

    let errorSolape: unknown = null;
    try {
      await prisma.cita.create({
        data: {
          clienteId: cli.id,
          nombreReserva: 'Solape 2',
          profesionalId: prof.id,
          servicioId: srv.id,
          inicio: merida('2027-01-05T10:30'),
          fin: merida('2027-01-05T11:30'),
          precioCentavos: 30_000,
          estado: 'CONFIRMADA',
          origen: 'WEB',
          tokenHash: hashToken(generarToken()),
        },
      });
    } catch (error) {
      errorSolape = error;
    }
    expect(errorSolape).not.toBeNull();
    expect(codigoSql(errorSolape)).toBe('23P01');
    expect(esErrorSolapeCita(errorSolape)).toBe(true);

    // 2) Interbloqueo real (40P01) provocado entre dos transacciones Prisma en orden inverso A->B y B->A.
    const sA = await crearServicio(prisma, { nombre: 'Deadlock A' });
    const sB = await crearServicio(prisma, { nombre: 'Deadlock B' });

    const provocarDeadlock = async (reintentar: boolean) => {
      let llegaron = 0;
      let abrirBarrera!: () => void;
      const barrera = new Promise<void>((r) => {
        abrirBarrera = r;
      });
      const sincronizarPrimerIntento = async (intento: number) => {
        if (intento > 1) return;
        llegaron += 1;
        if (llegaron === 2) abrirBarrera();
        await barrera;
      };

      const ejecutar = (primero: string, segundo: string) => {
        let intento = 0;
        const trabajo = async () => {
          intento += 1;
          await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "Servicio" WHERE "id" = ${primero}::uuid FOR UPDATE`;
            await sincronizarPrimerIntento(intento);
            await tx.$queryRaw`SELECT "id" FROM "Servicio" WHERE "id" = ${segundo}::uuid FOR UPDATE`;
          });
          return intento;
        };
        return reintentar ? conReintentos(trabajo, 4) : trabajo();
      };

      return Promise.allSettled([ejecutar(sA.id, sB.id), ejecutar(sB.id, sA.id)]);
    };

    const sinReintento = await provocarDeadlock(false);
    const rechazadoDeadlock = sinReintento.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rechazadoDeadlock).toBeDefined();
    expect(esErrorConflictoTransaccion(rechazadoDeadlock!.reason)).toBe(true);

    // Con conReintentos, el interbloqueo real se recupera y ambas transacciones terminan bien.
    const conReintentoDeadlock = await provocarDeadlock(true);
    expect(conReintentoDeadlock.every((r) => r.status === 'fulfilled')).toBe(true);

    // 3) Conflicto de serialización real (40001 / P2034) con transacciones Serializable.
    const provocarSerializacion = async (reintentar: boolean) => {
      let llegaron = 0;
      let abrirBarrera!: () => void;
      const barrera = new Promise<void>((r) => {
        abrirBarrera = r;
      });
      const sincronizarPrimerIntento = async (intento: number) => {
        if (intento > 1) return;
        llegaron += 1;
        if (llegaron === 2) abrirBarrera();
        await barrera;
      };

      const ejecutar = (leerId: string, escribirId: string, nuevoPrecio: number) => {
        let intento = 0;
        const trabajo = async () => {
          intento += 1;
          await prisma.$transaction(
            async (tx) => {
              await tx.servicio.findUnique({ where: { id: leerId } });
              await sincronizarPrimerIntento(intento);
              await tx.servicio.update({ where: { id: escribirId }, data: { precioCentavos: nuevoPrecio } });
            },
            { isolationLevel: 'Serializable' },
          );
          return intento;
        };
        return reintentar ? conReintentos(trabajo, 4) : trabajo();
      };

      return Promise.allSettled([
        ejecutar(sA.id, sB.id, 11_000),
        ejecutar(sB.id, sA.id, 22_000),
      ]);
    };

    const sinReintentoSer = await provocarSerializacion(false);
    const rechazadoSer = sinReintentoSer.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rechazadoSer).toBeDefined();
    expect(esErrorConflictoTransaccion(rechazadoSer!.reason)).toBe(true);

    const conReintentoSer = await provocarSerializacion(true);
    expect(conReintentoSer.every((r) => r.status === 'fulfilled')).toBe(true);
  });
});
