import { MAX_CITAS_ACTIVAS, USUARIOS_DEMO, sumarDias } from '@agenda/compartido';
import { describe, expect, it } from 'vitest';
import { ErrorApi } from '../api.ts';
import type { AlmacenDemo } from './estado.ts';
import { crearApiDemo } from './index.ts';

function crearAlmacenMemoria(): AlmacenDemo {
  const datos = new Map<string, string>();
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
}

async function esperarErrorApi(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof ErrorApi) return error;
    throw error;
  }
  throw new Error('Se esperaba ErrorApi y la promesa se resolvió');
}

describe('API demo — flujo público', () => {
  const ahoraBase = new Date('2027-01-06T15:00:00Z'); // Miércoles 09:00 en Mérida

  it('expone negocio público sin reglas internas y solo servicios/profesionales activos', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    const negocio = await api.publico.negocio();

    expect(negocio.nombre).toBe('Estética Flamboyán');
    expect('intervaloMin' in negocio).toBe(false);
    expect('antelacionMinimaMin' in negocio).toBe(false);

    const serviciosAntes = await api.publico.servicios();
    expect(serviciosAntes.length).toBeGreaterThan(0);

    await api.sesion.entrar({ correo: USUARIOS_DEMO[0].correo, clave: USUARIOS_DEMO[0].clave });
    const servicioPanel = (await api.panel.servicios())[0]!;
    await api.admin.editarServicio(servicioPanel.id, { ...servicioPanel, activo: false });
    const profesionalPanel = (await api.panel.profesionales())[0]!;
    await api.admin.editarProfesional(profesionalPanel.id, { ...profesionalPanel, activo: false });

    const serviciosDespues = await api.publico.servicios();
    expect(serviciosDespues.some((s) => s.id === servicioPanel.id)).toBe(false);
    for (const s of serviciosDespues) {
      expect(s.profesionales.some((p) => p.id === profesionalPanel.id)).toBe(false);
    }

    const errInactivo = await esperarErrorApi(
      api.publico.disponibilidad({ servicioId: servicioPanel.id, desde: '2027-01-08', dias: 1 }),
    );
    expect(errInactivo.codigo).toBe('NO_ENCONTRADO');
  });

  it('valida entradas con Zod y devuelve campos de error', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    const err = await esperarErrorApi(
      api.publico.reservar({
        servicioId: 'no-es-uuid',
        profesionalId: null,
        inicio: 'fecha-mala',
        cliente: { nombre: 'A', telefono: '123', correo: 'invalido' },
      }),
    );

    expect(err.codigo).toBe('DATOS_NO_VALIDOS');
    expect(Object.keys(err.campos)).toEqual(
      expect.arrayContaining(['servicioId', 'inicio', 'cliente.nombre', 'cliente.telefono', 'cliente.correo']),
    );
  });

  it('impide reservas encimadas, elige el profesional menos cargado y no altera al cliente existente', async () => {
    const almacen = crearAlmacenMemoria();
    const api = crearApiDemo({ almacen, ahora: () => ahoraBase, retardoMs: 0 });
    const servicios = await api.publico.servicios();
    // Corte de cabello lo ofrecen dos profesionales (Paola e Iván).
    const corte = servicios.find((s) => s.profesionales.length >= 2)!;
    const fecha = sumarDias('2027-01-06', 8); // Jueves 14 de enero de 2027

    const disp = await api.publico.disponibilidad({ servicioId: corte.id, desde: fecha, dias: 1 });
    const huecoCompartido = disp.dias[0]!.huecos.find((h) => h.profesionalIds.length >= 2)!;
    expect(huecoCompartido).toBeDefined();

    // Reservamos con el primer profesional en el hueco compartido.
    const primero = huecoCompartido.profesionalIds[0]!;
    const segundo = huecoCompartido.profesionalIds[1]!;
    const primera = await api.publico.reservar({
      servicioId: corte.id,
      profesionalId: primero,
      inicio: huecoCompartido.inicio,
      cliente: { nombre: 'Cliente Uno', telefono: '999 555 0190', correo: '' },
    });
    expect(primera.cita.profesional.id).toBe(primero);

    // Intentar reservar el mismo hueco con el mismo profesional debe fallar.
    const errEmpalme = await esperarErrorApi(
      api.publico.reservar({
        servicioId: corte.id,
        profesionalId: primero,
        inicio: huecoCompartido.inicio,
        cliente: { nombre: 'Cliente Dos', telefono: '999 555 0191', correo: '' },
      }),
    );
    expect(errEmpalme.codigo).toBe('HUECO_OCUPADO');

    // Creamos un cliente conocido en el panel para comprobar que la reserva en línea no lo modifica.
    await api.sesion.entrar({ correo: USUARIOS_DEMO[0].correo, clave: USUARIOS_DEMO[0].clave });
    const citaBase = await api.panel.crearCita({
      servicioId: corte.id,
      profesionalId: primero,
      inicio: '2026-12-20T16:00:00Z',
      cliente: { nombre: 'Sofía Registrada', telefono: '999 555 0198', correo: 'registrada@correo.example' },
    });
    await api.panel.editarCliente(citaBase.cliente.id, {
      nombre: 'Sofía Registrada',
      correo: 'registrada@correo.example',
      notas: 'Prefiere citas por la tarde.',
    });

    // Con profesionalId: null en el mismo hueco debe asignar al segundo profesional libre.
    const segunda = await api.publico.reservar({
      servicioId: corte.id,
      profesionalId: null,
      inicio: huecoCompartido.inicio,
      cliente: { nombre: 'Nombre Reserva Pública', telefono: '999 555 0198', correo: 'otro@correo.example' },
    });
    expect(segunda.cita.profesional.id).toBe(segundo);
    // La vista pública muestra nombreReserva, no el nombre guardado del cliente.
    expect(segunda.cita.nombre).toBe('Nombre Reserva Pública');

    // El cliente existente (+529995550198) permanece intacto.
    const detalle = await api.panel.cliente(citaBase.cliente.id);
    expect(detalle.nombre).toBe('Sofía Registrada');
    expect(detalle.correo).toBe('registrada@correo.example');
    expect(detalle.notas).toBe('Prefiere citas por la tarde.');
  });

  it('elige al profesional con menos citas ese día cuando profesionalId es null', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    await api.sesion.entrar({ correo: USUARIOS_DEMO[0].correo, clave: USUARIOS_DEMO[0].clave });
    const servicios = await api.publico.servicios();
    const corte = servicios.find((s) => s.profesionales.length >= 2)!;
    const profA = corte.profesionales[0]!;
    const profB = corte.profesionales[1]!;

    // Fecha lejana dentro de diasMaximos (sin citas de semilla: > 14 días).
    const fecha = sumarDias('2027-01-06', 20); // Martes 26 de enero de 2027
    const dispInicial = await api.publico.disponibilidad({ servicioId: corte.id, desde: fecha, dias: 1 });
    const huecosCompartidos = dispInicial.dias[0]!.huecos.filter(
      (h) => h.profesionalIds.includes(profA.id) && h.profesionalIds.includes(profB.id),
    );
    expect(huecosCompartidos.length).toBeGreaterThanOrEqual(2);

    // Cargamos a profA con una cita en el primer hueco.
    await api.publico.reservar({
      servicioId: corte.id,
      profesionalId: profA.id,
      inicio: huecosCompartidos[0]!.inicio,
      cliente: { nombre: 'Reserva Previa', telefono: '999 555 0192', correo: '' },
    });

    // En otro hueco compartido donde ambos están libres, debe elegir a profB (0 citas vs 1).
    const otroHueco = huecosCompartidos.find(
      (h) => Date.parse(h.inicio) >= Date.parse(huecosCompartidos[0]!.inicio) + corte.duracionMin * 60_000,
    )!;
    const automatica = await api.publico.reservar({
      servicioId: corte.id,
      profesionalId: null,
      inicio: otroHueco.inicio,
      cliente: { nombre: 'Sin Preferencia', telefono: '999 555 0193', correo: '' },
    });
    expect(automatica.cita.profesional.id).toBe(profB.id);
  });

  it('respeta MAX_CITAS_ACTIVAS por teléfono al reservar en línea', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    const servicio = (await api.publico.servicios())[0]!;
    const fecha = sumarDias('2027-01-06', 20);
    const disp = await api.publico.disponibilidad({ servicioId: servicio.id, desde: fecha, dias: 5 });

    const huecos = disp.dias.flatMap((d) => d.huecos);
    const elegidos: { inicio: string; profesionalId: string }[] = [];
    for (const h of huecos) {
      const inicioMs = Date.parse(h.inicio);
      const choca = elegidos.some(
        (e) =>
          e.profesionalId === h.profesionalIds[0] &&
          Math.abs(Date.parse(e.inicio) - inicioMs) < servicio.duracionMin * 60_000,
      );
      if (!choca) {
        elegidos.push({ inicio: h.inicio, profesionalId: h.profesionalIds[0]! });
      }
      if (elegidos.length === MAX_CITAS_ACTIVAS + 1) break;
    }
    expect(elegidos).toHaveLength(MAX_CITAS_ACTIVAS + 1);

    for (let i = 0; i < MAX_CITAS_ACTIVAS; i += 1) {
      await api.publico.reservar({
        servicioId: servicio.id,
        profesionalId: elegidos[i]!.profesionalId,
        inicio: elegidos[i]!.inicio,
        cliente: { nombre: 'Frecuente Demo', telefono: '999 555 0194', correo: '' },
      });
    }

    const errLimite = await esperarErrorApi(
      api.publico.reservar({
        servicioId: servicio.id,
        profesionalId: elegidos[MAX_CITAS_ACTIVAS]!.profesionalId,
        inicio: elegidos[MAX_CITAS_ACTIVAS]!.inicio,
        cliente: { nombre: 'Frecuente Demo', telefono: '999 555 0194', correo: '' },
      }),
    );
    expect(errLimite.codigo).toBe('LIMITE_RESERVAS');
  });

  it('cancela y reprograma en línea respetando plazo, propio hueco y conservación de folio/precio/token', async () => {
    let reloj = new Date('2027-01-06T15:00:00Z');
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => reloj, retardoMs: 0 });
    const servicio = (await api.publico.servicios())[0]!;
    // Usamos un día dentro de la vigencia de 3 días de la semilla para avanzar el reloj en la prueba.
    const fecha = sumarDias('2027-01-06', 1);
    const disp = await api.publico.disponibilidad({
      servicioId: servicio.id,
      profesionalId: servicio.profesionales[0]!.id,
      desde: fecha,
      dias: 2,
    });
    const diaConHuecos = disp.dias.find((d) => d.huecos.length >= 2)!;
    const hueco1 = diaConHuecos.huecos[0]!;
    const hueco2 = diaConHuecos.huecos[1]!;

    const creada = await api.publico.reservar({
      servicioId: servicio.id,
      profesionalId: servicio.profesionales[0]!.id,
      inicio: hueco1.inicio,
      cliente: { nombre: 'Cliente Cambio', telefono: '999 555 0195', correo: '' },
    });

    // El admin sube el precio del servicio; al reprogramar debe conservarse el precio original.
    await api.sesion.entrar({ correo: USUARIOS_DEMO[0].correo, clave: USUARIOS_DEMO[0].clave });
    const servicioPanel = (await api.panel.servicios()).find((s) => s.id === servicio.id)!;
    await api.admin.editarServicio(servicioPanel.id, { ...servicioPanel, precioCentavos: servicioPanel.precioCentavos + 10_000 });

    // Mover solo 15 min adelante pisa la propia cita: debe permitirse porque la propia cita no ocupa.
    const reprogramada = await api.publico.reprogramar(creada.token, {
      inicio: hueco2.inicio,
      profesionalId: servicio.profesionales[0]!.id,
    });
    expect(reprogramada.folio).toBe(creada.cita.folio);
    expect(reprogramada.precioCentavos).toBe(creada.cita.precioCentavos);
    expect(reprogramada.inicio).toBe(hueco2.inicio);
    expect((await api.publico.cita(creada.token)).inicio).toBe(hueco2.inicio);

    // Token desconocido -> NO_ENCONTRADO.
    expect((await esperarErrorApi(api.publico.cita('token-inexistente'))).codigo).toBe('NO_ENCONTRADO');
    expect((await esperarErrorApi(api.publico.cancelar('token-inexistente'))).codigo).toBe('NO_ENCONTRADO');

    // A menos de horasCancelacion (3 h) -> FUERA_DE_PLAZO y modificable = false.
    reloj = new Date(Date.parse(hueco2.inicio) - 2 * 3_600_000);
    expect((await api.publico.cita(creada.token)).modificable).toBe(false);
    expect((await esperarErrorApi(api.publico.cancelar(creada.token))).codigo).toBe('FUERA_DE_PLAZO');
    expect(
      (
        await esperarErrorApi(
          api.publico.reprogramar(creada.token, { inicio: hueco1.inicio, profesionalId: servicio.profesionales[0]!.id }),
        )
      ).codigo,
    ).toBe('FUERA_DE_PLAZO');

    // Con tiempo suficiente sí se puede cancelar, y una vez cancelada ya no se vuelve a cancelar.
    reloj = new Date(Date.parse(hueco2.inicio) - 4 * 3_600_000);
    const cancelada = await api.publico.cancelar(creada.token);
    expect(cancelada.estado).toBe('CANCELADA');
    expect(cancelada.modificable).toBe(false);
    expect((await esperarErrorApi(api.publico.cancelar(creada.token))).codigo).toBe('CAMBIO_NO_PERMITIDO');
  });
});
