import { USUARIOS_DEMO } from '@agenda/compartido';
import { describe, expect, it } from 'vitest';
import { CLAVE_ALMACEN } from './estado.ts';
import type { AlmacenDemo } from './estado.ts';
import { crearApiDemo } from './index.ts';

function crearAlmacenMemoria(): AlmacenDemo & { mapa: Map<string, string> } {
  const mapa = new Map<string, string>();
  return {
    mapa,
    getItem: (clave) => mapa.get(clave) ?? null,
    setItem: (clave, valor) => {
      mapa.set(clave, valor);
    },
    removeItem: (clave) => {
      mapa.delete(clave);
    },
  };
}

describe('API demo — persistencia, recuperación, copias y varias pestañas', () => {
  const [adminDemo] = USUARIOS_DEMO;

  it('regenera el estado si localStorage está dañado o la semilla supera 3 días', async () => {
    const almacen = crearAlmacenMemoria();
    almacen.setItem(CLAVE_ALMACEN, '{json-roto');

    let reloj = new Date('2027-01-06T15:00:00Z');
    const api = crearApiDemo({ almacen, ahora: () => reloj, retardoMs: 0 });

    const negocio = await api.publico.negocio();
    expect(negocio.nombre).toBe('Estética Flamboyán');

    // Modificamos el nombre del negocio.
    await api.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });
    const completo = await api.panel.negocio();
    await api.admin.guardarNegocio({ ...completo, nombre: 'Flamboyán Editada' });
    expect((await api.publico.negocio()).nombre).toBe('Flamboyán Editada');

    // A los 2 días conserva el cambio.
    reloj = new Date('2027-01-08T15:00:00Z');
    expect((await api.publico.negocio()).nombre).toBe('Flamboyán Editada');

    // Pasados más de 3 días se regenera desde cero con crearSemilla(ahora()).
    reloj = new Date('2027-01-09T15:00:01Z');
    expect((await api.publico.negocio()).nombre).toBe('Estética Flamboyán');
    expect(await api.sesion.actual()).toBeNull();

    // También regenera si la estructura JSON es inválida aunque sea JSON sintácticamente válido.
    almacen.setItem(CLAVE_ALMACEN, JSON.stringify({ version: 999, basura: true }));
    expect((await api.publico.negocio()).nombre).toBe('Estética Flamboyán');
  });

  it('funciona en memoria si el almacenamiento está bloqueado o lleno al guardar', async () => {
    const almacenBloqueado: AlmacenDemo = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    const apiBloqueada = crearApiDemo({
      almacen: almacenBloqueado,
      ahora: () => new Date('2027-01-06T15:00:00Z'),
      retardoMs: 0,
    });
    await apiBloqueada.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });
    const neg = await apiBloqueada.panel.negocio();
    await apiBloqueada.admin.guardarNegocio({ ...neg, nombre: 'En Memoria' });
    expect((await apiBloqueada.publico.negocio()).nombre).toBe('En Memoria');

    // Caso 2: getItem devuelve el valor viejo pero setItem falla por cuota llena.
    const almacenLleno = crearAlmacenMemoria();
    const apiInicial = crearApiDemo({
      almacen: almacenLleno,
      ahora: () => new Date('2027-01-06T15:00:00Z'),
      retardoMs: 0,
    });
    await apiInicial.publico.negocio(); // Guarda semilla inicial en almacenLleno.

    const almacenSoloLectura: AlmacenDemo = {
      getItem: (k) => almacenLleno.getItem(k),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: (k) => almacenLleno.removeItem(k),
    };
    const apiCuota = crearApiDemo({
      almacen: almacenSoloLectura,
      ahora: () => new Date('2027-01-06T15:00:00Z'),
      retardoMs: 0,
    });
    await apiCuota.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });
    await apiCuota.admin.guardarNegocio({ ...neg, nombre: 'Sin Cuota Pero Vivo' });
    // No debe revertirse al snapshot viejo de getItem.
    expect((await apiCuota.publico.negocio()).nombre).toBe('Sin Cuota Pero Vivo');
  });

  it('relee el estado antes de cada operación para sincronizar varias pestañas y reinicia limpio', async () => {
    const almacen = crearAlmacenMemoria();
    const reloj = () => new Date('2027-01-06T15:00:00Z');
    const pestanaA = crearApiDemo({ almacen, ahora: reloj, retardoMs: 0 });
    const pestanaB = crearApiDemo({ almacen, ahora: reloj, retardoMs: 0 });

    await pestanaA.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });
    const negocio = await pestanaA.panel.negocio();
    await pestanaA.admin.guardarNegocio({ ...negocio, nombre: 'Actualizado en A' });

    // Pestaña B ve de inmediato el cambio hecho por A.
    expect((await pestanaB.publico.negocio()).nombre).toBe('Actualizado en A');
    expect((await pestanaB.sesion.actual())?.correo).toBe(adminDemo.correo);

    await pestanaB.reiniciar();
    expect((await pestanaA.publico.negocio()).nombre).toBe('Estética Flamboyán');
    expect(await pestanaA.sesion.actual()).toBeNull();
  });

  it('devuelve copias independientes para que mutar resultados no altere el estado', async () => {
    const api = crearApiDemo({
      almacen: crearAlmacenMemoria(),
      ahora: () => new Date('2027-01-06T15:00:00Z'),
      retardoMs: 0,
    });
    await api.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });

    const negocio = await api.panel.negocio();
    negocio.nombre = 'MUTADO';
    expect((await api.panel.negocio()).nombre).toBe('Estética Flamboyán');

    const servicios = await api.publico.servicios();
    servicios[0]!.nombre = 'MUTADO';
    servicios[0]!.profesionales.length = 0;
    const serviciosNuevos = await api.publico.servicios();
    expect(serviciosNuevos[0]!.nombre).not.toBe('MUTADO');
    expect(serviciosNuevos[0]!.profesionales.length).toBeGreaterThan(0);

    const profesionales = await api.panel.profesionales();
    profesionales[0]!.horarios[0]!.inicioMin = 9999;
    profesionales[0]!.servicioIds.push('falso');
    const prosNuevos = await api.panel.profesionales();
    expect(prosNuevos[0]!.horarios[0]!.inicioMin).not.toBe(9999);
    expect(prosNuevos[0]!.servicioIds).not.toContain('falso');
  });

  it('mantiene atomicidad si una mutación falla con ErrorApi', async () => {
    const almacen = crearAlmacenMemoria();
    const api = crearApiDemo({ almacen, ahora: () => new Date('2027-01-06T15:00:00Z'), retardoMs: 0 });
    await api.publico.negocio();
    const antes = almacen.getItem(CLAVE_ALMACEN);

    await expect(
      api.publico.reservar({
        servicioId: '00000000-0000-4000-8000-000000000001',
        profesionalId: null,
        inicio: '2027-01-06T15:00:00Z',
        cliente: { nombre: 'Fallo', telefono: '1', correo: '' },
      }),
    ).rejects.toMatchObject({ codigo: 'DATOS_NO_VALIDOS' });

    expect(almacen.getItem(CLAVE_ALMACEN)).toBe(antes);
  });
});
