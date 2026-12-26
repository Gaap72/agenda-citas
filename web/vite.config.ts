import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const rutaCompartido = fileURLToPath(new URL('../compartido/src/index.ts', import.meta.url));

export default defineConfig(({ mode }) => {
  const esDemo = mode === 'demo';
  return {
    plugins: [react()],
    base: esDemo ? '/agenda-citas/' : '/',
    resolve: {
      alias: {
        '@agenda/compartido': rutaCompartido,
      },
    },
    server: {
      proxy: {
        '/api': 'http://127.0.0.1:3000',
      },
    },
    build: esDemo
      ? {
          outDir: 'dist-demo',
          emptyOutDir: true,
        }
      : undefined,
  };
});
