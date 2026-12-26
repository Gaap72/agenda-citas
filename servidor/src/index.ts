// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { crearApp } from './app.ts';
import { crearPrisma } from './bd.ts';
import { cargarConfig } from './config.ts';
import { asegurarDemoAlArrancar, programarRenovacionDemo } from './lib/semilla-bd.ts';

async function iniciar(): Promise<void> {
  const config = cargarConfig();
  const prisma = crearPrisma(config.urlBd);

  let detenerDemo: (() => void) | null = null;
  if (config.modoDemo) {
    await asegurarDemoAlArrancar(prisma);
    detenerDemo = programarRenovacionDemo(prisma);
  }

  const app = crearApp({ prisma, config });
  const servidor = app.listen(config.puerto, (error) => {
    if (error) {
      detenerDemo?.();
      console.error(
        JSON.stringify({
          nivel: 'error',
          fecha: new Date().toISOString(),
          mensaje: 'No se pudo iniciar el servidor',
          codigo: 'code' in error && typeof error.code === 'string' ? error.code : undefined,
        }),
      );
      void prisma.$disconnect().finally(() => {
        process.exit(1);
      });
      return;
    }

    console.log(
      JSON.stringify({
        nivel: 'info',
        fecha: new Date().toISOString(),
        mensaje: 'Servidor listo',
        puerto: config.puerto,
        entorno: config.entorno,
      }),
    );
  });

  let cerrando = false;
  const apagar = (senal: string) => {
    if (cerrando) return;
    cerrando = true;
    detenerDemo?.();
    console.log(JSON.stringify({ nivel: 'info', fecha: new Date().toISOString(), mensaje: 'Apagando servidor', senal }));

    const limite = setTimeout(() => {
      console.error(JSON.stringify({ nivel: 'error', fecha: new Date().toISOString(), mensaje: 'Cierre forzado por tiempo agotado' }));
      process.exit(1);
    }, 10_000);
    limite.unref();

    servidor.close(() => {
      void prisma.$disconnect().finally(() => {
        clearTimeout(limite);
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', () => apagar('SIGTERM'));
  process.on('SIGINT', () => apagar('SIGINT'));
}

await iniciar();
