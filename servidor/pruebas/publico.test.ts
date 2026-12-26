import { MAX_CITAS_ACTIVAS } from '@agenda/compartido';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ORIGEN,
  crearCliente,
  crearEntornoPruebas,
  crearNegocio,
  crearProfesional,
  crearServicio,
  crearUsuario,
  limpiarBd,
  merida,
} from './ayudantes.ts';

const { prisma, reloj, app } = crearEntornoPruebas();

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  reloj.fijar(merida('2027-01-04T08:00')); // Lunes 4 de enero
  await limpiarBd(prisma);
  await crearNegocio(prisma);
});

describe('rutas públicas y reglas de reserva en línea', () => {
  it('responde en /api/salud y da 404 JSON en rutas /api desconocidas', async () => {
    const salud = await request(app).get('/api/salud');
    expect(salud.status).toBe(200);
    expect(salud.body).toEqual({ estado: 'ok' });

    const desconocida = await request(app).get('/api/no-existe');
    expect(desconocida.status).toBe(404);
    expect(desconocida.body.error.codigo).toBe('NO_ENCONTRADO');
  });

  it('devuelve negocio público sin campos internos y solo servicios activos con profesional activo', async () => {
    const neg = await request(app).get('/api/publico/negocio');
    expect(neg.status).toBe(200);
    expect(Object.keys(neg.body).sort()).toEqual([
      'diasMaximos',
      'direccion',
      'horasCancelacion',
      'nombre',
      'telefono',
      'zonaHoraria',
    ]);

    const sActivo = await crearServicio(prisma, { nombre: 'Corte', orden: 1 });
    const sSinProf = await crearServicio(prisma, { nombre: 'Sin profesional', orden: 2 });
    const sInactivo = await crearServicio(prisma, { nombre: 'Inactivo', activo: false, orden: 3 });

    const pActivo = await crearProfesional(prisma, {
      nombre: 'Paola',
      servicioIds: [sActivo.id, sInactivo.id],
    });
    await crearProfesional(prisma, {
      nombre: 'Inactivo',
      activo: false,
      servicioIds: [sActivo.id, sSinProf.id],
    });

    const res = await request(app).get('/api/publico/servicios');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      id: sActivo.id,
      nombre: 'Corte',
      profesionales: [{ id: pActivo.id, nombre: 'Paola' }],
    });
  });

  it('calcula disponibilidad y valida errores de consulta', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 60 });
    const srvInactivo = await crearServicio(prisma, { nombre: 'Viejo', activo: false });
    const prof = await crearProfesional(prisma, {
      nombre: 'Ana',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 660 }], // Martes 09:00-11:00
    });
    const profAjeno = await crearProfesional(prisma, { nombre: 'Luis', servicioIds: [] });

    const ok = await request(app)
      .get('/api/publico/disponibilidad')
      .query({ servicioId: srv.id, desde: '2027-01-05', dias: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.dias).toHaveLength(1);
    expect(ok.body.dias[0].huecos.map((h: { inicio: string }) => h.inicio)).toEqual([
      merida('2027-01-05T09:00').toISOString(),
      merida('2027-01-05T09:30').toISOString(),
      merida('2027-01-05T10:00').toISOString(),
    ]);

    const mal = await request(app).get('/api/publico/disponibilidad').query({ servicioId: 'no-uuid', desde: 'mal' });
    expect(mal.status).toBe(400);
    expect(mal.body.error.codigo).toBe('DATOS_NO_VALIDOS');
    expect(mal.body.error.campos).toHaveProperty('servicioId');

    const inactivo = await request(app)
      .get('/api/publico/disponibilidad')
      .query({ servicioId: srvInactivo.id, desde: '2027-01-05', dias: 1 });
    expect(inactivo.status).toBe(404);

    const noRelacionado = await request(app)
      .get('/api/publico/disponibilidad')
      .query({ servicioId: srv.id, profesionalId: profAjeno.id, desde: '2027-01-05', dias: 1 });
    expect(noRelacionado.status).toBe(404);

    const conProf = await request(app)
      .get('/api/publico/disponibilidad')
      .query({ servicioId: srv.id, profesionalId: prof.id, desde: '2027-01-05', dias: 1 });
    expect(conProf.status).toBe(200);
    expect(conProf.body.dias[0].huecos).toHaveLength(3);
  });

  it('no modifica datos de un cliente existente y no filtra datos sensibles en respuestas públicas', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 60, precioCentavos: 28_000 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Paola',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }],
    });
    const admin = await crearUsuario(prisma, { correo: 'admin@ejemplo.test', clave: 'clave-super-segura' });
    const clienteExistente = await crearCliente(prisma, {
      nombre: 'Nombre Registrado Privado',
      telefono: '+529991112233',
      correo: null,
      notas: 'Nota privada interna',
    });

    const reserva = await request(app)
      .post('/api/publico/citas')
      .set('Origin', ORIGEN)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-05T09:00').toISOString(),
        cliente: {
          nombre: 'Alias Público',
          telefono: '999 111 2233',
          correo: 'intento@correo.example',
        },
        notas: 'Llego puntual',
      });

    expect(reserva.status).toBe(201);
    const { token, cita } = reserva.body;
    expect(cita.nombre).toBe('Alias Público');

    // El cliente en la base NO debe haberse alterado (ni siquiera el correo vacío).
    const clienteBd = await prisma.cliente.findUniqueOrThrow({ where: { id: clienteExistente.id } });
    expect(clienteBd.nombre).toBe('Nombre Registrado Privado');
    expect(clienteBd.correo).toBeNull();
    expect(clienteBd.notas).toBe('Nota privada interna');

    // En la base solo se guarda el hash SHA-256, no el token plano.
    const citaBd = await prisma.cita.findFirstOrThrow();
    expect(citaBd.tokenHash).not.toBe(token);
    expect(citaBd.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    // Comprobar privacidad en TODAS las respuestas públicas.
    const consulta = await request(app).get(`/api/publico/citas/${token}`);
    expect(consulta.status).toBe(200);
    const ics = await request(app).get(`/api/publico/citas/${token}/calendario.ics`);
    expect(ics.status).toBe(200);
    const reprogram = await request(app)
      .post(`/api/publico/citas/${token}/reprogramar`)
      .set('Origin', ORIGEN)
      .send({ inicio: merida('2027-01-05T10:00').toISOString(), profesionalId: prof.id });
    expect(reprogram.status).toBe(200);
    const cancel = await request(app).post(`/api/publico/citas/${token}/cancelar`).set('Origin', ORIGEN);
    expect(cancel.status).toBe(200);

    const textosPublicos = [
      JSON.stringify(reserva.body),
      JSON.stringify(consulta.body),
      ics.text,
      JSON.stringify(reprogram.body),
      JSON.stringify(cancel.body),
    ];
    for (const texto of textosPublicos) {
      expect(texto).not.toContain('+529991112233');
      expect(texto).not.toContain('9991112233');
      expect(texto).not.toContain('intento@correo.example');
      expect(texto).not.toContain('Nombre Registrado Privado');
      expect(texto).not.toContain('Nota privada interna');
      expect(texto).not.toContain(citaBd.tokenHash);
      expect(texto).not.toContain(admin.claveHash);
    }

    // Token desconocido da 404.
    expect((await request(app).get('/api/publico/citas/token-que-no-existe')).status).toBe(404);
  });

  it('reparte con elegirProfesional cuando profesionalId es null y rechaza huecos fuera de horario', async () => {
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

    // Primera cita con profesionalId: null -> empate (0 vs 0), elige primero por orden (profA).
    const r1 = await request(app)
      .post('/api/publico/citas')
      .set('Origin', ORIGEN)
      .send({
        servicioId: srv.id,
        profesionalId: null,
        inicio: merida('2027-01-05T09:00').toISOString(),
        cliente: { nombre: 'Uno', telefono: '9990000001' },
      });
    expect(r1.status).toBe(201);
    expect(r1.body.cita.profesional.id).toBe(profA.id);

    // Segunda cita el mismo día en otro horario con profesionalId: null -> profB tiene menos citas (0 < 1).
    const r2 = await request(app)
      .post('/api/publico/citas')
      .set('Origin', ORIGEN)
      .send({
        servicioId: srv.id,
        profesionalId: null,
        inicio: merida('2027-01-05T10:30').toISOString(),
        cliente: { nombre: 'Dos', telefono: '9990000002' },
      });
    expect(r2.status).toBe(201);
    expect(r2.body.cita.profesional.id).toBe(profB.id);

    // Fuera de horario -> 409 HUECO_OCUPADO.
    const fuera = await request(app)
      .post('/api/publico/citas')
      .set('Origin', ORIGEN)
      .send({
        servicioId: srv.id,
        profesionalId: profA.id,
        inicio: merida('2027-01-05T15:00').toISOString(),
        cliente: { nombre: 'Tres', telefono: '9990000003' },
      });
    expect(fuera.status).toBe(409);
    expect(fuera.body.error.codigo).toBe('HUECO_OCUPADO');
  });

  it('respeta MAX_CITAS_ACTIVAS por teléfono y permite reprogramar sobre su propio hueco conservando folio, precio y token', async () => {
    const srv = await crearServicio(prisma, { duracionMin: 60, precioCentavos: 25_000 });
    const prof = await crearProfesional(prisma, {
      nombre: 'Ana',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 960 }],
    });

    const tokens: string[] = [];
    for (let i = 0; i < MAX_CITAS_ACTIVAS; i += 1) {
      const hora = `${String(9 + i).padStart(2, '0')}:00`;
      const r = await request(app)
        .post('/api/publico/citas')
        .set('Origin', ORIGEN)
        .send({
          servicioId: srv.id,
          profesionalId: prof.id,
          inicio: merida(`2027-01-05T${hora}`).toISOString(),
          cliente: { nombre: 'Sofía', telefono: '9991234567' },
        });
      expect(r.status).toBe(201);
      tokens.push(r.body.token);
    }

    // La cuarta cita activa falla con LIMITE_RESERVAS.
    const cuarta = await request(app)
      .post('/api/publico/citas')
      .set('Origin', ORIGEN)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-05T13:00').toISOString(),
        cliente: { nombre: 'Sofía', telefono: '9991234567' },
      });
    expect(cuarta.status).toBe(409);
    expect(cuarta.body.error.codigo).toBe('LIMITE_RESERVAS');

    // Cambiamos el precio del servicio; reprogramar la cita 1 (de 09:00 a 09:30, solapando consigo misma)
    // debe conservar folio, precio original (25_000) y token.
    await prisma.servicio.update({ where: { id: srv.id }, data: { precioCentavos: 40_000 } });
    const original = (await request(app).get(`/api/publico/citas/${tokens[0]}`)).body;

    // Primero cancelamos la cita de las 10:00 para dejar libre 09:30-10:30.
    await request(app).post(`/api/publico/citas/${tokens[1]}/cancelar`).set('Origin', ORIGEN);

    const repro = await request(app)
      .post(`/api/publico/citas/${tokens[0]}/reprogramar`)
      .set('Origin', ORIGEN)
      .send({ inicio: merida('2027-01-05T09:30').toISOString(), profesionalId: prof.id });
    expect(repro.status).toBe(200);
    expect(repro.body.folio).toBe(original.folio);
    expect(repro.body.precioCentavos).toBe(25_000);
    expect(repro.body.inicio).toBe(merida('2027-01-05T09:30').toISOString());

    // El mismo token sigue funcionando.
    const verificacion = await request(app).get(`/api/publico/citas/${tokens[0]}`);
    expect(verificacion.status).toBe(200);
    expect(verificacion.body.folio).toBe(original.folio);

    // Con menos de horasCancelacion (3 h), no se puede cancelar ni reprogramar -> 409 FUERA_DE_PLAZO.
    reloj.fijar(merida('2027-01-05T07:00')); // faltan 2h30m para las 09:30
    const tardeConsulta = await request(app).get(`/api/publico/citas/${tokens[0]}`);
    expect(tardeConsulta.body.modificable).toBe(false);

    const tardeCancelar = await request(app).post(`/api/publico/citas/${tokens[0]}/cancelar`).set('Origin', ORIGEN);
    expect(tardeCancelar.status).toBe(409);
    expect(tardeCancelar.body.error.codigo).toBe('FUERA_DE_PLAZO');

    const tardeRepro = await request(app)
      .post(`/api/publico/citas/${tokens[0]}/reprogramar`)
      .set('Origin', ORIGEN)
      .send({ inicio: merida('2027-01-05T13:00').toISOString(), profesionalId: prof.id });
    expect(tardeRepro.status).toBe(409);
    expect(tardeRepro.body.error.codigo).toBe('FUERA_DE_PLAZO');
  });

  it('genera un archivo .ics válido según RFC 5545 (CRLF, <=75 octetos, texto escapado y UTC)', async () => {
    await prisma.negocio.update({
      where: { id: 1 },
      data: {
        nombre: 'Estética Flamboyán, Salón & Spa; Edición Especial',
        direccion: 'Calle 60 #123, Col. Centro; Mérida, Yucatán\\México',
      },
    });
    const srv = await crearServicio(prisma, {
      nombre: 'Tratamiento capilar reconstructivo de queratina orgánica con hidratación profunda',
      duracionMin: 60,
    });
    const prof = await crearProfesional(prisma, {
      nombre: 'Paola Canché, Estilista; Nivel 1',
      servicioIds: [srv.id],
      horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }],
    });

    const reserva = await request(app)
      .post('/api/publico/citas')
      .set('Origin', ORIGEN)
      .send({
        servicioId: srv.id,
        profesionalId: prof.id,
        inicio: merida('2027-01-05T10:00').toISOString(),
        cliente: { nombre: 'Sofía', telefono: '9995550199' },
      });
    expect(reserva.status).toBe(201);

    const res = await request(app).get(`/api/publico/citas/${reserva.body.token}/calendario.ics`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/calendar/i);

    const crudo = res.text;
    // Solo CRLF, nunca LF suelto.
    expect(crudo.endsWith('\r\n')).toBe(true);
    expect(crudo.replaceAll('\r\n', '')).not.toContain('\n');

    // Cada línea física debe medir como máximo 75 octetos UTF-8.
    const lineas = crudo.slice(0, -2).split('\r\n');
    expect(lineas.some((l) => l.startsWith(' '))).toBe(true); // Hubo plegado de línea larga.
    for (const linea of lineas) {
      expect(Buffer.byteLength(linea, 'utf8')).toBeLessThanOrEqual(75);
    }

    // Al desplegar (quitar CRLF + espacio), verificamos horas UTC y texto escapado.
    const desplegado = crudo.replaceAll('\r\n ', '');
    expect(desplegado).toContain('BEGIN:VCALENDAR\r\n');
    expect(desplegado).toContain('END:VCALENDAR\r\n');
    expect(desplegado).toContain('DTSTART:20270105T160000Z\r\n');
    expect(desplegado).toContain('DTEND:20270105T170000Z\r\n');
    expect(desplegado).toContain('DTSTAMP:20270104T140000Z\r\n');
    expect(desplegado).toContain('Estética Flamboyán\\, Salón & Spa\\; Edición Especial');
    expect(desplegado).toContain('Mérida\\, Yucatán\\\\México');
    expect(desplegado).toContain('Paola Canché\\, Estilista\\; Nivel 1');
  });
});
