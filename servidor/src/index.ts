import { crearApp } from './app.ts';
import { crearPrisma } from './bd.ts';
import { cargarConfig } from './config.ts';
import { asegurarDemoAlArrancar } from './lib/semilla-bd.ts';

async function iniciar(): Promise<void> {
  const config = cargarConfig();
  const prisma = crearPrisma(config.urlBd);

  if (config.modoDemo) {
    await asegurarDemoAlArrancar(prisma);
  }

  const app = crearApp({ prisma, config });
  const servidor = app.listen(config.puerto, () => {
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
