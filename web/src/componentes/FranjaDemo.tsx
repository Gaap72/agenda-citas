import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { usarEntornoApi } from '../api/contexto.tsx';
import { usarAvisos } from './Avisos.tsx';
import estilos from './FranjaDemo.module.css';
import { IconoReiniciar } from './Iconos.tsx';

export function FranjaDemo() {
  const { api, esDemo, reiniciarDemo } = usarEntornoApi();
  const consultas = useQueryClient();
  const { notificar } = usarAvisos();
  const [reiniciando, setReiniciando] = useState(false);

  const consultaNegocio = useQuery({
    queryKey: ['publico', 'negocio'],
    enabled: !esDemo,
    queryFn: () => api.publico.negocio(),
  });

  const esDemoServidor = !esDemo && Boolean(consultaNegocio.data?.modoDemo);

  if (!esDemo && !esDemoServidor) return null;

  async function manejarReinicio() {
    if (!reiniciarDemo) return;
    setReiniciando(true);
    try {
      await reiniciarDemo();
      await consultas.invalidateQueries();
      notificar('Los datos de demostración se reiniciaron.');
    } catch {
      notificar('No se pudieron reiniciar los datos.', 'error');
    } finally {
      setReiniciando(false);
    }
  }

  return (
    <aside className={estilos.franja} aria-label="Aviso de modo demostración">
      <span>
        {esDemo
          ? 'Demostración: los datos se guardan solo en este navegador'
          : 'Demostración con datos ficticios que se renuevan solos'}
      </span>
      {esDemo && reiniciarDemo ? (
        <button type="button" className={estilos.boton} onClick={manejarReinicio} disabled={reiniciando}>
          <IconoReiniciar tam={14} />
          {reiniciando ? 'Reiniciando…' : 'Reiniciar datos'}
        </button>
      ) : null}
    </aside>
  );
}
