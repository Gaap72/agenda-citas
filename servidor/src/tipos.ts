// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import type { UsuarioSesion } from '@agenda/compartido';

export interface ContextoSesion {
  usuario: UsuarioSesion | null;
  sesionId: string | null;
}

export type Reloj = () => Date;
