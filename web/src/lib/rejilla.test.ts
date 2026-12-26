// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { Bloqueo, CitaPanel, ProfesionalPanel, TramoHorario } from '@agenda/compartido';
import { describe, expect, it } from 'vitest';
import { minutosEnZona } from './fechas.ts';
import {
  calcularLimitesRejilla,
  colocarBloqueosEnRejilla,
  colocarEnRejilla,
  etiquetaHorarioBloqueo,
  horaInicialNuevaCita,
  tramosFueraDeHorario,
  tramosLibresEnRejilla,
} from './rejilla.ts';

function crearCita(
  id: string,
  folio: number,
  inicio: string,
  fin: string,
  estado: CitaPanel['estado'] = 'CONFIRMADA',
): CitaPanel {
  return {
    id,
    folio,
    estado,
    origen: 'WEB',
    nombreReserva: 'Sofía Ejemplo',
    inicio,
    fin,
    precioCentavos: 28_000,
    notas: '',
    notasInternas: '',
    creadaEn: '2026-05-01T12:00:00.000Z',
    servicio: { id: 'srv-1', nombre: 'Corte de cabello', duracionMin: 60 },
    profesional: { id: 'prof-1', nombre: 'Paola Canché', color: '#b03a6b' },
    cliente: { id: 'cli-1', nombre: 'Sofía Ejemplo', telefono: '+529995550101', correo: null },
  };
}

describe('colocación en la rejilla de agenda', () => {
  const zona = 'America/Merida'; // UTC-6 todo el año
  const fecha = '2026-05-12';

  it('coloca y dimensiona cada cita proporcionalmente a su duración', () => {
    // 10:00–11:00 y 12:30–13:15 en America/Merida (UTC-6 -> 16:00–17:00Z y 18:30–19:15Z)
    const citas = [
      crearCita('c1', 1, '2026-05-12T16:00:00.000Z', '2026-05-12T17:00:00.000Z'),
      crearCita('c2', 2, '2026-05-12T18:30:00.000Z', '2026-05-12T19:15:00.000Z'),
    ];

    const colocadas = colocarEnRejilla(citas, fecha, zona, 480, 1080);
    expect(colocadas).toHaveLength(2);

    expect(colocadas[0]!.inicioMin).toBe(600);
    expect(colocadas[0]!.finMin).toBe(660);
    expect(colocadas[0]!.topPorc).toBeCloseTo(20, 5);
    expect(colocadas[0]!.altoPorc).toBeCloseTo(10, 5);
    expect(colocadas[0]!.columna).toBe(0);
    expect(colocadas[0]!.totalColumnas).toBe(1);

    expect(colocadas[1]!.inicioMin).toBe(750);
    expect(colocadas[1]!.finMin).toBe(795);
    expect(colocadas[1]!.topPorc).toBeCloseTo(45, 5);
    expect(colocadas[1]!.altoPorc).toBeCloseTo(7.5, 5);
  });

  it('reparte en columnas paralelas cuando hay citas que se empalman', () => {
    const citas = [
      crearCita('c1', 1, '2026-05-12T16:00:00.000Z', '2026-05-12T17:00:00.000Z'),
      crearCita('c2', 2, '2026-05-12T16:30:00.000Z', '2026-05-12T17:30:00.000Z'),
      crearCita('c3', 3, '2026-05-12T19:00:00.000Z', '2026-05-12T20:00:00.000Z'),
    ];

    const colocadas = colocarEnRejilla(citas, fecha, zona, 480, 1080);
    expect(colocadas).toHaveLength(3);

    const c1 = colocadas.find((x) => x.cita.id === 'c1')!;
    const c2 = colocadas.find((x) => x.cita.id === 'c2')!;
    const c3 = colocadas.find((x) => x.cita.id === 'c3')!;

    expect(c1.totalColumnas).toBe(2);
    expect(c2.totalColumnas).toBe(2);
    expect(c1.columna).not.toBe(c2.columna);
    expect(c3.totalColumnas).toBe(1);
    expect(c3.columna).toBe(0);
  });

  it('respeta la zona horaria del negocio sin importar la zona del equipo', () => {
    const instante = '2026-05-12T16:00:00.000Z';
    expect(minutosEnZona(instante, 'America/Merida')).toBe(10 * 60);
    expect(minutosEnZona(instante, 'Europe/Madrid')).toBe(18 * 60);

    const cita = crearCita('c1', 1, instante, '2026-05-12T17:00:00.000Z');
    const enMerida = colocarEnRejilla([cita], fecha, 'America/Merida', 480, 1260);
    const enMadrid = colocarEnRejilla([cita], fecha, 'Europe/Madrid', 480, 1260);

    expect(enMerida[0]!.inicioMin).toBe(600);
    expect(enMadrid[0]!.inicioMin).toBe(1080);
  });

  it('calcula franjas fuera de horario con descansos intermedios y días libres', () => {
    const horarios: TramoHorario[] = [
      { diaSemana: 2, inicioMin: 600, finMin: 840 },
      { diaSemana: 2, inicioMin: 960, finMin: 1200 },
    ];

    const martes = tramosFueraDeHorario(horarios, 2, 480, 1260);
    expect(martes.map((t) => [t.inicioMin, t.finMin])).toEqual([
      [480, 600],
      [840, 960],
      [1200, 1260],
    ]);

    const domingo = tramosFueraDeHorario(horarios, 7, 480, 1260);
    expect(domingo).toHaveLength(1);
    expect(domingo[0]!.topPorc).toBe(0);
    expect(domingo[0]!.altoPorc).toBe(100);
  });

  it('amplía los límites para citas que cruzan medianoche y para bloqueos parciales fuera de horario', () => {
    // Cita 23:30–00:15 en Mérida (2026-05-13T05:30Z a 2026-05-13T06:15Z)
    const citaMedianoche = crearCita('c-med', 10, '2026-05-13T05:30:00.000Z', '2026-05-13T06:15:00.000Z');
    const limitesDia1 = calcularLimitesRejilla([citaMedianoche], [], zona, [], [fecha]);
    expect(limitesDia1.finMin).toBe(1440);

    const colocadasDia1 = colocarEnRejilla([citaMedianoche], fecha, zona, limitesDia1.inicioMin, limitesDia1.finMin);
    expect(colocadasDia1).toHaveLength(1);
    expect(colocadasDia1[0]!.inicioMin).toBe(23 * 60 + 30);
    expect(colocadasDia1[0]!.finMin).toBe(1440);

    // En el día siguiente se amplía el inicio hasta las 00:00 para mostrar el tramo 00:00–00:15
    const limitesDia2 = calcularLimitesRejilla([citaMedianoche], [], zona, [], ['2026-05-13']);
    expect(limitesDia2.inicioMin).toBe(0);

    // Bloqueo parcial nocturno (20:30–21:30 Mérida) sí amplía la rejilla hasta 22:00
    const bloqueoNocturno: Bloqueo = {
      id: 'b-noche',
      profesionalId: null,
      inicio: '2026-05-13T02:30:00.000Z',
      fin: '2026-05-13T03:30:00.000Z',
      motivo: 'Limpieza',
    };
    const limitesConBloqueo = calcularLimitesRejilla([], [], zona, [bloqueoNocturno], [fecha]);
    expect(limitesConBloqueo.finMin).toBe(22 * 60);
  });

  it('recorta bloqueos de día completo a los límites de la rejilla y los etiqueta como «Todo el día»', () => {
    const bloqueo: Bloqueo = {
      id: 'b1',
      profesionalId: null,
      inicio: '2026-05-12T06:00:00.000Z', // 00:00 Mérida
      fin: '2026-05-13T06:00:00.000Z', // 24:00 Mérida
      motivo: 'Mantenimiento',
    };
    const limites = calcularLimitesRejilla([], [], zona, [bloqueo], [fecha]);
    expect(limites.inicioMin).toBe(480);
    expect(limites.finMin).toBe(1200);

    const bloqueosCol = colocarBloqueosEnRejilla([bloqueo], fecha, zona, 480, 1200);
    expect(bloqueosCol).toHaveLength(1);
    expect(bloqueosCol[0]!.topPorc).toBe(0);
    expect(bloqueosCol[0]!.altoPorc).toBe(100);
    expect(etiquetaHorarioBloqueo(bloqueo, fecha, zona)).toBe('Todo el día');

    const citaTemprana = crearCita('c-temprana', 9, '2026-05-12T12:30:00.000Z', '2026-05-12T13:30:00.000Z');
    const limitesTempranos = calcularLimitesRejilla([citaTemprana], [], zona);
    expect(limitesTempranos.inicioMin).toBe(360);
    expect(limitesTempranos.finMin).toBe(1200);
  });

  it('calcula solo tramos libres reales proponiendo la hora exacta de inicio y deja libre el hueco de citas canceladas', () => {
    const horarios: TramoHorario[] = [
      { diaSemana: 2, inicioMin: 600, finMin: 840 }, // 10:00–14:00
    ];
    // Cita activa 10:00–10:45 y cita cancelada 12:00–13:00
    const citas = [
      crearCita('c-act', 1, '2026-05-12T16:00:00.000Z', '2026-05-12T16:45:00.000Z', 'CONFIRMADA'),
      crearCita('c-can', 2, '2026-05-12T18:00:00.000Z', '2026-05-12T19:00:00.000Z', 'CANCELADA'),
    ];
    // Bloqueo 13:00–14:00
    const bloqueos: Bloqueo[] = [
      {
        id: 'b-comida',
        profesionalId: 'prof-1',
        inicio: '2026-05-12T19:00:00.000Z',
        fin: '2026-05-12T20:00:00.000Z',
        motivo: 'Comida',
      },
    ];

    const libres = tramosLibresEnRejilla(horarios, 2, citas, bloqueos, fecha, zona, 480, 1200);
    // Primer tramo libre debe iniciar exactamente a las 10:45 (645), nunca a las 10:00 (ocupada) ni 08:00 (fuera de horario)
    expect(libres[0]!.inicioMin).toBe(645);
    expect(libres[0]!.finMin).toBe(660);
    // Las 12:00–13:00 (cita cancelada) siguen disponibles; 13:00–14:00 (bloqueo) no aparece
    expect(libres.some((t) => t.inicioMin === 720 && t.finMin === 780)).toBe(true);
    expect(libres.some((t) => t.inicioMin >= 780)).toBe(false);
  });

  it('propone el siguiente cuarto de hora si es hoy y la primera hora laboral si es otro día', () => {
    const prof: ProfesionalPanel = {
      id: 'p1',
      nombre: 'Paola',
      color: '#b03a6b',
      activo: true,
      orden: 0,
      servicioIds: [],
      horarios: [
        { diaSemana: 2, inicioMin: 600, finMin: 840 }, // martes 10:00
        { diaSemana: 6, inicioMin: 540, finMin: 900 }, // sábado 09:00
      ],
    };

    // Hoy 13:02 en Mérida (19:02 UTC) -> 13:15
    const ahora = new Date('2026-05-12T19:02:00.000Z');
    expect(horaInicialNuevaCita('2026-05-12', '2026-05-12', ahora, zona, [prof])).toBe('13:15');
    // Otro día (sábado 2026-05-16) -> 09:00
    expect(horaInicialNuevaCita('2026-05-16', '2026-05-12', ahora, zona, [prof])).toBe('09:00');
  });
});
