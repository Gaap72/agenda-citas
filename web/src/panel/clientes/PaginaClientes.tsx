import { formatearTelefono } from '@agenda/compartido';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { usarApi } from '../../api/contexto.tsx';
import { Boton } from '../../componentes/Boton.tsx';
import { CampoTexto } from '../../componentes/Campo.tsx';
import { Esqueleto, EstadoError, EstadoVacio } from '../../componentes/Estados.tsx';
import { IconoDerecha, IconoIzquierda } from '../../componentes/Iconos.tsx';
import { usarValorConEspera } from '../../lib/espera.ts';
import { formatearFechaYAnio } from '../../lib/fechas.ts';
import { usarTituloPagina } from '../../lib/titulo.ts';
import { usarPanel } from '../MarcoPanel.tsx';
import estilos from './Clientes.module.css';

export function PaginaClientes() {
  const api = usarApi();
  const { negocio } = usarPanel();
  usarTituloPagina(`Clientes · ${negocio.nombre}`);

  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const buscarDiferido = usarValorConEspera(buscar, 300);

  const consulta = useQuery({
    queryKey: ['panel', 'clientes', buscarDiferido, pagina],
    queryFn: () => api.panel.clientes({ buscar: buscarDiferido.trim(), pagina }),
  });

  const datos = consulta.data;
  const totalPaginas = datos ? Math.max(1, Math.ceil(datos.total / datos.porPagina)) : 1;

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <h1 className={estilos.titulo}>Clientes</h1>
        <div className={estilos.buscador}>
          <CampoTexto
            id="buscar-clientes"
            etiqueta="Buscar por nombre o teléfono"
            type="search"
            placeholder="Ej. Sofía o 999 555"
            value={buscar}
            onChange={(e) => {
              setBuscar(e.target.value);
              setPagina(1);
            }}
          />
        </div>
      </div>

      {consulta.error ? (
        <EstadoError
          mensaje={consulta.error instanceof Error ? consulta.error.message : 'No pudimos cargar los clientes.'}
          alReintentar={() => void consulta.refetch()}
        />
      ) : consulta.isLoading ? (
        <div className={estilos.pagina} aria-label="Cargando clientes">
          <Esqueleto alto={44} />
          <Esqueleto alto={44} />
          <Esqueleto alto={44} />
        </div>
      ) : !datos || datos.clientes.length === 0 ? (
        <EstadoVacio
          titulo={buscarDiferido ? 'Sin coincidencias' : 'Aún no hay clientes'}
          descripcion={
            buscarDiferido
              ? `No encontramos clientes que coincidan con «${buscarDiferido}». Prueba con otro nombre o número.`
              : 'Los clientes aparecerán aquí automáticamente cuando reserven en línea o los registres en una cita.'
          }
        />
      ) : (
        <>
          <div className={estilos.tablaContenedor}>
            <table className={estilos.tabla}>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Teléfono</th>
                  <th>Correo</th>
                  <th>Citas</th>
                  <th>Última cita</th>
                </tr>
              </thead>
              <tbody>
                {datos.clientes.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link to={`/panel/clientes/${c.id}`} className={estilos.enlaceNombre}>
                        {c.nombre}
                      </Link>
                    </td>
                    <td className="cifras">{formatearTelefono(c.telefono)}</td>
                    <td>{c.correo ?? '—'}</td>
                    <td className="cifras">{c.totalCitas}</td>
                    <td className="cifras">
                      {c.ultimaCita ? formatearFechaYAnio(c.ultimaCita, negocio.zonaHoraria) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav className={estilos.paginacion} aria-label="Paginación de clientes">
            <span className="cifras">
              Página {datos.pagina} de {totalPaginas} ({datos.total} en total)
            </span>
            <div className={estilos.controlesPagina}>
              <Boton
                variante="secundario"
                compacto
                disabled={datos.pagina <= 1}
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
              >
                <IconoIzquierda tam={16} />
                Anterior
              </Boton>
              <Boton
                variante="secundario"
                compacto
                disabled={datos.pagina >= totalPaginas}
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
              >
                Siguiente
                <IconoDerecha tam={16} />
              </Boton>
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
