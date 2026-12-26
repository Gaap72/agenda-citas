// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { ACCIONES } from '@agenda/compartido';
import { describe, expect, it } from 'vitest';
import { describirAuditoria } from './auditoria.ts';

describe('descripción legible de auditoría', () => {
  it('genera una frase natural en español para cada valor de ACCIONES sin exponer códigos internos', () => {
    for (const accion of ACCIONES) {
      const frase = describirAuditoria({
        id: `id-${accion}`,
        fecha: '2026-05-12T16:00:00.000Z',
        usuario: 'Renata Solís',
        accion,
        entidadId: 'ent-1',
        asunto: 'Elemento de prueba',
      });

      expect(frase).toContain('Renata Solís');
      expect(frase).toContain('Elemento de prueba');
      expect(frase).not.toContain(accion);
      expect(frase).not.toMatch(/[A-Z]+_[A-Z]+/);
      expect(frase.endsWith('.')).toBe(true);
    }
  });

  it('identifica al cliente desde su enlace cuando usuario es null', () => {
    const frase = describirAuditoria({
      id: 'aud-1',
      fecha: '2026-05-12T16:00:00.000Z',
      usuario: null,
      accion: 'CITA_CANCELADA',
      entidadId: 'cita-1',
      asunto: 'cita #12',
    });

    expect(frase).toBe('El cliente desde su enlace canceló la cita #12.');
  });
});
