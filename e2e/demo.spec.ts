// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { expect, test } from '@playwright/test';
import { reservar } from './pasos.ts';

test('la demo funciona entera en el navegador, sin servidor', async ({ page }) => {
  const fallos: string[] = [];
  page.on('requestfailed', (r) => fallos.push(r.url()));
  page.on('response', (r) => r.status() >= 400 && fallos.push(`${r.status()} ${r.url()}`));

  const hora = await reservar(page, /Manicure/, 'Visitante Curioso');
  await page.reload();
  await expect(page.getByText(new RegExp(`${hora} – `))).toBeVisible();

  await page.getByRole('link', { name: 'Ver el panel del negocio' }).click();
  await page.getByRole('button', { name: 'Entrar como Renata' }).click();
  await expect(page.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible();
  await page.goto('#/panel/clientes');
  await expect(page.getByRole('link', { name: 'Visitante Curioso' })).toBeVisible();
  await page.goto('#/panel/resumen');
  await expect(page.getByText('Ingresos cobrados')).toBeVisible();

  // Los datos se quedan en este navegador; las peticiones, solo a los archivos de la propia página.
  expect(fallos).toEqual([]);
});

test('«Ir al contenido» no rompe la navegación de la demo', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('button', { name: /Manicure/ })).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  await expect(page.getByRole('button', { name: /Manicure/ })).toBeVisible();
});
