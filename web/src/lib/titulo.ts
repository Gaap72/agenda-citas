// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { useEffect } from 'react';

export function usarTituloPagina(titulo: string): void {
  useEffect(() => {
    document.title = titulo;
  }, [titulo]);
}
