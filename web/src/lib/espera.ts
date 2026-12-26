// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { useEffect, useState } from 'react';

/** Retrasa la actualización de un valor mientras el usuario escribe. */
export function usarValorConEspera<T>(valor: T, demoraMs = 300): T {
  const [diferido, setDiferido] = useState(valor);

  useEffect(() => {
    const id = window.setTimeout(() => setDiferido(valor), demoraMs);
    return () => window.clearTimeout(id);
  }, [valor, demoraMs]);

  return diferido;
}
