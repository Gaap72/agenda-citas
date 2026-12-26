import type { Bloqueo, CitaPanel, TramoHorario } from '@agenda/compartido';
import { describe, expect, it } from 'vitest';
import { minutosEnZona } from './fechas.ts';
import {
  calcularLimitesRejilla,
  colocarBloqueosEnRejilla,
  colocarEnRejilla,
  tramosFueraDeHorario,
} from './rejilla.ts';

function crearCita(id: string, folio: number, inicio: string, fin: string): CitaPanel {
  return {
    id,
    folio,
    estado: 'CONFIRMADA',
    origen: 'WEB',
    nombreReserva: 'Sofía Ejemplo',
    inicio,
    fin,
    precioCentavos: 28_000,
    notas: '',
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

    // Rejilla de 08:00 (480) a 18:00 (1080) = 600 min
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
      crearCita('c1', 1, '2026-05-12T16:00:00.000Z', '2026-05-12T17:00:00.000Z'), // 10:00–11:00
      crearCita('c2', 2, '2026-05-12T16:30:00.000Z', '2026-05-12T17:30:00.000Z'), // 10:30–11:30
      crearCita('c3', 3, '2026-05-12T19:00:00.000Z', '2026-05-12T20:00:00.000Z'), // 13:00–14:00 (aislada)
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
    // 16:00 UTC son las 10:00 en Mérida (UTC-6) y las 18:00 en Madrid (UTC+2 en mayo)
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
      { diaSemana: 2, inicioMin: 600, finMin: 840 }, // 10:00–14:00
      { diaSemana: 2, inicioMin: 960, finMin: 1200 }, // 16:00–20:00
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

  it('recorta bloqueos de día completo a los límites de la rejilla y amplía límites si hay citas tempranas', () => {
    const bloqueo: Bloqueo = {
      id: 'b1',
      profesionalId: null,
      inicio: '2026-05-12T06:00:00.000Z', // 00:00 Mérida
      fin: '2026-05-13T06:00:00.000Z', // 24:00 Mérida
      motivo: 'Mantenimiento',
    };
    const bloqueosCol = colocarBloqueosEnRejilla([bloqueo], fecha, zona, 480, 1200);
    expect(bloqueosCol).toHaveLength(1);
    expect(bloqueosCol[0]!.topPorc).toBe(0);
    expect(bloqueosCol[0]!.altoPorc).toBe(100);

    const citaTemprana = crearCita('c-temprana', 9, '2026-05-12T12:30:00.000Z', '2026-05-12T13:30:00.000Z'); // 06:30–07:30
    const limites = calcularLimitesRejilla([citaTemprana], [], zona);
    expect(limites.inicioMin).toBe(360); // 06:00
    expect(limites.finMin).toBe(1200); // 20:00
  });
});
