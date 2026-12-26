// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Dialogo } from '../componentes/Dialogo.tsx';

function PruebaDialogo() {
  const [abierto, setAbierto] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setAbierto(true)}>
        Abrir ventana
      </button>
      <Dialogo abierto={abierto} titulo="Ventana de prueba" alCerrar={() => setAbierto(false)}>
        <p>Contenido interno</p>
        <input aria-label="Campo interno" />
      </Dialogo>
    </div>
  );
}

describe('componente Dialogo', () => {
  it('devuelve el foco al elemento disparador al cerrarse', async () => {
    const usuario = userEvent.setup();
    render(<PruebaDialogo />);

    const botonAbrir = screen.getByRole('button', { name: 'Abrir ventana' });
    await usuario.click(botonAbrir);

    const dialogo = screen.getByRole('dialog');
    expect(dialogo).toBeInTheDocument();

    const campo = screen.getByLabelText('Campo interno');
    campo.focus();
    expect(campo).toHaveFocus();

    await usuario.click(screen.getByRole('button', { name: 'Cerrar ventana' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(botonAbrir).toHaveFocus();
  });

  it('no se cierra si el ratón se presionó dentro y se soltó sobre el fondo', async () => {
    const usuario = userEvent.setup();
    render(<PruebaDialogo />);

    await usuario.click(screen.getByRole('button', { name: 'Abrir ventana' }));
    const dialogo = screen.getByRole('dialog');
    const contenido = screen.getByText('Contenido interno');

    // Simula seleccionar texto desde dentro y soltar fuera (click en el elemento dialog)
    fireEvent.mouseDown(contenido);
    fireEvent.click(dialogo);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Clic normal empezando y terminando en el fondo sí cierra el diálogo
    fireEvent.mouseDown(dialogo);
    fireEvent.click(dialogo);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
