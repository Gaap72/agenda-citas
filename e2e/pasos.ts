// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const ADMIN = { correo: 'admin@flamboyan.example', clave: 'demo-admin-2026' };
export const EMPLEADA = { correo: 'paola@flamboyan.example', clave: 'demo-paola-2026' };

/** Cada prueba usa su propio teléfono: hay un límite de citas activas por número. */
export function telefonoNuevo(): string {
  return `999${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;
}

export const horas = (pagina: Page) => pagina.getByRole('button', { name: /^\d{2}:\d{2}$/ });

/** Llega al paso de elegir hora, con la semana cargada. */
export async function irAHorarios(pagina: Page, servicio: RegExp, profesional = 'Me da igual'): Promise<void> {
  await pagina.goto('./');
  await pagina.getByRole('button', { name: servicio }).click();
  await pagina.getByRole('button', { name: profesional }).click();
  await expect(horas(pagina).first()).toBeVisible();
}

export async function llenarDatos(pagina: Page, nombre: string, telefono: string): Promise<void> {
  await pagina.getByLabel('Nombre completo').fill(nombre);
  await pagina.getByLabel('Teléfono').fill(telefono);
}

/** Reserva la última hora de la semana siguiente (lejos del plazo de cancelación) y devuelve la hora. */
export async function reservar(pagina: Page, servicio: RegExp, nombre: string): Promise<string> {
  await irAHorarios(pagina, servicio);
  await pagina.getByRole('button', { name: 'Siguiente' }).click();
  await expect(horas(pagina).first()).toBeVisible();
  const boton = horas(pagina).nth(Math.floor(Math.random() * (await horas(pagina).count())));
  const hora = (await boton.innerText()).trim();
  await boton.click();
  await llenarDatos(pagina, nombre, telefonoNuevo());
  await pagina.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(pagina.getByText('¡Tu cita quedó confirmada!')).toBeVisible();
  return hora;
}

export async function entrar(pagina: Page, quien: { correo: string; clave: string }): Promise<void> {
  await pagina.goto('entrar');
  await pagina.getByLabel('Correo').fill(quien.correo);
  await pagina.getByLabel('Contraseña').fill(quien.clave);
  await pagina.getByRole('button', { name: 'Entrar al panel' }).click();
  await expect(pagina.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible();
}
