// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import estilos from './Avisos.module.css';
import { IconoCerrar } from './Iconos.tsx';

type TipoAviso = 'exito' | 'error' | 'info';

interface Aviso {
  id: number;
  tipo: TipoAviso;
  texto: string;
}

interface ControlAvisos {
  notificar: (texto: string, tipo?: TipoAviso) => void;
}

const ContextoAvisos = createContext<ControlAvisos>({
  notificar: () => {},
});

let siguienteId = 1;

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);

  const quitar = useCallback((id: number) => {
    setAvisos((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notificar = useCallback(
    (texto: string, tipo: TipoAviso = 'exito') => {
      const id = siguienteId;
      siguienteId += 1;
      setAvisos((prev) => [...prev.slice(-2), { id, tipo, texto }]);
      window.setTimeout(() => quitar(id), 4500);
    },
    [quitar],
  );

  return (
    <ContextoAvisos.Provider value={{ notificar }}>
      {children}
      <div className={estilos.zona} aria-live="polite" aria-atomic="false">
        {avisos.map((aviso) => (
          <output
            key={aviso.id}
            className={`${estilos.aviso} ${aviso.tipo === 'exito' ? estilos.exito : aviso.tipo === 'error' ? estilos.error : ''}`}
          >
            <span>{aviso.texto}</span>
            <button
              type="button"
              className={estilos.cerrar}
              onClick={() => quitar(aviso.id)}
              aria-label="Cerrar aviso"
            >
              <IconoCerrar tam={16} />
            </button>
          </output>
        ))}
      </div>
    </ContextoAvisos.Provider>
  );
}

export function usarAvisos(): ControlAvisos {
  return useContext(ContextoAvisos);
}
