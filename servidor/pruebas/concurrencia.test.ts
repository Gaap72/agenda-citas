import { MAX_CITAS_ACTIVAS } from '@agenda/compartido';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { conReintentos } from '../src/bd.ts';
import {
  ORIGEN,
  crearEntornoPruebas,
  crearNegocio,
  crearProfesional,
  crearServicio,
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

  it('reintenta hasta 3 veces ante errores de interbloqueo (40P01) o serialización (40001)', async () => {
    let intentos = 0;
    const resultado = await conReintentos(async () => {
      intentos += 1;
      if (intentos < 3) {
        throw Object.assign(new Error('deadlock detected'), { code: intentos === 1 ? '40P01' : '40001' });
      }
      return 'ok';
    });
    expect(resultado).toBe('ok');
    expect(intentos).toBe(3);

    let fallos = 0;
    await expect(
      conReintentos(async () => {
        fallos += 1;
        throw Object.assign(new Error('serialization failure'), { code: '40001' });
      }),
    ).rejects.toThrow('serialization failure');
    expect(fallos).toBe(3);
  });
});
