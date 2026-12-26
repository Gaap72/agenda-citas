// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { defineConfig, devices } from '@playwright/test';

/** `PW_CANAL=chrome` usa el Chrome instalado, para no descargar el navegador de Playwright. */
const channel = process.env.PW_CANAL;
const APP = 'http://localhost:3200';
const DEMO = 'http://localhost:4173/agenda-citas/';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 4,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { channel, trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'es-MX', timezoneId: 'Asia/Tokyo' },
  projects: [
    { name: 'escritorio', testIgnore: /demo/, use: { ...devices['Desktop Chrome'], channel, baseURL: APP } },
    { name: 'movil', testMatch: /reservar/, use: { ...devices['Pixel 7'], channel, baseURL: APP } },
    { name: 'demo', testMatch: /demo/, use: { ...devices['Desktop Chrome'], channel, baseURL: DEMO } },
  ],
  webServer: [
    { command: 'node scripts/servidor-e2e.mjs', url: `${APP}/api/salud`, timeout: 90_000, reuseExistingServer: false },
    { command: 'npx vite preview web --mode demo --outDir dist-demo --port 4173 --strictPort', url: DEMO, timeout: 30_000, reuseExistingServer: false },
  ],
});
