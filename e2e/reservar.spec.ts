// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { expect, test } from '@playwright/test';
import { horas, irAHorarios, llenarDatos, reservar, telefonoNuevo } from './pasos.ts';

test('reservar, recargar, cancelar y volver a recargar', async ({ page }) => {
  const hora = await reservar(page, /Manicure/, 'Sofía Prueba');
  // El navegador está en Tokio: la hora debe ser la del negocio, la misma que se eligió.
  await expect(page.getByText(new RegExp(`${hora} – `))).toBeVisible();
  await expect(page.getByText('Sofía Prueba')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Confirmada', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Cancelar cita' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /cancelar/i }).last().click();
  await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();
  await expect(page.getByText('¡Tu cita quedó confirmada!')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Cambiar de hora' })).toBeHidden();
});

test('si alguien se adelanta, explica qué pasó y conserva lo escrito', async ({ page, browser }) => {
  await irAHorarios(page, /Corte y barba/, 'Iván Pech');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(horas(page).first()).toBeVisible();
  const hora = (await horas(page).last().innerText()).trim();
  await horas(page).last().click();
  await llenarDatos(page, 'Persona Lenta', telefonoNuevo());

  const otro = await browser.newPage();
  await irAHorarios(otro, /Corte y barba/, 'Iván Pech');
  await otro.getByRole('button', { name: 'Siguiente' }).click();
  await otro.getByRole('button', { name: hora, exact: true }).last().click();
  await llenarDatos(otro, 'Persona Rápida', telefonoNuevo());
  await otro.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(otro.getByText('¡Tu cita quedó confirmada!')).toBeVisible();
  await otro.close();

  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(page.getByText(/se acaba de ocupar/)).toBeVisible();
  await expect(page.getByRole('button', { name: hora, exact: true })).toBeHidden();
  await horas(page).first().click();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('Persona Lenta');
});

test('cambiar de hora conserva el folio', async ({ page }) => {
  await reservar(page, /Pedicure/, 'Diego Prueba');
  const folio = await page.getByText(/Folio #\d+/).innerText();
  await page.getByRole('button', { name: 'Cambiar de hora' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(horas(page).first()).toBeVisible();
  await horas(page).first().click();
  await page.getByRole('button', { name: /confirmar/i }).last().click();
  await expect(page.getByText(/cambi|nuevo horario|reprogram/i).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(folio)).toBeVisible();
  await expect(page.getByText('Confirmada', { exact: true })).toBeVisible();
});

test('los errores salen en su campo y «Atrás» retrocede un paso sin perder nada', async ({ page }) => {
  await irAHorarios(page, /Corte de cabello/);
  await horas(page).last().click();
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(page.getByLabel('Nombre completo')).toBeFocused();
  await expect(page.getByText('Escribe un teléfono de 10 dígitos')).toBeVisible();

  await page.getByLabel('Nombre completo').fill('Valeria Prueba');
  await page.goBack();
  await expect(horas(page).first()).toBeVisible();
  await page.goForward();
  await expect(page.getByLabel('Nombre completo')).toHaveValue('Valeria Prueba');
});

test('la página no se desborda a lo ancho', async ({ page }) => {
  await irAHorarios(page, /Tinte completo/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
