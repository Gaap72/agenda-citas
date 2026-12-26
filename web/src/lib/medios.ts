import { useEffect, useState } from 'react';

export function usarConsultaMedios(consulta: string): boolean {
  const [coincide, setCoincide] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(consulta).matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(consulta);
    const actualizar = () => setCoincide(mq.matches);
    actualizar();
    mq.addEventListener('change', actualizar);
    return () => mq.removeEventListener('change', actualizar);
  }, [consulta]);

  return coincide;
}
