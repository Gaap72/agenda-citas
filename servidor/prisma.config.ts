import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/semilla.ts' },
  // Sin valor, `prisma generate` sigue funcionando: solo migrar necesita la base.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
