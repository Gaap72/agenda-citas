import type { UsuarioSesion } from '@agenda/compartido';

export interface ContextoSesion {
  usuario: UsuarioSesion | null;
  sesionId: string | null;
}

export type Reloj = () => Date;
