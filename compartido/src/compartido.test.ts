// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { describe, expect, it } from 'vitest';
import {
  calcularHuecos, camposConError, elegirProfesional, esquemaBloqueo, esquemaEditarCita, esquemaProfesional, esquemaRangoCitas, esquemaReservar,
  fechaEnZona, formatearDia, formatearDuracion, formatearHora, formatearPrecio, formatearTelefono, horaAMinutos, instanteLocal,
  esquemaNegocio, limitesDelDia, minutosAHora, normalizarBusqueda, normalizarTelefono, seSolapan, sumarDias, terminoBusqueda, textoBusquedaCliente,
} from './index.ts';
import type { OpcionesHuecos } from './index.ts';

const MERIDA = 'America/Merida';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Hora de reloj en Mérida (UTC-6) como instante. */
const m = (texto: string) => new Date(`${texto}-06:00`);
const horas = (d: { huecos: { inicio: Date }[] } | undefined) => d?.huecos.map((h) => formatearHora(h.inicio, MERIDA));

// Martes 5 de enero de 2027, con el reloj parado en el lunes 4 a las 08:00.
const base: OpcionesHuecos = {
  ahora: m('2027-01-04T08:00'), zona: MERIDA, desde: '2027-01-05', dias: 1, duracionMin: 60, intervaloMin: 30,
  antelacionMinimaMin: 60, diasMaximos: 30, cierres: [],
  profesionales: [{ id: 'ana', horarios: [{ diaSemana: 2, inicioMin: 540, finMin: 720 }], ocupado: [] }],
};

describe('huecos', () => {
  it('ofrece solo los inicios en los que cabe la cita completa', () => {
    expect(horas(calcularHuecos(base)[0])).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00']);
  });
  it('quita los que pisan una cita y conserva los que la tocan por el borde', () => {
    const ocupado = [{ inicio: m('2027-01-05T10:00'), fin: m('2027-01-05T10:30') }];
    expect(horas(calcularHuecos({ ...base, profesionales: [{ ...base.profesionales[0]!, ocupado }] })[0])).toEqual(['09:00', '10:30', '11:00']);
  });
  it('respeta la pausa entre dos tramos del mismo día', () => {
    const horarios = [{ diaSemana: 2, inicioMin: 540, finMin: 600 }, { diaSemana: 2, inicioMin: 960, finMin: 1050 }];
    expect(horas(calcularHuecos({ ...base, profesionales: [{ id: 'ana', horarios, ocupado: [] }] })[0])).toEqual(['09:00', '16:00', '16:30']);
  });
  it('aplica la antelación mínima el mismo día', () => {
    expect(horas(calcularHuecos({ ...base, ahora: m('2027-01-05T09:10') })[0])).toEqual(['10:30', '11:00']);
  });
  it('no ofrece días pasados ni más allá del máximo, pero los devuelve vacíos', () => {
    const dias = calcularHuecos({ ...base, desde: '2027-01-03', dias: 10, diasMaximos: 7 });
    expect(dias).toHaveLength(10);
    expect(dias.filter((d) => d.huecos.length).map((d) => d.fecha)).toEqual(['2027-01-05']);
  });
  it('un cierre del negocio afecta a todos', () => {
    const cierres = [{ inicio: m('2027-01-05T00:00'), fin: m('2027-01-06T00:00') }];
    expect(calcularHuecos({ ...base, cierres })[0]!.huecos).toEqual([]);
  });
  it('un cierre que empezó días antes también cuenta', () => {
    const cierres = [{ inicio: m('2027-01-01T00:00'), fin: m('2027-01-05T10:00') }];
    expect(horas(calcularHuecos({ ...base, cierres })[0])).toEqual(['10:00', '10:30', '11:00']);
  });
  it('junta en un hueco a todos los profesionales libres', () => {
    const beto = { id: 'beto', horarios: [{ diaSemana: 2, inicioMin: 600, finMin: 660 }], ocupado: [] };
    const dia = calcularHuecos({ ...base, profesionales: [...base.profesionales, beto] })[0]!;
    expect(dia.huecos.find((h) => formatearHora(h.inicio, MERIDA) === '10:00')?.profesionalIds).toEqual(['ana', 'beto']);
    expect(dia.huecos.find((h) => formatearHora(h.inicio, MERIDA) === '09:00')?.profesionalIds).toEqual(['ana']);
  });
  it('salta las horas que no existen al cambiar al horario de verano', () => {
    // En Nueva York, el 14 de marzo de 2027 el reloj pasa de las 02:00 a las 03:00.
    const dias = calcularHuecos({
      ...base, zona: 'America/New_York', ahora: new Date('2027-03-13T12:00Z'), desde: '2027-03-14', duracionMin: 30,
      profesionales: [{ id: 'ana', horarios: [{ diaSemana: 7, inicioMin: 60, finMin: 240 }], ocupado: [] }],
    });
    expect(dias[0]!.huecos.map((h) => formatearHora(h.inicio, 'America/New_York'))).toEqual(['01:00', '01:30', '03:00', '03:30']);
  });
  it('con intervalo o duración no válidos no entra en un bucle infinito', () => {
    expect(calcularHuecos({ ...base, intervaloMin: 0 })).toEqual([]);
    expect(calcularHuecos({ ...base, duracionMin: 0 })).toEqual([]);
  });
  it('reparte al que menos citas tiene y, con empate, respeta el orden', () => {
    expect(elegirProfesional(['a', 'b'], new Map([['a', 3], ['b', 1]]))).toBe('b');
    expect(elegirProfesional(['a', 'b'], new Map())).toBe('a');
    expect(elegirProfesional([], new Map())).toBeNull();
  });
  it('tocarse por el borde no es solaparse', () => {
    const a = { inicio: new Date(0), fin: new Date(10) };
    expect(seSolapan(a, { inicio: new Date(10), fin: new Date(20) })).toBe(false);
    expect(seSolapan(a, { inicio: new Date(9), fin: new Date(20) })).toBe(true);
  });
});

describe('fechas', () => {
  it('usa el día del negocio, no el de UTC', () => {
    expect(fechaEnZona(new Date('2027-01-05T03:00Z'), MERIDA)).toBe('2027-01-04');
    expect(limitesDelDia('2027-01-05', MERIDA)).toEqual({ inicio: m('2027-01-05T00:00'), fin: m('2027-01-06T00:00') });
  });
  it('suma días al cambiar de mes, de año y en bisiesto', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('convierte horas de reloj', () => {
    expect(horaAMinutos('09:30')).toBe(570);
    expect(horaAMinutos('24:00')).toBe(1440);
    expect([horaAMinutos('24:01'), horaAMinutos('9:75'), horaAMinutos('x')]).toEqual([null, null, null]);
    expect(minutosAHora(570)).toBe('09:30');
    expect(instanteLocal('2027-01-05', 1440, MERIDA)).toEqual(m('2027-01-06T00:00'));
  });
});

describe('teléfono y formato', () => {
  it.each([
    ['999 123 4567', '+529991234567'], ['(999) 123-4567', '+529991234567'], ['+52 1 999 123 4567', '+529991234567'],
    ['529991234567', '+529991234567'], ['+1 415 555 0132', '+14155550132'], ['0052 999 123 4567', '+529991234567'],
  ])('%s → %s', (entrada, salida) => expect(normalizarTelefono(entrada)).toBe(salida));
  it.each(['', '123', '99912345678', 'llámame', '+52 999 123', '999-123-456x'])('rechaza «%s»', (t) => expect(normalizarTelefono(t)).toBeNull());
  it('da formato en español de México', () => {
    expect(formatearTelefono('+529991234567')).toBe('999 123 4567');
    expect(formatearPrecio(35050).replace(/\s/g, '')).toBe('$350.50');
    expect([formatearDuracion(45), formatearDuracion(60), formatearDuracion(95)]).toEqual(['45 min', '1 h', '1 h 35 min']);
    expect(formatearDia('2027-01-06T03:00:00Z', MERIDA)).toMatch(/martes.*5 de enero/);
  });
});

describe('búsqueda', () => {
  const sofia = textoBusquedaCliente({ nombre: 'Sofía  Muñoz', telefono: '+529995550101', correo: 'S@correo.example' });
  it.each(['sofia', 'SOFÍA mu', '999 555 01', '(999) 555-0101', '+52 999', 's@correo'])('«%s» encuentra a Sofía', (b) => expect(sofia).toContain(terminoBusqueda(b)));
  it('no toca los comodines de SQL: son texto normal', () => expect(normalizarBusqueda('100%_')).toBe('100%_'));
});

describe('contrato', () => {
  it('los mensajes por defecto salen en español', () => {
    const r = esquemaNegocio.safeParse({ intervaloMin: 2 });
    expect(camposConError(r.error!).intervaloMin).toMatch(/pequeño|mínimo|menor/i);
  });
  it('rechaza caracteres de control y fechas imposibles, pero admite saltos de línea en las notas', () => {
    const con = (cambios: object) => esquemaReservar.safeParse({ ...reserva, ...cambios }).success;
    expect(con({ notas: 'uno\ndos' })).toBe(true);
    expect(con({ notas: 'a\u0000b' })).toBe(false);
    expect(con({ cliente: { ...reserva.cliente, nombre: 'So\u0007fía' } })).toBe(false);
    expect(con({ inicio: '0000-01-01T00:00:00Z' })).toBe(false);
  });
  const reserva = { servicioId: uuid(1), profesionalId: null, inicio: '2027-01-05T15:00:00Z', cliente: { nombre: ' Sofía ', telefono: '999 123 4567', correo: '' } };
  it('limpia y normaliza una reserva', () => {
    expect(esquemaReservar.parse(reserva)).toEqual({ ...reserva, notas: '', cliente: { nombre: 'Sofía', telefono: '+529991234567', correo: undefined } });
  });
  it('dice qué campo está mal', () => {
    const r = esquemaReservar.safeParse({ ...reserva, inicio: 'mañana', cliente: { nombre: '', telefono: '1', correo: 'x' } });
    expect(Object.keys(camposConError(r.error!)).sort()).toEqual(['cliente.correo', 'cliente.nombre', 'cliente.telefono', 'inicio']);
  });
  it('rechaza rangos al revés o demasiado largos y ediciones vacías', () => {
    expect(esquemaRangoCitas.safeParse({ desde: '2027-01-02', hasta: '2027-01-01' }).success).toBe(false);
    expect(esquemaRangoCitas.safeParse({ desde: '2027-01-01', hasta: '2027-12-01' }).success).toBe(false);
    expect(esquemaEditarCita.safeParse({}).success).toBe(false);
    expect(esquemaBloqueo.safeParse({ profesionalId: null, inicio: '2027-01-02T00:00:00Z', fin: '2027-01-02T00:00:00Z' }).success).toBe(false);
  });
  it('no deja horarios que se pisen el mismo día', () => {
    const p = (horarios: unknown) => esquemaProfesional.safeParse({ nombre: 'Ana', color: '#aa3366', servicioIds: [], horarios }).success;
    expect(p([{ diaSemana: 1, inicioMin: 540, finMin: 720 }, { diaSemana: 1, inicioMin: 700, finMin: 800 }])).toBe(false);
    expect(p([{ diaSemana: 1, inicioMin: 540, finMin: 720 }, { diaSemana: 1, inicioMin: 720, finMin: 800 }])).toBe(true);
    expect(p([{ diaSemana: 1, inicioMin: 540, finMin: 720 }, { diaSemana: 2, inicioMin: 600, finMin: 800 }])).toBe(true);
  });
});
