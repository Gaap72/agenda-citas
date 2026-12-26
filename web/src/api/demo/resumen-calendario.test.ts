import { USUARIOS_DEMO } from '@agenda/compartido';
import { describe, expect, it } from 'vitest';
import { ErrorApi } from '../api.ts';
import { doblarLinea, generarCalendarioIcs } from './calendario.ts';
import type { AlmacenDemo } from './estado.ts';
import { crearApiDemo } from './index.ts';
import { calcularResumen } from './resumen.ts';

function crearAlmacenMemoria(): AlmacenDemo {
  const datos = new Map<string, string>();
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
}

describe('API demo — resumen calculado a mano', () => {
  const zona = 'America/Merida'; // UTC-6

  it('calcula ingresos, por cobrar, ausencias, ocupación descontando bloqueos/cierres, porDia y porServicio', () => {
    // Lunes 2027-02-01 y martes 2027-02-02:
    // Prof A trabaja lunes 10:00-14:00 (240 min) y martes 10:00-14:00 (240 min) -> 480 min base.
    // Bloqueo propio de Prof A lunes 12:00-13:00 (60 min) y otro bloqueo encimado 12:30-13:30 (30 min extra) => 90 min descontados.
    // Cierre general todo el martes 00:00-24:00 => descuenta los 240 min del martes.
    // Minutos disponibles finales = 480 - 90 - 240 = 150 min.
    //
    // Citas lunes:
    // 1) Servicio S1: 60 min, $300.00 (30000), ATENDIDA
    // 2) Servicio S1: 30 min, $300.00 (30000), NO_ASISTIO
    // 3) Servicio S2: 30 min, $500.00 (50000), CONFIRMADA
    // 4) Servicio S2: 60 min, $500.00 (50000), CANCELADA (no cuenta en ocupación ni porDia ni porServicio)
    //
    // Minutos con cita (no canceladas) = 60 + 30 + 30 = 120 min.
    // Ocupación = 120 / 150 = 0.8 exacto.
    // Tasa de ausencias = 1 / (1 + 1) = 0.5 exacto.
    // Ingresos = 30000; Por cobrar = 50000.
    const resumen = calcularResumen({
      desde: '2027-02-01',
      hasta: '2027-02-02',
      zona,
      servicios: [
        { id: 's1', nombre: 'Corte', descripcion: '', duracionMin: 60, precioCentavos: 30_000, activo: true, orden: 0 },
        { id: 's2', nombre: 'Tinte', descripcion: '', duracionMin: 30, precioCentavos: 50_000, activo: true, orden: 1 },
      ],
      profesionales: [
        {
          id: 'p1',
          nombre: 'Ana',
          color: '#112233',
          activo: true,
          orden: 0,
          servicioIds: ['s1', 's2'],
          horarios: [
            { diaSemana: 1, inicioMin: 600, finMin: 840 },
            { diaSemana: 2, inicioMin: 600, finMin: 840 },
          ],
        },
      ],
      bloqueos: [
        { id: 'b1', profesionalId: 'p1', inicio: '2027-02-01T18:00:00Z', fin: '2027-02-01T19:00:00Z', motivo: 'Comida' },
        { id: 'b2', profesionalId: 'p1', inicio: '2027-02-01T18:30:00Z', fin: '2027-02-01T19:30:00Z', motivo: 'Solapado' },
        { id: 'b3', profesionalId: null, inicio: '2027-02-02T06:00:00Z', fin: '2027-02-03T06:00:00Z', motivo: 'Festivo' },
      ],
      citas: [
        { profesionalId: 'p1', servicioId: 's1', inicio: '2027-02-01T16:00:00Z', fin: '2027-02-01T17:00:00Z', precioCentavos: 30_000, estado: 'ATENDIDA' },
        { profesionalId: 'p1', servicioId: 's1', inicio: '2027-02-01T17:00:00Z', fin: '2027-02-01T17:30:00Z', precioCentavos: 30_000, estado: 'NO_ASISTIO' },
        { profesionalId: 'p1', servicioId: 's2', inicio: '2027-02-01T17:30:00Z', fin: '2027-02-01T18:00:00Z', precioCentavos: 50_000, estado: 'CONFIRMADA' },
        { profesionalId: 'p1', servicioId: 's2', inicio: '2027-02-01T19:30:00Z', fin: '2027-02-01T20:30:00Z', precioCentavos: 50_000, estado: 'CANCELADA' },
      ],
    });

    expect(resumen.citas).toEqual({ CONFIRMADA: 1, ATENDIDA: 1, NO_ASISTIO: 1, CANCELADA: 1 });
    expect(resumen.ingresosCentavos).toBe(30_000);
    expect(resumen.porCobrarCentavos).toBe(50_000);
    expect(resumen.ocupacion).toBeCloseTo(0.8, 6);
    expect(resumen.tasaAusencias).toBeCloseTo(0.5, 6);
    expect(resumen.porDia).toEqual([
      { fecha: '2027-02-01', citas: 3 },
      { fecha: '2027-02-02', citas: 0 },
    ]);
    expect(resumen.porServicio).toEqual([
      { servicioId: 's1', nombre: 'Corte', citas: 2, ingresosCentavos: 30_000 },
      { servicioId: 's2', nombre: 'Tinte', citas: 1, ingresosCentavos: 0 },
    ]);
  });

  it('devuelve ocupacion y tasaAusencias en null cuando no hay horario disponible ni citas evaluadas', () => {
    const resumen = calcularResumen({
      desde: '2027-02-07', // Domingo: sin horario
      hasta: '2027-02-07',
      zona,
      servicios: [],
      profesionales: [
        { id: 'p1', nombre: 'Ana', color: '#112233', activo: true, orden: 0, servicioIds: [], horarios: [{ diaSemana: 1, inicioMin: 600, finMin: 840 }] },
      ],
      bloqueos: [],
      citas: [],
    });

    expect(resumen.ocupacion).toBeNull();
    expect(resumen.tasaAusencias).toBeNull();
    expect(resumen.porDia).toEqual([{ fecha: '2027-02-07', citas: 0 }]);
  });

  it('acota panel.resumen al profesional del EMPLEADO', async () => {
    const api = crearApiDemo({
      almacen: crearAlmacenMemoria(),
      ahora: () => new Date('2027-01-06T15:00:00Z'),
      retardoMs: 0,
    });
    await api.sesion.entrar({ correo: USUARIOS_DEMO[0].correo, clave: USUARIOS_DEMO[0].clave });
    const resumenAdmin = await api.panel.resumen({ desde: '2027-01-01', hasta: '2027-01-10' });

    await api.sesion.entrar({ correo: USUARIOS_DEMO[1].correo, clave: USUARIOS_DEMO[1].clave });
    const resumenEmpleada = await api.panel.resumen({ desde: '2027-01-01', hasta: '2027-01-10' });

    const totalAdmin = Object.values(resumenAdmin.citas).reduce((a, b) => a + b, 0);
    const totalEmpleada = Object.values(resumenEmpleada.citas).reduce((a, b) => a + b, 0);
    expect(totalAdmin).toBeGreaterThan(totalEmpleada);
    expect(totalEmpleada).toBeGreaterThan(0);
  });
});

describe('API demo — archivo .ics (RFC 5545)', () => {
  const codificador = new TextEncoder();

  it('cumple CRLF, límite de 75 octetos UTF-8, texto escapado y horas en UTC', () => {
    const ics = generarCalendarioIcs({
      cita: {
        id: '00000000-0000-4000-8000-000000000099',
        folio: 42,
        estado: 'CONFIRMADA',
        inicio: '2027-02-10T16:30:00.000Z',
        fin: '2027-02-10T17:15:00.000Z',
        nombreReserva: 'Sofía; Núñez, López',
        notas: 'Traer referencia\\foto\nLlegar 5 min antes',
      },
      servicio: { nombre: 'Peinado especial para celebración tradicional yucateca con trenzas' },
      profesional: { id: 'p1', nombre: 'Paola Canché', color: '#b03a6b' },
      negocio: {
        nombre: 'Estética Flamboyán',
        direccion: 'Calle 00 #000, Col. Ejemplo; Mérida, Yucatán',
        telefono: '+529995550100',
      },
      ahora: new Date('2027-02-01T12:00:00.000Z'),
    });

    // Todos los saltos son CRLF (ningún LF suelto) y termina en CRLF.
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replaceAll('\r\n', '')).not.toContain('\n');
    expect(ics.replaceAll('\r\n', '')).not.toContain('\r');

    // Ninguna línea supera 75 octetos UTF-8.
    const lineas = ics.slice(0, -2).split('\r\n');
    for (const linea of lineas) {
      expect(codificador.encode(linea).length).toBeLessThanOrEqual(75);
    }

    // Al desdoblar, se recuperan las propiedades completas con texto escapado y UTC.
    const desdoblado = ics.replaceAll('\r\n ', '');
    expect(desdoblado).toContain('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n');
    expect(desdoblado).toContain('DTSTAMP:20270201T120000Z\r\n');
    expect(desdoblado).toContain('DTSTART:20270210T163000Z\r\n');
    expect(desdoblado).toContain('DTEND:20270210T171500Z\r\n');
    expect(desdoblado).toContain('STATUS:CONFIRMED\r\n');
    expect(desdoblado).toContain('LOCATION:Calle 00 #000\\, Col. Ejemplo\\; Mérida\\, Yucatán\r\n');
    expect(desdoblado).toContain('Reservado por: Sofía\\; Núñez\\, López');
    expect(desdoblado).toContain('Traer referencia\\\\foto\\nLlegar 5 min antes');
    expect(desdoblado).toContain('END:VEVENT\r\nEND:VCALENDAR\r\n');
  });

  it('no parte caracteres multibyte al doblar a 75 octetos', () => {
    const lineaLarga = `SUMMARY:${'áéíóúñ—'.repeat(20)}`;
    const doblada = doblarLinea(lineaLarga);
    for (const parte of doblada.split('\r\n')) {
      expect(codificador.encode(parte).length).toBeLessThanOrEqual(75);
    }
    expect(doblada.replaceAll('\r\n ', '')).toBe(lineaLarga);
  });

  it('publico.calendario genera .ics por token y devuelve NO_ENCONTRADO si no existe', async () => {
    const api = crearApiDemo({
      almacen: crearAlmacenMemoria(),
      ahora: () => new Date('2027-01-06T15:00:00Z'),
      retardoMs: 0,
    });
    const servicio = (await api.publico.servicios())[0]!;
    const disp = await api.publico.disponibilidad({ servicioId: servicio.id, desde: '2027-01-26', dias: 1 });
    const reserva = await api.publico.reservar({
      servicioId: servicio.id,
      profesionalId: disp.dias[0]!.huecos[0]!.profesionalIds[0]!,
      inicio: disp.dias[0]!.huecos[0]!.inicio,
      cliente: { nombre: 'Calendario Demo', telefono: '999 555 0199', correo: '' },
    });

    const ics = await api.publico.calendario(reserva.token);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain(`Folio: #${reserva.cita.folio}`);

    await api.publico.cancelar(reserva.token);
    const icsCancelada = await api.publico.calendario(reserva.token);
    expect(icsCancelada).toContain('STATUS:CANCELLED\r\n');

    await expect(api.publico.calendario('desconocido')).rejects.toMatchObject<Partial<ErrorApi>>({
      codigo: 'NO_ENCONTRADO',
    });
  });
});
