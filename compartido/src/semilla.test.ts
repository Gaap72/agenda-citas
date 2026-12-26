// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { describe, expect, it } from 'vitest';
import { crearSemilla, esquemaNegocio, esquemaProfesional, esquemaServicio, normalizarTelefono, seSolapan } from './index.ts';

describe('datos de ejemplo', () => {
  const ahora = new Date('2027-01-06T18:00:00Z');
  const s = crearSemilla(ahora);

  it('son reproducibles y cumplen el contrato', () => {
    expect(crearSemilla(ahora)).toEqual(s);
    expect(esquemaNegocio.safeParse(s.negocio).error).toBeUndefined();
    for (const x of s.servicios) expect(esquemaServicio.safeParse(x).error).toBeUndefined();
    for (const x of s.profesionales) expect(esquemaProfesional.safeParse(x).error).toBeUndefined();
    for (const c of s.clientes) expect(normalizarTelefono(c.telefono)).toBe(c.telefono);
  });
  it('ninguna cita activa se pisa con otra ni con un bloqueo', () => {
    const activas = s.citas.filter((c) => c.estado !== 'CANCELADA');
    activas.forEach((a, i) => {
      for (const b of activas.slice(i + 1)) expect(a.profesionalId === b.profesionalId && seSolapan(a, b)).toBe(false);
      for (const b of s.bloqueos) expect((b.profesionalId ?? a.profesionalId) === a.profesionalId && seSolapan(a, b)).toBe(false);
    });
  });
  it('hay pasado, presente y futuro, con estados coherentes', () => {
    expect(s.citas.length).toBeGreaterThan(100);
    const terminadas = s.citas.filter((c) => c.estado === 'ATENDIDA' || c.estado === 'NO_ASISTIO');
    const pendientes = s.citas.filter((c) => c.estado === 'CONFIRMADA');
    expect(terminadas.every((c) => c.fin <= ahora)).toBe(true);
    expect(pendientes.every((c) => c.fin > ahora)).toBe(true);
    expect(s.citas.every((c) => c.creadaEn < ahora)).toBe(true);
    expect(new Set(s.citas.map((c) => c.estado)).size).toBe(4);
  });
  it('funciona cualquier día de la semana', () => {
    for (let d = 0; d < 7; d += 1) expect(crearSemilla(new Date(ahora.getTime() + d * 86_400_000)).citas.length).toBeGreaterThan(80);
  });
});
