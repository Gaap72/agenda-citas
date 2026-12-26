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
          // Comparten una base real: van de uno en uno y cada prueba empieza limpia.
          fileParallelism: false,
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
