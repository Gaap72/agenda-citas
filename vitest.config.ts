// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'compartido', include: ['compartido/src/**/*.test.ts'] } },
      {
        test: {
          name: 'servidor',
          include: ['servidor/**/*.test.ts'],
          globalSetup: ['servidor/pruebas/preparar-bd.ts'],
          setupFiles: ['servidor/pruebas/bd-por-archivo.ts'],
          // Con más procesos, las pruebas de concurrencia agotarían las conexiones de PostgreSQL.
          maxWorkers: 4,
          // Van después de las rápidas: así un fallo de reglas se ve enseguida.
          sequence: { groupOrder: 1 },
          hookTimeout: 60_000,
          testTimeout: 20_000,
        },
      },
      {
        plugins: [react()],
        test: { name: 'web', include: ['web/src/**/*.test.{ts,tsx}'], environment: 'jsdom', setupFiles: ['web/src/pruebas/preparar.ts'], css: false },
      },
    ],
  },
});
