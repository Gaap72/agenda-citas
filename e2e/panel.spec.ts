// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { expect, test } from '@playwright/test';
import { ADMIN, EMPLEADA, entrar, reservar, telefonoNuevo } from './pasos.ts';

test('la nota interna se guarda y el cliente nunca la ve', async ({ page, browser }) => {
  const cliente = await browser.newPage();
  const nombre = `Nota ${Date.now()}`;
  await reservar(cliente, /Manicure/, nombre);

  await entrar(page, ADMIN);
  await page.goto('panel/clientes');
  await page.getByLabel(/Buscar/).fill(nombre);
  await page.getByRole('link', { name: nombre }).click();
  await expect(page.getByRole('heading', { name: nombre })).toBeVisible();
  const fecha = await cliente.getByText(/^\D+, \d+ de \D+$/).first().innerText();
  expect(fecha).toBeTruthy();

  // Se llega a la cita desde la API con la sesión del panel, para no depender del día en que cayó.
  const agenda = await page.request.get('/api/panel/clientes', { params: { buscar: nombre } });
  const { clientes } = await agenda.json();
  const detalle = await (await page.request.get(`/api/panel/clientes/${clientes[0].id}`)).json();
  const cambio = await page.request.patch(`/api/panel/citas/${detalle.citas[0].id}`, {
    data: { notasInternas: 'Texto secreto del personal' },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(cambio.ok()).toBe(true);
  await page.reload();
  await expect(page.getByText('Texto secreto del personal')).toBeVisible();

  const token = new URL(cliente.url()).pathname.split('/').pop();
  const publica = await cliente.request.get(`/api/publico/citas/${token}`);
  expect(await publica.text()).not.toContain('secreto');
  await cliente.close();
});

test('crear una cita desde el panel y marcar que no asistió pide lo correcto', async ({ page }) => {
  await entrar(page, ADMIN);
  await page.getByRole('button', { name: 'Nueva cita' }).click();
  const dialogo = page.getByRole('dialog');
  const nombre = `Panel ${Date.now()}`;
  await dialogo.getByLabel('Nombre del cliente').fill(nombre);
  await dialogo.getByLabel('Teléfono').fill(telefonoNuevo());
  // Un domingo lejano a las 07:00: fuera de horario, que el panel sí permite.
  const lejos = new Date(Date.now() + 90 * 86_400_000 + Math.floor(Math.random() * 200) * 86_400_000);
  const dia = lejos.toISOString().slice(0, 10);
  await dialogo.getByLabel('Fecha').fill(dia);
  await dialogo.getByLabel('Hora').fill('07:00');
  await dialogo.getByRole('button', { name: 'Crear cita' }).click();
  await expect(dialogo).toBeHidden();

  await page.goto(`panel/agenda?fecha=${dia}`);
  await page.getByRole('button', { name: new RegExp(nombre) }).click();
  await expect(page.getByRole('dialog').getByText('Confirmada', { exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'No asistió' }).click();
  // Todavía no empieza: el servidor lo rechaza y se explica.
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
});

test('una empleada solo ve lo suyo', async ({ page }) => {
  await entrar(page, EMPLEADA);
  const menu = page.getByRole('navigation').first();
  await expect(menu.getByRole('link', { name: 'Clientes' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Usuarios' })).toBeHidden();
  await expect(page.getByText('Iván Pech')).toBeHidden();
  const respuesta = await page.request.get('/api/admin/usuarios');
  expect(respuesta.status()).toBe(403);
});

test('sin sesión manda a entrar y después regresa a donde iba', async ({ page }) => {
  await page.goto('panel/clientes?buscar=sofia');
  await expect(page).toHaveURL(/\/entrar/);
  await page.getByLabel('Correo').fill(ADMIN.correo);
  await page.getByLabel('Contraseña').fill(ADMIN.clave);
  await page.getByRole('button', { name: 'Entrar al panel' }).click();
  await expect(page).toHaveURL(/panel\/clientes\?buscar=sofia/);
  // Sin acento también encuentra a «Sofía».
  await expect(page.getByRole('link', { name: 'Sofía Ejemplo' })).toBeVisible();
});

test('la actividad se cuenta en frases', async ({ page }) => {
  await entrar(page, ADMIN);
  await page.goto('panel/servicios');
  await page.getByRole('button', { name: /Editar/ }).last().click();
  await page.getByRole('dialog').getByRole('button', { name: /Guardar/ }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('panel/actividad');
  await expect(page.getByText(/Renata Solís.*servicio/).first()).toBeVisible();
  await expect(page.getByText(/[A-Z]+_[A-Z]+/)).toBeHidden();
});
