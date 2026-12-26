import { useEffect } from 'react';

export function usarTituloPagina(titulo: string): void {
  useEffect(() => {
    document.title = titulo;
  }, [titulo]);
}
