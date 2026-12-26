// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315

import { ACCIONES, MAX_CITAS_ACTIVAS, USUARIOS_DEMO } from '@agenda/compartido';
import type { Accion } from '@agenda/compartido';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorApi } from '../web/src/api/api.ts';
import type { Api } from '../web/src/api/api.ts';

/** Miércoles 2027-01-06 a las 09:00 en America/Merida (UTC-6). */
export const AHORA_BASE = new Date('2027-01-06T15:00:00.000Z');

const SRV_CORTE = '00000001-0000-4000-8000-000000000001';
const SRV_TINTE = '00000001-0000-4000-8000-000000000002';
const SRV_PEINADO = '00000001-0000-4000-8000-000000000003';
const SRV_MANICURE = '00000001-0000-4000-8000-000000000004';
const SRV_PEDICURE = '00000001-0000-4000-8000-000000000005';
const SRV_BARBA = '00000001-0000-4000-8000-000000000006';

const PROF_PAOLA = '00000002-0000-4000-8000-000000000001';
const PROF_IVAN = '00000002-0000-4000-8000-000000000002';
const PROF_LUCIA = '00000002-0000-4000-8000-000000000003';

const CLI_SOFIA = '00000003-0000-4000-8000-000000000001';
const BLOQUEO_GLOBAL_SEMILLA = '00000005-0000-4000-8000-000000000001';
const BLOQUEO_IVAN_SEMILLA = '00000005-0000-4000-8000-000000000002';
const UUID_INEXISTENTE = '99999999-9999-4000-8000-999999999999';

const PRIMER_FOLIO_NUEVO = 315;
const [ADMIN_DEMO, PAOLA_DEMO] = USUARIOS_DEMO;

const codificador = new TextEncoder();

export interface RelojEntorno {
  actual(): Date;
  fijar(fecha: Date): void;
  avanzarMs(ms: number): void;
}

export interface Entorno {
  /** API sin sesión (primer navegador). */
  api: Api;
  /** Otra API independiente (otro navegador con sus propias cookies/sesión) sobre los mismos datos. */
  otroNavegador(): Api;
  /** Reloj compartido por la implementación, inicializado en AHORA_BASE. */
  reloj: RelojEntorno;
  /** Valor esperado de `modoDemo` en `publico.negocio()`. */
  modoDemo: boolean;
  /** Limpieza al final de cada prueba. */
  limpiar(): Promise<void>;
}

async function esperarError(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof ErrorApi) return error;
    throw error;
  }
  throw new Error('Se esperaba ErrorApi y la promesa se resolvió');
}

export function describirReglas(nombre: string, preparar: () => Promise<Entorno>): void {
  describe(`Reglas comunes de la API — ${nombre}`, () => {
    let entorno: Entorno;

    beforeEach(async () => {
      entorno = await preparar();
    });

    afterEach(async () => {
      await entorno.limpiar();
    });

    it('catálogo público: expone negocio exacto y solo servicios activos con profesionales activos', async () => {
      const { api } = entorno;

      const negocio = await api.publico.negocio();
      expect(negocio).toEqual({
        nombre: 'Estética Flamboyán',
        direccion: 'Calle 00 #000, Col. Ejemplo, Mérida, Yucatán',
        telefono: '+529995550100',
        zonaHoraria: 'America/Merida',
        diasMaximos: 30,
        horasCancelacion: 3,
        modoDemo: entorno.modoDemo,
      });
      expect('intervaloMin' in negocio).toBe(false);
      expect('antelacionMinimaMin' in negocio).toBe(false);

      const servicios = await api.publico.servicios();
      expect(servicios).toEqual([
        {
          id: SRV_CORTE,
          nombre: 'Corte de cabello',
          descripcion: 'Lavado, corte y peinado sencillo.',
          duracionMin: 45,
          precioCentavos: 28_000,
          profesionales: [
            { id: PROF_PAOLA, nombre: 'Paola Canché', color: '#b03a6b' },
            { id: PROF_IVAN, nombre: 'Iván Pech', color: '#1f6f8b' },
          ],
        },
        {
          id: SRV_TINTE,
          nombre: 'Tinte completo',
          descripcion: 'Color en todo el cabello, con lavado y secado.',
          duracionMin: 120,
          precioCentavos: 95_000,
          profesionales: [{ id: PROF_PAOLA, nombre: 'Paola Canché', color: '#b03a6b' }],
        },
        {
          id: SRV_PEINADO,
          nombre: 'Peinado para evento',
          descripcion: 'Recogido u ondas, con fijación.',
          duracionMin: 60,
          precioCentavos: 45_000,
          profesionales: [{ id: PROF_PAOLA, nombre: 'Paola Canché', color: '#b03a6b' }],
        },
        {
          id: SRV_MANICURE,
          nombre: 'Manicure',
          descripcion: 'Limado, cutícula y esmalte.',
          duracionMin: 40,
          precioCentavos: 22_000,
          profesionales: [{ id: PROF_LUCIA, nombre: 'Lucía Uc', color: '#5b7f2a' }],
        },
        {
          id: SRV_PEDICURE,
          nombre: 'Pedicure spa',
          descripcion: 'Exfoliación, masaje y esmalte.',
          duracionMin: 60,
          precioCentavos: 35_000,
          profesionales: [{ id: PROF_LUCIA, nombre: 'Lucía Uc', color: '#5b7f2a' }],
        },
        {
          id: SRV_BARBA,
          nombre: 'Corte y barba',
          descripcion: 'Corte, perfilado de barba y toalla caliente.',
          duracionMin: 50,
          precioCentavos: 30_000,
          profesionales: [{ id: PROF_IVAN, nombre: 'Iván Pech', color: '#1f6f8b' }],
        },
      ]);

      // Desactivar un servicio y desactivar a Lucía (única profesional de Manicure y Pedicure):
      // ni el servicio inactivo ni los servicios sin profesionales activos deben ofrecerse.
      const admin = entorno.otroNavegador();
      await admin.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });
      const srvBarba = (await admin.panel.servicios()).find((s) => s.id === SRV_BARBA)!;
      await admin.admin.editarServicio(SRV_BARBA, { ...srvBarba, activo: false });
      const lucia = (await admin.panel.profesionales()).find((p) => p.id === PROF_LUCIA)!;
      await admin.admin.editarProfesional(PROF_LUCIA, { ...lucia, activo: false });

      const serviciosTrasDesactivar = await api.publico.servicios();
      expect(serviciosTrasDesactivar.map((s) => s.id)).toEqual([SRV_CORTE, SRV_TINTE, SRV_PEINADO]);
    });

    it('disponibilidad: con y sin profesional, días cerrados, bloqueos y límites de ventana', async () => {
      const { api } = entorno;

      // Jueves 2027-01-21 (sin citas sembradas, dentro de diasMaximos=30):
      // Paola trabaja 10:00-14:00 (16:00Z-20:00Z) y 16:00-20:00 (22:00Z-02:00Z);
      // Iván trabaja 10:00-18:00 (16:00Z-00:00Z).
      const dispTodos = await api.publico.disponibilidad({
        servicioId: SRV_CORTE,
        desde: '2027-01-21',
        dias: 1,
      });
      expect(dispTodos.dias).toHaveLength(1);
      expect(dispTodos.dias[0]!.fecha).toBe('2027-01-21');
      expect(dispTodos.dias[0]!.huecos).toHaveLength(38);
      expect(dispTodos.dias[0]!.huecos[0]).toEqual({
        inicio: '2027-01-21T16:00:00.000Z',
        profesionalIds: [PROF_PAOLA, PROF_IVAN],
      });
      expect(dispTodos.dias[0]!.huecos[37]).toEqual({
        inicio: '2027-01-22T01:15:00.000Z',
        profesionalIds: [PROF_PAOLA],
      });

      // Solo Iván el jueves 2027-01-21: 10:00-18:00 con 45 min e intervalo 15 min -> 30 huecos (16:00Z..23:15Z).
      const dispIvan = await api.publico.disponibilidad({
        servicioId: SRV_CORTE,
        profesionalId: PROF_IVAN,
        desde: '2027-01-21',
        dias: 1,
      });
      expect(dispIvan.dias[0]!.huecos).toHaveLength(30);
      expect(dispIvan.dias[0]!.huecos[0]).toEqual({
        inicio: '2027-01-21T16:00:00.000Z',
        profesionalIds: [PROF_IVAN],
      });
      expect(dispIvan.dias[0]!.huecos[29]).toEqual({
        inicio: '2027-01-21T23:15:00.000Z',
        profesionalIds: [PROF_IVAN],
      });

      // Día con citas sembradas (2027-01-07): huecos exactos de Corte.
      const disp07 = await api.publico.disponibilidad({
        servicioId: SRV_CORTE,
        desde: '2027-01-07',
        dias: 1,
      });
      expect(disp07.dias[0]!.huecos).toHaveLength(20);
      expect(disp07.dias[0]!.huecos[0]).toEqual({
        inicio: '2027-01-07T17:15:00.000Z',
        profesionalIds: [PROF_IVAN],
      });
      expect(disp07.dias[0]!.huecos[5]).toEqual({
        inicio: '2027-01-07T18:45:00.000Z',
        profesionalIds: [PROF_PAOLA],
      });

      // Domingo (sin horario), cierre general de mantenimiento (2027-01-18), ayer (pasado) y más allá de diasMaximos.
      const domingo = await api.publico.disponibilidad({ servicioId: SRV_CORTE, desde: '2027-01-10', dias: 1 });
      expect(domingo.dias).toEqual([{ fecha: '2027-01-10', huecos: [] }]);

      const cierre = await api.publico.disponibilidad({ servicioId: SRV_CORTE, desde: '2027-01-18', dias: 1 });
      expect(cierre.dias).toEqual([{ fecha: '2027-01-18', huecos: [] }]);

      const pasado = await api.publico.disponibilidad({ servicioId: SRV_CORTE, desde: '2027-01-05', dias: 1 });
      expect(pasado.dias).toEqual([{ fecha: '2027-01-05', huecos: [] }]);

      const limite = await api.publico.disponibilidad({ servicioId: SRV_CORTE, desde: '2027-02-06', dias: 1 });
      expect(limite.dias).toEqual([{ fecha: '2027-02-06', huecos: [] }]);

      // Bloqueo propio de Iván el sábado 2027-01-09 de 13:00 a 15:00 local (19:00Z-21:00Z): ningún hueco toca ese tramo.
      const sabadoIvan = await api.publico.disponibilidad({
        servicioId: SRV_CORTE,
        profesionalId: PROF_IVAN,
        desde: '2027-01-09',
        dias: 1,
      });
      expect(
        sabadoIvan.dias[0]!.huecos.every((h) => {
          const ini = Date.parse(h.inicio);
          const fin = ini + 45 * 60_000;
          return fin <= Date.parse('2027-01-09T19:00:00.000Z') || ini >= Date.parse('2027-01-09T21:00:00.000Z');
        }),
      ).toBe(true);

      // Errores de validación y recursos incompatibles.
      const errDias = await esperarError(
        api.publico.disponibilidad({ servicioId: SRV_CORTE, desde: '2027-01-21', dias: 15 }),
      );
      expect(errDias.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errDias.campos)).toEqual(['dias']);

      const errFecha = await esperarError(
        api.publico.disponibilidad({ servicioId: SRV_CORTE, desde: '2027-02-30', dias: 1 }),
      );
      expect(errFecha.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errFecha.campos)).toEqual(['desde']);

      const errProfIncompatible = await esperarError(
        api.publico.disponibilidad({ servicioId: SRV_CORTE, profesionalId: PROF_LUCIA, desde: '2027-01-21', dias: 1 }),
      );
      expect(errProfIncompatible.codigo).toBe('NO_ENCONTRADO');

      const errServicioInexistente = await esperarError(
        api.publico.disponibilidad({ servicioId: UUID_INEXISTENTE, desde: '2027-01-21', dias: 1 }),
      );
      expect(errServicioInexistente.codigo).toBe('NO_ENCONTRADO');
    });

    it('reservar: caso bueno, reparto «me da igual», conflictos, validación por campo, límite y cliente existente', async () => {
      const { api } = entorno;

      // 1) Validación por campo (rutas exactas en `campos`).
      const errCampos = await esperarError(
        api.publico.reservar({
          servicioId: 'no-uuid',
          profesionalId: null,
          inicio: '2027-99-99T00:00:00Z',
          cliente: { nombre: 'A', telefono: '123', correo: 'malo' },
          notas: 'texto\u0000malo',
        }),
      );
      expect(errCampos.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errCampos.campos).sort()).toEqual([
        'cliente.correo',
        'cliente.nombre',
        'cliente.telefono',
        'inicio',
        'notas',
        'servicioId',
      ]);

      // 2) Servicio/profesional que no corresponden -> NO_ENCONTRADO.
      expect(
        (
          await esperarError(
            api.publico.reservar({
              servicioId: SRV_CORTE,
              profesionalId: PROF_LUCIA,
              inicio: '2027-01-21T16:00:00.000Z',
              cliente: { nombre: 'Cliente Prueba', telefono: '999 555 0190', correo: '' },
            }),
          )
        ).codigo,
      ).toBe('NO_ENCONTRADO');

      // 3) Fuera de horario (domingo) y día de cierre (2027-01-18) -> HUECO_OCUPADO.
      expect(
        (
          await esperarError(
            api.publico.reservar({
              servicioId: SRV_CORTE,
              profesionalId: null,
              inicio: '2027-01-10T16:00:00.000Z',
              cliente: { nombre: 'Cliente Domingo', telefono: '999 555 0190', correo: '' },
            }),
          )
        ).codigo,
      ).toBe('HUECO_OCUPADO');
      expect(
        (
          await esperarError(
            api.publico.reservar({
              servicioId: SRV_CORTE,
              profesionalId: null,
              inicio: '2027-01-18T16:00:00.000Z',
              cliente: { nombre: 'Cliente Cierre', telefono: '999 555 0190', correo: '' },
            }),
          )
        ).codigo,
      ).toBe('HUECO_OCUPADO');

      // 4) Caso bueno con «me da igual» el jueves 2027-01-21 (día vacío):
      // empate 0 vs 0 -> asigna a Paola (orden 0).
      const primera = await api.publico.reservar({
        servicioId: SRV_CORTE,
        profesionalId: null,
        inicio: '2027-01-21T16:00:00.000Z',
        cliente: { nombre: 'Cliente Uno', telefono: '999 555 0191', correo: 'uno@correo.example' },
        notas: 'Corte en capas',
      });
      expect(primera.token.length).toBeGreaterThanOrEqual(32);
      expect(primera.cita).toEqual({
        folio: PRIMER_FOLIO_NUEVO,
        estado: 'CONFIRMADA',
        inicio: '2027-01-21T16:00:00.000Z',
        fin: '2027-01-21T16:45:00.000Z',
        precioCentavos: 28_000,
        servicio: { id: SRV_CORTE, nombre: 'Corte de cabello', duracionMin: 45 },
        profesional: { id: PROF_PAOLA, nombre: 'Paola Canché', color: '#b03a6b' },
        nombre: 'Cliente Uno',
        notas: 'Corte en capas',
        modificable: true,
      });

      // Mismo horario con Paola específica -> HUECO_OCUPADO.
      expect(
        (
          await esperarError(
            api.publico.reservar({
              servicioId: SRV_CORTE,
              profesionalId: PROF_PAOLA,
              inicio: '2027-01-21T16:00:00.000Z',
              cliente: { nombre: 'Cliente Empalme', telefono: '999 555 0192', correo: '' },
            }),
          )
        ).codigo,
      ).toBe('HUECO_OCUPADO');

      // Otra reserva en otro horario del mismo día con «me da igual»: Paola tiene 1 cita, Iván 0 -> asigna a Iván.
      const segunda = await api.publico.reservar({
        servicioId: SRV_CORTE,
        profesionalId: null,
        inicio: '2027-01-21T17:00:00.000Z',
        cliente: { nombre: 'Cliente Dos', telefono: '999 555 0192', correo: '' },
      });
      expect(segunda.cita.folio).toBe(PRIMER_FOLIO_NUEVO + 1);
      expect(segunda.cita.profesional.id).toBe(PROF_IVAN);

      // 5) Cliente existente (Sofía Ejemplo, +529995550101): no se altera ni se revela su nombre/correo.
      // Nota: Sofía puede tener citas futuras de la semilla; usamos un teléfono nuevo pre-registrado en el panel
      // para garantizar que el conteo esté por debajo del límite y verificar no-alteración/no-revelación.
      const admin = entorno.otroNavegador();
      await admin.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });
      const citaPanelPrev = await admin.panel.crearCita({
        servicioId: SRV_CORTE,
        profesionalId: PROF_PAOLA,
        inicio: '2026-12-20T16:00:00.000Z',
        cliente: { nombre: 'Nombre Real Registrado', telefono: '999 555 0197', correo: 'real@correo.example' },
        notasInternas: 'Nota previa',
      });
      await admin.panel.editarCliente(citaPanelPrev.cliente.id, {
        nombre: 'Nombre Real Registrado',
        correo: 'real@correo.example',
        notas: 'Notas privadas de ficha',
      });

      const reservaExistente = await api.publico.reservar({
        servicioId: SRV_CORTE,
        profesionalId: null,
        inicio: '2027-01-21T16:00:00.000Z', // Paola ocupada aquí -> asigna a Iván
        cliente: { nombre: 'Alias Público', telefono: '(999) 555-0197', correo: 'otro@correo.example' },
      });
      expect(reservaExistente.cita.profesional.id).toBe(PROF_IVAN);
      expect(reservaExistente.cita.nombre).toBe('Alias Público');
      expect(JSON.stringify(reservaExistente)).not.toContain('Nombre Real Registrado');
      expect(JSON.stringify(reservaExistente)).not.toContain('real@correo.example');

      const fichaTrasReserva = await admin.panel.cliente(citaPanelPrev.cliente.id);
      expect(fichaTrasReserva.nombre).toBe('Nombre Real Registrado');
      expect(fichaTrasReserva.correo).toBe('real@correo.example');
      expect(fichaTrasReserva.notas).toBe('Notas privadas de ficha');

      // 6) Límite de MAX_CITAS_ACTIVAS (3) citas futuras confirmadas por teléfono.
      const horariosLimite = [
        '2027-01-22T16:00:00.000Z',
        '2027-01-22T17:00:00.000Z',
        '2027-01-22T18:00:00.000Z',
        '2027-01-22T19:00:00.000Z',
      ];
      const formatosTelefono = ['999 555 0194', '9995550194', '+52 999 555 0194', '(999) 555-0194'];
      for (let i = 0; i < MAX_CITAS_ACTIVAS; i += 1) {
        const r = await api.publico.reservar({
          servicioId: SRV_CORTE,
          profesionalId: PROF_PAOLA,
          inicio: horariosLimite[i]!,
          cliente: { nombre: 'Cliente Límite', telefono: formatosTelefono[i]!, correo: '' },
        });
        expect(r.cita.estado).toBe('CONFIRMADA');
      }
      const errLimite = await esperarError(
        api.publico.reservar({
          servicioId: SRV_CORTE,
          profesionalId: PROF_PAOLA,
          inicio: horariosLimite[MAX_CITAS_ACTIVAS]!,
          cliente: { nombre: 'Cliente Límite', telefono: formatosTelefono[MAX_CITAS_ACTIVAS]!, correo: '' },
        }),
      );
      expect(errLimite.codigo).toBe('LIMITE_RESERVAS');
    });

    it('cita pública: disponibilidadCambio, reprogramar conservando folio/precio sobre propio horario, plazos, cancelar y .ics', async () => {
      const { api, reloj } = entorno;

      // Reservamos el jueves 2027-01-07 a las 17:15Z con Iván (primer hueco libre del día siguiente).
      const creada = await api.publico.reservar({
        servicioId: SRV_CORTE,
        profesionalId: PROF_IVAN,
        inicio: '2027-01-07T17:15:00.000Z',
        cliente: { nombre: 'Cliente Enlace', telefono: '999 555 0195', correo: '' },
        notas: 'Puntual',
      });
      expect(creada.cita.folio).toBe(PRIMER_FOLIO_NUEVO);
      expect(creada.cita.precioCentavos).toBe(28_000);

      // Admin sube el precio y desactiva el servicio: cambiar de hora debe seguir funcionando
      // y conservar folio, precio original y duración.
      const admin = entorno.otroNavegador();
      await admin.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });
      const srvCorte = (await admin.panel.servicios()).find((s) => s.id === SRV_CORTE)!;
      await admin.admin.editarServicio(SRV_CORTE, {
        ...srvCorte,
        precioCentavos: 40_000,
        duracionMin: 60,
        activo: false,
      });

      // disponibilidadCambio excluye su propio horario (17:15Z-18:00Z), así que 17:30Z sigue apareciendo libre.
      const dispCambio = await api.publico.disponibilidadCambio(creada.token, {
        profesionalId: PROF_IVAN,
        desde: '2027-01-07',
        dias: 1,
      });
      const iniciosCambio = dispCambio.dias[0]!.huecos.map((h) => h.inicio);
      expect(iniciosCambio).toContain('2027-01-07T17:15:00.000Z');
      expect(iniciosCambio).toContain('2027-01-07T17:30:00.000Z');

      // Reprogramar 15 min adelante (pisa su propio horario original 17:15Z-18:00Z) conserva folio, precio y 45 min.
      const reprogramada = await api.publico.reprogramar(creada.token, {
        inicio: '2027-01-07T17:30:00.000Z',
        profesionalId: PROF_IVAN,
      });
      expect(reprogramada).toEqual({
        folio: PRIMER_FOLIO_NUEVO,
        estado: 'CONFIRMADA',
        inicio: '2027-01-07T17:30:00.000Z',
        fin: '2027-01-07T18:15:00.000Z',
        precioCentavos: 28_000,
        servicio: { id: SRV_CORTE, nombre: 'Corte de cabello', duracionMin: 60 },
        profesional: { id: PROF_IVAN, nombre: 'Iván Pech', color: '#1f6f8b' },
        nombre: 'Cliente Enlace',
        notas: 'Puntual',
        modificable: true,
      });
      expect(await api.publico.cita(creada.token)).toEqual(reprogramada);

      // Archivo .ics exacto (RFC 5545): CRLF, <=75 octetos UTF-8, UTC y STATUS:CONFIRMED.
      const icsConfirmada = await api.publico.calendario(creada.token);
      expect(icsConfirmada.endsWith('\r\n')).toBe(true);
      expect(icsConfirmada.replaceAll('\r\n', '')).not.toContain('\n');
      for (const linea of icsConfirmada.slice(0, -2).split('\r\n')) {
        expect(codificador.encode(linea).length).toBeLessThanOrEqual(75);
      }
      const desdoblado = icsConfirmada.replaceAll('\r\n ', '');
      expect(desdoblado).toBe(
        [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'PRODID:-//Agenda Citas//ES',
          'CALSCALE:GREGORIAN',
          'METHOD:PUBLISH',
          'BEGIN:VEVENT',
          `UID:cita-${PRIMER_FOLIO_NUEVO}@agenda-citas`,
          'DTSTAMP:20270106T150000Z',
          'DTSTART:20270107T173000Z',
          'DTEND:20270107T181500Z',
          'SUMMARY:Corte de cabello - Estética Flamboyán',
          `DESCRIPTION:Folio: #${PRIMER_FOLIO_NUEVO}\\nServicio: Corte de cabello\\nProfesional: Iván Pech\\nNegocio: Estética Flamboyán`,
          'LOCATION:Calle 00 #000\\, Col. Ejemplo\\, Mérida\\, Yucatán',
          'STATUS:CONFIRMED',
          'END:VEVENT',
          'END:VCALENDAR',
          '',
        ].join('\r\n'),
      );

      // A menos de horasCancelacion (3 h) -> modificable = false y FUERA_DE_PLAZO al cancelar o reprogramar.
      reloj.fijar(new Date('2027-01-07T15:00:00.000Z')); // 2 h 30 min antes
      expect((await api.publico.cita(creada.token)).modificable).toBe(false);
      expect((await esperarError(api.publico.cancelar(creada.token))).codigo).toBe('FUERA_DE_PLAZO');
      expect(
        (
          await esperarError(
            api.publico.reprogramar(creada.token, {
              inicio: '2027-01-07T17:15:00.000Z',
              profesionalId: PROF_IVAN,
            }),
          )
        ).codigo,
      ).toBe('FUERA_DE_PLAZO');

      // Con 4 horas de margen sí se puede cancelar; repetir o reprogramar ya cancelada -> CAMBIO_NO_PERMITIDO.
      reloj.fijar(new Date('2027-01-07T13:30:00.000Z'));
      const cancelada = await api.publico.cancelar(creada.token);
      expect(cancelada.estado).toBe('CANCELADA');
      expect(cancelada.modificable).toBe(false);

      expect((await esperarError(api.publico.cancelar(creada.token))).codigo).toBe('CAMBIO_NO_PERMITIDO');
      expect(
        (
          await esperarError(
            api.publico.reprogramar(creada.token, {
              inicio: '2027-01-07T17:15:00.000Z',
              profesionalId: PROF_IVAN,
            }),
          )
        ).codigo,
      ).toBe('CAMBIO_NO_PERMITIDO');

      const icsCancelada = await api.publico.calendario(creada.token);
      expect(icsCancelada).toContain('STATUS:CANCELLED\r\n');

      // Token desconocido en todas las operaciones públicas por token -> NO_ENCONTRADO.
      const tokenFalso = 'token-desconocido-0000000000000000';
      expect((await esperarError(api.publico.cita(tokenFalso))).codigo).toBe('NO_ENCONTRADO');
      expect(
        (await esperarError(api.publico.disponibilidadCambio(tokenFalso, { desde: '2027-01-07', dias: 1 }))).codigo,
      ).toBe('NO_ENCONTRADO');
      expect((await esperarError(api.publico.cancelar(tokenFalso))).codigo).toBe('NO_ENCONTRADO');
      expect(
        (
          await esperarError(
            api.publico.reprogramar(tokenFalso, { inicio: '2027-01-07T17:15:00.000Z', profesionalId: PROF_IVAN }),
          )
        ).codigo,
      ).toBe('NO_ENCONTRADO');
      expect((await esperarError(api.publico.calendario(tokenFalso))).codigo).toBe('NO_ENCONTRADO');
    });

    it('sesión: autenticación, errores de validación/credenciales, aislamiento entre navegadores y cierre', async () => {
      const { api } = entorno;
      const otro = entorno.otroNavegador();

      expect(await api.sesion.actual()).toBeNull();
      expect((await esperarError(api.panel.negocio())).codigo).toBe('SIN_SESION');
      expect((await esperarError(api.admin.usuarios())).codigo).toBe('SIN_SESION');

      const errValid = await esperarError(api.sesion.entrar({ correo: 'no-correo', clave: '' }));
      expect(errValid.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errValid.campos).sort()).toEqual(['clave', 'correo']);

      expect((await esperarError(api.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: 'mala' }))).codigo).toBe(
        'CREDENCIALES',
      );
      expect(
        (await esperarError(api.sesion.entrar({ correo: 'nadie@flamboyan.example', clave: 'cualquiera' }))).codigo,
      ).toBe('CREDENCIALES');

      const sesionAdmin = await api.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });
      expect(sesionAdmin).toEqual({
        id: '00000006-0000-4000-8000-000000000001',
        nombre: 'Renata Solís',
        correo: 'admin@flamboyan.example',
        rol: 'ADMIN',
        profesionalId: null,
      });
      expect('clave' in sesionAdmin).toBe(false);
      expect(await api.sesion.actual()).toEqual(sesionAdmin);

      // El segundo navegador sigue sin sesión hasta iniciar la suya.
      expect(await otro.sesion.actual()).toBeNull();
      const sesionPaola = await otro.sesion.entrar({ correo: PAOLA_DEMO.correo, clave: PAOLA_DEMO.clave });
      expect(sesionPaola).toEqual({
        id: '00000006-0000-4000-8000-000000000002',
        nombre: 'Paola Canché',
        correo: 'paola@flamboyan.example',
        rol: 'EMPLEADO',
        profesionalId: PROF_PAOLA,
      });

      // Salir en el primer navegador no cierra la sesión del segundo.
      await api.sesion.salir();
      expect(await api.sesion.actual()).toBeNull();
      expect(await otro.sesion.actual()).toEqual(sesionPaola);
    });

    it('permisos de EMPLEADO en todas las operaciones (con y sin profesional vinculado)', async () => {
      const admin = entorno.api;
      const paola = entorno.otroNavegador();
      const sinProf = entorno.otroNavegador();

      await admin.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });

      // Creamos un empleado sin profesional, una cita exclusiva de Iván, una compartida con Paola y un bloqueo de Iván.
      await admin.admin.crearUsuario({
        correo: 'sinprof@flamboyan.example',
        nombre: 'Recepción Demo',
        clave: 'clave-recepcion-2026',
        rol: 'EMPLEADO',
        profesionalId: null,
      });
      const citaSoloIvan = await admin.panel.crearCita({
        servicioId: SRV_CORTE,
        profesionalId: PROF_IVAN,
        inicio: '2027-02-01T16:00:00.000Z',
        cliente: { nombre: 'Cliente Exclusivo Iván', telefono: '999 555 0180', correo: '' },
      });
      const citaCompartidaPaola = await admin.panel.crearCita({
        servicioId: SRV_CORTE,
        profesionalId: PROF_PAOLA,
        inicio: '2027-02-01T18:00:00.000Z',
        cliente: { nombre: 'Cliente Compartido', telefono: '999 555 0181', correo: '' },
      });
      await admin.panel.crearCita({
        servicioId: SRV_CORTE,
        profesionalId: PROF_IVAN,
        inicio: '2027-02-01T20:00:00.000Z',
        cliente: { nombre: 'Cliente Compartido', telefono: '999 555 0181', correo: '' },
      });

      await paola.sesion.entrar({ correo: PAOLA_DEMO.correo, clave: PAOLA_DEMO.clave });
      await sinProf.sesion.entrar({ correo: 'sinprof@flamboyan.example', clave: 'clave-recepcion-2026' });

      // Catálogos del panel.
      expect((await paola.panel.profesionales()).map((p) => p.id)).toEqual([PROF_PAOLA]);
      expect(await sinProf.panel.profesionales()).toEqual([]);
      expect((await paola.panel.servicios()).length).toBe(6);
      expect((await paola.panel.negocio()).nombre).toBe('Estética Flamboyán');

      // Agenda: Paola solo ve sus citas y bloqueos propios/globales; pedir agenda de Iván devuelve vacía.
      const agendaPaola = await paola.panel.agenda({ desde: '2027-02-01', hasta: '2027-02-01' });
      expect(agendaPaola.citas.map((c) => c.id)).toEqual([citaCompartidaPaola.id]);

      const agendaAjena = await paola.panel.agenda({
        desde: '2027-02-01',
        hasta: '2027-02-01',
        profesionalId: PROF_IVAN,
      });
      expect(agendaAjena).toEqual({ citas: [], bloqueos: [] });

      const agendaBloqueos = await paola.panel.agenda({ desde: '2027-01-09', hasta: '2027-01-18' });
      expect(agendaBloqueos.bloqueos.map((b) => b.id)).toEqual([BLOQUEO_GLOBAL_SEMILLA]);
      expect(await sinProf.panel.agenda({ desde: '2027-01-01', hasta: '2027-02-01' })).toEqual({
        citas: [],
        bloqueos: [],
      });

      // Citas ajenas -> NO_ENCONTRADO; reasignar propia a otro -> NO_ENCONTRADO.
      expect(
        (
          await esperarError(
            paola.panel.crearCita({
              servicioId: SRV_CORTE,
              profesionalId: PROF_IVAN,
              inicio: '2027-02-02T16:00:00.000Z',
              cliente: { nombre: 'Intento', telefono: '999 555 0182', correo: '' },
            }),
          )
        ).codigo,
      ).toBe('NO_ENCONTRADO');
      expect((await esperarError(paola.panel.editarCita(citaSoloIvan.id, { notasInternas: 'x' }))).codigo).toBe(
        'NO_ENCONTRADO',
      );
      expect(
        (await esperarError(paola.panel.editarCita(citaCompartidaPaola.id, { profesionalId: PROF_IVAN }))).codigo,
      ).toBe('NO_ENCONTRADO');

      // Clientes: exclusivo de Iván no aparece ni se puede ver/editar; compartido solo muestra citas de Paola.
      const busqExclusivo = await paola.panel.clientes({ buscar: 'Exclusivo', pagina: 1 });
      expect(busqExclusivo.total).toBe(0);
      expect((await esperarError(paola.panel.cliente(citaSoloIvan.cliente.id))).codigo).toBe('NO_ENCONTRADO');
      expect(
        (await esperarError(paola.panel.editarCliente(citaSoloIvan.cliente.id, { nombre: 'Otro', notas: '' }))).codigo,
      ).toBe('NO_ENCONTRADO');

      const busqCompartido = await paola.panel.clientes({ buscar: 'Compartido', pagina: 1 });
      expect(busqCompartido.total).toBe(1);
      expect(busqCompartido.clientes[0]!.totalCitas).toBe(1);
      const detCompartido = await paola.panel.cliente(citaCompartidaPaola.cliente.id);
      expect(detCompartido.citas.map((c) => c.id)).toEqual([citaCompartidaPaola.id]);

      expect(await sinProf.panel.clientes({ buscar: '', pagina: 1 })).toEqual({
        clientes: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
      });

      // Bloqueos: crear cierre global -> SIN_PERMISO; crear/borrar bloqueo ajeno o borrar cierre global -> NO_ENCONTRADO.
      expect(
        (
          await esperarError(
            paola.panel.crearBloqueo({
              profesionalId: null,
              inicio: '2027-02-05T16:00:00.000Z',
              fin: '2027-02-05T18:00:00.000Z',
              motivo: 'Global',
            }),
          )
        ).codigo,
      ).toBe('SIN_PERMISO');
      expect(
        (
          await esperarError(
            paola.panel.crearBloqueo({
              profesionalId: PROF_IVAN,
              inicio: '2027-02-05T16:00:00.000Z',
              fin: '2027-02-05T18:00:00.000Z',
              motivo: 'Ajeno',
            }),
          )
        ).codigo,
      ).toBe('NO_ENCONTRADO');
      expect((await esperarError(paola.panel.borrarBloqueo(BLOQUEO_IVAN_SEMILLA))).codigo).toBe('NO_ENCONTRADO');
      expect((await esperarError(paola.panel.borrarBloqueo(BLOQUEO_GLOBAL_SEMILLA))).codigo).toBe('NO_ENCONTRADO');

      // Sí puede crear y borrar su propio bloqueo.
      const bloqueoPropio = await paola.panel.crearBloqueo({
        profesionalId: PROF_PAOLA,
        inicio: '2027-02-05T16:00:00.000Z',
        fin: '2027-02-05T18:00:00.000Z',
        motivo: 'Consulta personal',
      });
      await paola.panel.borrarBloqueo(bloqueoPropio.id);

      // Resumen acotado a Paola (números exactos de la semilla) y vacío para sinProf.
      const resPaola = await paola.panel.resumen({ desde: '2027-01-01', hasta: '2027-01-10' });
      expect(resPaola.citas).toEqual({ CONFIRMADA: 14, ATENDIDA: 11, NO_ASISTIO: 1, CANCELADA: 4 });
      expect(resPaola.ingresosCentavos).toBe(460_000);
      expect(resPaola.porCobrarCentavos).toBe(662_000);
      expect(resPaola.ocupacion).toBeCloseTo(0.5144230769230769, 10);
      expect(resPaola.tasaAusencias).toBeCloseTo(1 / 12, 10);

      const resSinProf = await sinProf.panel.resumen({ desde: '2027-01-01', hasta: '2027-01-02' });
      expect(resSinProf).toEqual({
        desde: '2027-01-01',
        hasta: '2027-01-02',
        citas: { CONFIRMADA: 0, ATENDIDA: 0, NO_ASISTIO: 0, CANCELADA: 0 },
        ingresosCentavos: 0,
        porCobrarCentavos: 0,
        ocupacion: null,
        tasaAusencias: null,
        porDia: [
          { fecha: '2027-01-01', citas: 0 },
          { fecha: '2027-01-02', citas: 0 },
        ],
        porServicio: [],
      });

      // Todas las rutas de admin devuelven SIN_PERMISO para EMPLEADO.
      const srvValido = {
        nombre: 'Test',
        descripcion: '',
        duracionMin: 30,
        precioCentavos: 10_000,
        activo: true,
        orden: 0,
      };
      const profValido = {
        nombre: 'Test',
        color: '#112233',
        activo: true,
        orden: 0,
        servicioIds: [SRV_CORTE],
        horarios: [],
      };
      const negocioActual = await paola.panel.negocio();

      const llamadasAdmin: (() => Promise<unknown>)[] = [
        () => paola.admin.crearServicio(srvValido),
        () => paola.admin.editarServicio(SRV_CORTE, srvValido),
        () => paola.admin.crearProfesional(profValido),
        () => paola.admin.editarProfesional(PROF_PAOLA, profValido),
        () => paola.admin.guardarNegocio(negocioActual),
        () => paola.admin.usuarios(),
        () =>
          paola.admin.crearUsuario({
            correo: 'x@flamboyan.example',
            nombre: 'X Y',
            clave: 'clave-larga-1234',
            rol: 'EMPLEADO',
            profesionalId: null,
          }),
        () => paola.admin.editarUsuario('00000006-0000-4000-8000-000000000001', { nombre: 'Cambio' }),
        () => paola.admin.auditoria(),
      ];
      for (const llamada of llamadasAdmin) {
        expect((await esperarError(llamada())).codigo).toBe('SIN_PERMISO');
      }
    });

    it('panel: crear, mover, transiciones, notas internas ocultas en lo público y bloqueos', async () => {
      const { api } = entorno;
      const admin = entorno.otroNavegador();
      await admin.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });

      // 1) Reserva pública con nota del cliente; desde el panel se agrega nota interna.
      // La vista pública nunca expone `notasInternas`.
      const reservaWeb = await api.publico.reservar({
        servicioId: SRV_CORTE,
        profesionalId: PROF_PAOLA,
        inicio: '2027-01-21T16:00:00.000Z',
        cliente: { nombre: 'Cliente Notas', telefono: '999 555 0188', correo: '' },
        notas: 'Nota escrita por el cliente',
      });
      const agendaDia = await admin.panel.agenda({ desde: '2027-01-21', hasta: '2027-01-21' });
      const citaWebPanel = agendaDia.citas.find((c) => c.folio === reservaWeb.cita.folio)!;
      expect(citaWebPanel.notas).toBe('Nota escrita por el cliente');
      expect(citaWebPanel.notasInternas).toBe('');

      const anotada = await admin.panel.editarCita(citaWebPanel.id, {
        notasInternas: 'Nota interna confidencial',
      });
      expect(anotada.notas).toBe('Nota escrita por el cliente');
      expect(anotada.notasInternas).toBe('Nota interna confidencial');

      const vistaPublica = await api.publico.cita(reservaWeb.token);
      expect(vistaPublica.notas).toBe('Nota escrita por el cliente');
      expect('notasInternas' in vistaPublica).toBe(false);
      expect(JSON.stringify(vistaPublica)).not.toContain('Nota interna confidencial');

      // 2) Crear cita desde el panel en el pasado y fuera de horario.
      const pasada = await admin.panel.crearCita({
        servicioId: SRV_CORTE,
        profesionalId: PROF_PAOLA,
        inicio: '2026-12-06T09:00:00.000Z', // domingo 03:00 local
        cliente: { nombre: 'Cita Pasada', telefono: '999 555 0183', correo: '' },
        notasInternas: 'Llegó directo al local',
      });
      expect(pasada.origen).toBe('PANEL');
      expect(pasada.notas).toBe('');
      expect(pasada.notasInternas).toBe('Llegó directo al local');
      expect(pasada.fin).toBe('2026-12-06T09:45:00.000Z');

      // Servicio/profesional que no se corresponden en panel -> CAMBIO_NO_PERMITIDO.
      expect(
        (
          await esperarError(
            admin.panel.crearCita({
              servicioId: SRV_CORTE,
              profesionalId: PROF_LUCIA,
              inicio: '2027-02-02T16:00:00.000Z',
              cliente: { nombre: 'Incompatible', telefono: '999 555 0184', correo: '' },
            }),
          )
        ).codigo,
      ).toBe('CAMBIO_NO_PERMITIDO');

      // Transiciones en cita pasada: CONFIRMADA -> ATENDIDA -> NO_ASISTIO -> CONFIRMADA -> CANCELADA.
      expect((await admin.panel.editarCita(pasada.id, { estado: 'ATENDIDA' })).estado).toBe('ATENDIDA');
      expect((await esperarError(admin.panel.editarCita(pasada.id, { estado: 'CANCELADA' }))).codigo).toBe(
        'CAMBIO_NO_PERMITIDO',
      );
      expect((await admin.panel.editarCita(pasada.id, { estado: 'NO_ASISTIO' })).estado).toBe('NO_ASISTIO');
      expect((await admin.panel.editarCita(pasada.id, { estado: 'CONFIRMADA' })).estado).toBe('CONFIRMADA');
      expect((await admin.panel.editarCita(pasada.id, { estado: 'CANCELADA' })).estado).toBe('CANCELADA');
      expect((await esperarError(admin.panel.editarCita(pasada.id, { estado: 'CONFIRMADA' }))).codigo).toBe(
        'CAMBIO_NO_PERMITIDO',
      );
      expect(
        (await esperarError(admin.panel.editarCita(pasada.id, { inicio: '2026-12-06T11:00:00.000Z' }))).codigo,
      ).toBe('CAMBIO_NO_PERMITIDO');

      // Cita futura: no se puede marcar ATENDIDA ni NO_ASISTIO antes de iniciar.
      expect((await esperarError(admin.panel.editarCita(citaWebPanel.id, { estado: 'ATENDIDA' }))).codigo).toBe(
        'CAMBIO_NO_PERMITIDO',
      );
      expect((await esperarError(admin.panel.editarCita(citaWebPanel.id, { estado: 'NO_ASISTIO' }))).codigo).toBe(
        'CAMBIO_NO_PERMITIDO',
      );

      // Mover cita a Iván en otro horario; reasignar a Lucía (no hace Corte) -> CAMBIO_NO_PERMITIDO.
      const movida = await admin.panel.editarCita(citaWebPanel.id, {
        inicio: '2027-01-21T18:00:00.000Z',
        profesionalId: PROF_IVAN,
      });
      expect(movida.profesional.id).toBe(PROF_IVAN);
      expect(movida.inicio).toBe('2027-01-21T18:00:00.000Z');
      expect(movida.fin).toBe('2027-01-21T18:45:00.000Z');

      expect((await esperarError(admin.panel.editarCita(citaWebPanel.id, { profesionalId: PROF_LUCIA }))).codigo).toBe(
        'CAMBIO_NO_PERMITIDO',
      );

      // Bloqueos: encima de cita confirmada -> HUECO_OCUPADO; en horario libre -> ok y bloquea nuevas citas.
      expect(
        (
          await esperarError(
            admin.panel.crearBloqueo({
              profesionalId: PROF_IVAN,
              inicio: '2027-01-21T18:15:00.000Z',
              fin: '2027-01-21T19:00:00.000Z',
              motivo: 'Empalme',
            }),
          )
        ).codigo,
      ).toBe('HUECO_OCUPADO');

      const errBloqueoInvalido = await esperarError(
        admin.panel.crearBloqueo({
          profesionalId: PROF_IVAN,
          inicio: '2027-01-21T19:00:00.000Z',
          fin: '2027-01-21T19:00:00.000Z',
          motivo: '',
        }),
      );
      expect(errBloqueoInvalido.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errBloqueoInvalido.campos)).toEqual(['fin']);

      const bloqueo = await admin.panel.crearBloqueo({
        profesionalId: PROF_IVAN,
        inicio: '2027-01-21T20:00:00.000Z',
        fin: '2027-01-21T21:00:00.000Z',
        motivo: 'Junta',
      });
      expect(
        (
          await esperarError(
            admin.panel.editarCita(citaWebPanel.id, { inicio: '2027-01-21T20:15:00.000Z' }),
          )
        ).codigo,
      ).toBe('HUECO_OCUPADO');
      await admin.panel.borrarBloqueo(bloqueo.id);

      // UUID mal formado en endpoints por id -> DATOS_NO_VALIDOS con `campos.id`.
      const errId = await esperarError(admin.panel.editarCita('no-uuid', { notasInternas: 'x' }));
      expect(errId.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errId.campos)).toEqual(['id']);
    });

    it('clientes: orden alfabético en español, búsqueda sin acentos, comodines literales, paginación y detalle', async () => {
      const { api } = entorno;
      await api.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });

      // Orden exacto de los 16 clientes sembrados («Óscar Ficticio» va junto a la O, no al final).
      const listaInicial = await api.panel.clientes({ buscar: '', pagina: 1 });
      expect(listaInicial.total).toBe(16);
      expect(listaInicial.pagina).toBe(1);
      expect(listaInicial.porPagina).toBe(20);
      expect(listaInicial.clientes.map((c) => c.nombre)).toEqual([
        'Andrés Demo',
        'Bruno Muestra',
        'Camila Ficticia',
        'Daniela Demo',
        'Diego Muestra',
        'Elena Prueba',
        'Emilio Prueba',
        'Julieta Ejemplo',
        'Marco Demo',
        'Mateo Ejemplar',
        'Natalia Ficticia',
        'Óscar Ficticio',
        'Regina Muestra',
        'Sofía Ejemplo',
        'Tomás Ejemplo',
        'Valeria Prueba',
      ]);

      // Búsqueda sin acentos (nombre), por teléfono con formato y por correo.
      const porNombre = await api.panel.clientes({ buscar: 'sofia', pagina: 1 });
      expect(porNombre.total).toBe(1);
      expect(porNombre.clientes[0]).toEqual({
        id: CLI_SOFIA,
        nombre: 'Sofía Ejemplo',
        telefono: '+529995550101',
        correo: 'cliente1@correo.example',
        totalCitas: 24,
        ultimaCita: '2027-01-20T23:00:00.000Z',
      });

      const porOscar = await api.panel.clientes({ buscar: 'OSCAR', pagina: 1 });
      expect(porOscar.clientes.map((c) => c.nombre)).toEqual(['Óscar Ficticio']);

      const porTel = await api.panel.clientes({ buscar: '(999) 555-0101', pagina: 1 });
      expect(porTel.clientes.map((c) => c.id)).toEqual([CLI_SOFIA]);

      const porCorreo = await api.panel.clientes({ buscar: 'cliente1@correo', pagina: 1 });
      expect(porCorreo.clientes.map((c) => c.id)).toEqual([CLI_SOFIA]);

      // Comodines SQL (`%` y `_`) tratados como texto literal + paginación > 20 clientes.
      await api.panel.crearCita({
        servicioId: SRV_CORTE,
        profesionalId: PROF_PAOLA,
        inicio: '2027-02-01T16:00:00.000Z',
        cliente: { nombre: 'Cliente 100%_especial', telefono: '999 555 0200', correo: '' },
      });
      for (let i = 1; i <= 6; i += 1) {
        await api.panel.crearCita({
          servicioId: SRV_CORTE,
          profesionalId: PROF_PAOLA,
          inicio: `2027-02-0${i + 1}T16:00:00.000Z`,
          cliente: { nombre: `Zeta Extra ${i}`, telefono: `999 555 020${i}`, correo: '' },
        });
      }

      const soloPorc = await api.panel.clientes({ buscar: '%', pagina: 1 });
      expect(soloPorc.total).toBe(1);
      expect(soloPorc.clientes[0]!.nombre).toBe('Cliente 100%_especial');

      const soloGuion = await api.panel.clientes({ buscar: '_', pagina: 1 });
      expect(soloGuion.total).toBe(1);
      expect(soloGuion.clientes[0]!.nombre).toBe('Cliente 100%_especial');

      const pag1 = await api.panel.clientes({ buscar: '', pagina: 1 });
      const pag2 = await api.panel.clientes({ buscar: '', pagina: 2 });
      expect(pag1.total).toBe(23);
      expect(pag1.clientes).toHaveLength(20);
      expect(pag2.total).toBe(23);
      expect(pag2.clientes).toHaveLength(3);
      expect(pag2.clientes.map((c) => c.nombre)).toEqual(['Zeta Extra 4', 'Zeta Extra 5', 'Zeta Extra 6']);

      // Detalle y edición (actualiza el índice de búsqueda).
      const detalleAntes = await api.panel.cliente(CLI_SOFIA);
      expect(detalleAntes.citas).toHaveLength(24);
      expect(detalleAntes.citas[0]!.inicio).toBe('2027-01-20T23:00:00.000Z');
      expect(detalleAntes.notas).toBe('Prefiere citas por la tarde.');

      const editado = await api.panel.editarCliente(CLI_SOFIA, {
        nombre: 'Ángela Renovada',
        correo: 'angela@correo.example',
        notas: 'Prefiere mañanas',
      });
      expect(editado.nombre).toBe('Ángela Renovada');
      expect(editado.correo).toBe('angela@correo.example');
      expect(editado.notas).toBe('Prefiere mañanas');

      const busqEditado = await api.panel.clientes({ buscar: 'angela', pagina: 1 });
      expect(busqEditado.clientes.map((c) => c.id)).toEqual([CLI_SOFIA]);
    });

    it('resumen: cifras exactas en semilla, profesionales inactivos con citas, desempate por nombre y rango vacío', async () => {
      const { api } = entorno;
      await api.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });

      // 1) Rango sembrado 2027-01-01..2027-01-10: todos los números exactos.
      const resSemilla = await api.panel.resumen({ desde: '2027-01-01', hasta: '2027-01-10' });
      expect(resSemilla.desde).toBe('2027-01-01');
      expect(resSemilla.hasta).toBe('2027-01-10');
      expect(resSemilla.citas).toEqual({ CONFIRMADA: 45, ATENDIDA: 38, NO_ASISTIO: 6, CANCELADA: 8 });
      expect(resSemilla.ingresosCentavos).toBe(1_266_000);
      expect(resSemilla.porCobrarCentavos).toBe(1_494_000);
      expect(resSemilla.ocupacion).toBeCloseTo(0.4747942386831276, 10);
      expect(resSemilla.tasaAusencias).toBeCloseTo(6 / 44, 10);
      expect(resSemilla.porDia).toEqual([
        { fecha: '2027-01-01', citas: 13 },
        { fecha: '2027-01-02', citas: 14 },
        { fecha: '2027-01-03', citas: 0 },
        { fecha: '2027-01-04', citas: 9 },
        { fecha: '2027-01-05', citas: 8 },
        { fecha: '2027-01-06', citas: 14 },
        { fecha: '2027-01-07', citas: 13 },
        { fecha: '2027-01-08', citas: 9 },
        { fecha: '2027-01-09', citas: 9 },
        { fecha: '2027-01-10', citas: 0 },
      ]);
      expect(resSemilla.porServicio).toEqual([
        { servicioId: SRV_CORTE, nombre: 'Corte de cabello', citas: 31, ingresosCentavos: 420_000 },
        { servicioId: SRV_MANICURE, nombre: 'Manicure', citas: 16, ingresosCentavos: 66_000 },
        { servicioId: SRV_PEINADO, nombre: 'Peinado para evento', citas: 14, ingresosCentavos: 225_000 },
        { servicioId: SRV_PEDICURE, nombre: 'Pedicure spa', citas: 13, ingresosCentavos: 280_000 },
        { servicioId: SRV_BARBA, nombre: 'Corte y barba', citas: 12, ingresosCentavos: 180_000 },
        { servicioId: SRV_TINTE, nombre: 'Tinte completo', citas: 3, ingresosCentavos: 95_000 },
      ]);

      // 2) Domingo sin citas ni horario -> ocupacion: null, tasaAusencias: null.
      const resDomingo = await api.panel.resumen({ desde: '2027-02-07', hasta: '2027-02-07' });
      expect(resDomingo).toEqual({
        desde: '2027-02-07',
        hasta: '2027-02-07',
        citas: { CONFIRMADA: 0, ATENDIDA: 0, NO_ASISTIO: 0, CANCELADA: 0 },
        ingresosCentavos: 0,
        porCobrarCentavos: 0,
        ocupacion: null,
        tasaAusencias: null,
        porDia: [{ fecha: '2027-02-07', citas: 0 }],
        porServicio: [],
      });

      // 3) Profesional inactivo que tuvo citas en el periodo SÍ entra en ocupación; desempate por nombre en porServicio.
      // Lunes 2027-02-01 (sin citas sembradas): trabajan Iván (10:00-18:00 = 480m) y Lucía (11:00-19:00 = 480m).
      // Creamos un profesional extra solo el lunes 10:00-12:00 (120m), le agendamos 1 Manicure (40m) y luego lo desactivamos.
      // También agendamos a Iván 1 Corte y barba (50m) y cerramos a Lucía 2h (bloqueo 11:00-13:00 = 120m).
      // Minutos disponibles lunes = Iván (480) + Lucía (480-120=360) + Inactivo (120) = 960 min.
      // Minutos con cita = 40 + 50 = 90 min -> ocupación = 90 / 960 = 0.09375 exacto.
      // Empate 1 cita en «Corte y barba» vs «Manicure» -> «Corte y barba» primero alfabéticamente.
      const temporal = await adminProfesionalConHorarioLunes(api);
      await api.panel.crearCita({
        servicioId: SRV_MANICURE,
        profesionalId: temporal.id,
        inicio: '2027-02-01T16:00:00.000Z',
        cliente: { nombre: 'Cli Resumen 1', telefono: '999 555 0171', correo: '' },
      });
      await api.admin.editarProfesional(temporal.id, { ...temporal, activo: false });

      await api.panel.crearCita({
        servicioId: SRV_BARBA,
        profesionalId: PROF_IVAN,
        inicio: '2027-02-01T16:00:00.000Z',
        cliente: { nombre: 'Cli Resumen 2', telefono: '999 555 0172', correo: '' },
      });
      await api.panel.crearBloqueo({
        profesionalId: PROF_LUCIA,
        inicio: '2027-02-01T17:00:00.000Z',
        fin: '2027-02-01T19:00:00.000Z',
        motivo: 'Capacitación',
      });

      const resLunes = await api.panel.resumen({ desde: '2027-02-01', hasta: '2027-02-01' });
      expect(resLunes.citas).toEqual({ CONFIRMADA: 2, ATENDIDA: 0, NO_ASISTIO: 0, CANCELADA: 0 });
      expect(resLunes.ingresosCentavos).toBe(0);
      expect(resLunes.porCobrarCentavos).toBe(52_000);
      expect(resLunes.ocupacion).toBeCloseTo(90 / 960, 10);
      expect(resLunes.tasaAusencias).toBeNull();
      expect(resLunes.porServicio).toEqual([
        { servicioId: SRV_BARBA, nombre: 'Corte y barba', citas: 1, ingresosCentavos: 0 },
        { servicioId: SRV_MANICURE, nombre: 'Manicure', citas: 1, ingresosCentavos: 0 },
      ]);

      // Validación de rango inválido.
      const errRango = await esperarError(api.panel.resumen({ desde: '2027-02-10', hasta: '2027-02-01' }));
      expect(errRango.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errRango.campos)).toEqual(['hasta']);
    });

    it('administración y protecciones: catálogo, usuarios, último ADMIN y revocación inmediata de sesiones', async () => {
      const admin = entorno.api;
      const otro = entorno.otroNavegador();

      const sesionAdmin = await admin.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });

      // Servicio inexistente al guardar profesional -> DATOS_NO_VALIDOS con `campos.servicioIds`.
      const errSrvProf = await esperarError(
        admin.admin.crearProfesional({
          nombre: 'Nuevo Prof',
          color: '#224466',
          activo: true,
          orden: 5,
          servicioIds: [UUID_INEXISTENTE],
          horarios: [],
        }),
      );
      expect(errSrvProf.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errSrvProf.campos)).toEqual(['servicioIds']);

      // Horario con fin <= inicio -> DATOS_NO_VALIDOS con `campos['horarios.0.finMin']`.
      const errHorario = await esperarError(
        admin.admin.crearProfesional({
          nombre: 'Nuevo Prof',
          color: '#224466',
          activo: true,
          orden: 5,
          servicioIds: [],
          horarios: [{ diaSemana: 1, inicioMin: 900, finMin: 800 }],
        }),
      );
      expect(errHorario.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errHorario.campos)).toEqual(['horarios.0.finMin']);

      // Negocio con intervalo fuera de rango -> DATOS_NO_VALIDOS con `campos.intervaloMin`.
      const negActual = await admin.panel.negocio();
      const errNeg = await esperarError(admin.admin.guardarNegocio({ ...negActual, intervaloMin: 2 }));
      expect(errNeg.codigo).toBe('DATOS_NO_VALIDOS');
      expect(Object.keys(errNeg.campos)).toEqual(['intervaloMin']);

      // Auto-protección del ADMIN actual.
      expect((await esperarError(admin.admin.editarUsuario(sesionAdmin.id, { activo: false }))).codigo).toBe(
        'CAMBIO_NO_PERMITIDO',
      );
      expect((await esperarError(admin.admin.editarUsuario(sesionAdmin.id, { rol: 'EMPLEADO' }))).codigo).toBe(
        'CAMBIO_NO_PERMITIDO',
      );

      // Correo duplicado -> YA_EXISTE; profesional ya vinculado a Paola -> EN_USO; profesional desconocido -> NO_ENCONTRADO.
      expect(
        (
          await esperarError(
            admin.admin.crearUsuario({
              correo: ADMIN_DEMO.correo.toUpperCase(),
              nombre: 'Duplicado',
              clave: 'clave-larga-1234',
              rol: 'EMPLEADO',
              profesionalId: null,
            }),
          )
        ).codigo,
      ).toBe('YA_EXISTE');
      expect(
        (
          await esperarError(
            admin.admin.crearUsuario({
              correo: 'nuevo@flamboyan.example',
              nombre: 'Ocupado',
              clave: 'clave-larga-1234',
              rol: 'EMPLEADO',
              profesionalId: PROF_PAOLA,
            }),
          )
        ).codigo,
      ).toBe('EN_USO');
      expect(
        (
          await esperarError(
            admin.admin.crearUsuario({
              correo: 'nuevo@flamboyan.example',
              nombre: 'Fantasma',
              clave: 'clave-larga-1234',
              rol: 'EMPLEADO',
              profesionalId: UUID_INEXISTENTE,
            }),
          )
        ).codigo,
      ).toBe('NO_ENCONTRADO');

      // Cambiar contraseña de Paola cierra su sesión activa en el otro navegador.
      await otro.sesion.entrar({ correo: PAOLA_DEMO.correo, clave: PAOLA_DEMO.clave });
      expect((await otro.sesion.actual())?.correo).toBe(PAOLA_DEMO.correo);

      const paolaId = '00000006-0000-4000-8000-000000000002';
      await admin.admin.editarUsuario(paolaId, { clave: 'nueva-clave-paola-2026' });
      expect(await otro.sesion.actual()).toBeNull();
      expect((await esperarError(otro.panel.negocio())).codigo).toBe('SIN_SESION');

      // Paola entra con la nueva clave; al desactivarla también se cierra su sesión.
      await otro.sesion.entrar({ correo: PAOLA_DEMO.correo, clave: 'nueva-clave-paola-2026' });
      await admin.admin.editarUsuario(paolaId, { activo: false });
      expect(await otro.sesion.actual()).toBeNull();
      expect(
        (await esperarError(otro.sesion.entrar({ correo: PAOLA_DEMO.correo, clave: 'nueva-clave-paola-2026' }))).codigo,
      ).toBe('CREDENCIALES');

      // Crear segundo ADMIN, degradarlo cierra su sesión y deja de nuevo un solo ADMIN activo.
      entorno.reloj.avanzarMs(1000);
      const segundoAdmin = await admin.admin.crearUsuario({
        correo: 'admin2@flamboyan.example',
        nombre: 'Carlos Segundo',
        clave: 'clave-segundo-admin',
        rol: 'ADMIN',
        profesionalId: null,
      });
      await otro.sesion.entrar({ correo: 'admin2@flamboyan.example', clave: 'clave-segundo-admin' });
      await admin.admin.editarUsuario(segundoAdmin.id, { rol: 'EMPLEADO' });
      expect(await otro.sesion.actual()).toBeNull();

      // Orden de usuarios: creadoEn asc, nombre asc; ninguno expone `clave`.
      const usuarios = await admin.admin.usuarios();
      expect(usuarios.map((u) => u.nombre)).toEqual(['Paola Canché', 'Renata Solís', 'Carlos Segundo']);
      for (const u of usuarios) {
        expect('clave' in u).toBe(false);
      }
    });

    it('auditoría: registra acción y asunto exactos para cada una de las 17 acciones de ACCIONES sin filtrar secretos', async () => {
      const publico = entorno.api;
      const admin = entorno.otroNavegador();
      const { reloj } = entorno;

      const paso = () => reloj.avanzarMs(1000);

      // 1-3) Acciones públicas (usuario: null): CITA_CREADA, CITA_REPROGRAMADA, CITA_CANCELADA.
      const resPub = await publico.publico.reservar({
        servicioId: SRV_CORTE,
        profesionalId: PROF_PAOLA,
        inicio: '2027-01-21T16:00:00.000Z',
        cliente: { nombre: 'Cliente Audit', telefono: '999 555 0179', correo: 'privado@correo.example' },
      });
      paso();
      await publico.publico.reprogramar(resPub.token, {
        inicio: '2027-01-21T17:00:00.000Z',
        profesionalId: PROF_PAOLA,
      });
      paso();
      await publico.publico.cancelar(resPub.token);

      await admin.sesion.entrar({ correo: ADMIN_DEMO.correo, clave: ADMIN_DEMO.clave });

      // 4-8) Cita de panel en el pasado: CITA_CREADA, CITA_ATENDIDA, CITA_NO_ASISTIO, CITA_REABIERTA, CITA_ANOTADA.
      paso();
      const citaPanel = await admin.panel.crearCita({
        servicioId: SRV_CORTE,
        profesionalId: PROF_PAOLA,
        inicio: '2026-12-06T09:00:00.000Z',
        cliente: { nombre: 'Cliente Panel Audit', telefono: '999 555 0178', correo: '' },
      });
      paso();
      await admin.panel.editarCita(citaPanel.id, { estado: 'ATENDIDA' });
      paso();
      await admin.panel.editarCita(citaPanel.id, { estado: 'NO_ASISTIO' });
      paso();
      await admin.panel.editarCita(citaPanel.id, { estado: 'CONFIRMADA' });
      paso();
      await admin.panel.editarCita(citaPanel.id, { notasInternas: 'Nota auditada' });

      // 9) CLIENTE_EDITADO.
      paso();
      await admin.panel.editarCliente(CLI_SOFIA, {
        nombre: 'Sofía Auditada',
        correo: 'sofia.audit@correo.example',
        notas: 'Actualizada',
      });

      // 10-11) BLOQUEO_CREADO y BLOQUEO_BORRADO (sin motivo para verificar asunto automático).
      paso();
      const bloqProf = await admin.panel.crearBloqueo({
        profesionalId: PROF_PAOLA,
        inicio: '2027-02-04T16:00:00.000Z',
        fin: '2027-02-04T18:00:00.000Z',
        motivo: '',
      });
      paso();
      await admin.panel.borrarBloqueo(bloqProf.id);

      // 12-13) SERVICIO_CREADO y SERVICIO_EDITADO.
      paso();
      const srvNuevo = await admin.admin.crearServicio({
        nombre: 'Masaje capilar',
        descripcion: 'Relajante',
        duracionMin: 30,
        precioCentavos: 25_000,
        activo: true,
        orden: 10,
      });
      paso();
      await admin.admin.editarServicio(srvNuevo.id, { ...srvNuevo, nombre: 'Masaje capilar deluxe' });

      // 14-15) PROFESIONAL_CREADO y PROFESIONAL_EDITADO.
      paso();
      const profNuevo = await admin.admin.crearProfesional({
        nombre: 'Elena Nueva',
        color: '#225588',
        activo: true,
        orden: 10,
        servicioIds: [srvNuevo.id],
        horarios: [{ diaSemana: 1, inicioMin: 600, finMin: 840 }],
      });
      paso();
      await admin.admin.editarProfesional(profNuevo.id, { ...profNuevo, nombre: 'Elena Editada' });

      // 16) NEGOCIO_EDITADO.
      paso();
      const neg = await admin.panel.negocio();
      await admin.admin.guardarNegocio({ ...neg, nombre: 'Flamboyán Auditado' });

      // 17-18) USUARIO_CREADO y USUARIO_EDITADO.
      paso();
      const usrNuevo = await admin.admin.crearUsuario({
        correo: 'audit.usr@flamboyan.example',
        nombre: 'Marco Nuevo',
        clave: 'clave-muy-secreta-999',
        rol: 'EMPLEADO',
        profesionalId: profNuevo.id,
      });
      paso();
      await admin.admin.editarUsuario(usrNuevo.id, { nombre: 'Marco Editado' });

      const auditoria = await admin.admin.auditoria();
      const esperado: { usuario: string | null; accion: Accion; asunto: string }[] = [
        { usuario: 'Renata Solís', accion: 'USUARIO_EDITADO', asunto: 'Marco Editado' },
        { usuario: 'Renata Solís', accion: 'USUARIO_CREADO', asunto: 'Marco Nuevo' },
        { usuario: 'Renata Solís', accion: 'NEGOCIO_EDITADO', asunto: 'Flamboyán Auditado' },
        { usuario: 'Renata Solís', accion: 'PROFESIONAL_EDITADO', asunto: 'Elena Editada' },
        { usuario: 'Renata Solís', accion: 'PROFESIONAL_CREADO', asunto: 'Elena Nueva' },
        { usuario: 'Renata Solís', accion: 'SERVICIO_EDITADO', asunto: 'Masaje capilar deluxe' },
        { usuario: 'Renata Solís', accion: 'SERVICIO_CREADO', asunto: 'Masaje capilar' },
        { usuario: 'Renata Solís', accion: 'BLOQUEO_BORRADO', asunto: 'bloqueo de Paola Canché' },
        { usuario: 'Renata Solís', accion: 'BLOQUEO_CREADO', asunto: 'bloqueo de Paola Canché' },
        { usuario: 'Renata Solís', accion: 'CLIENTE_EDITADO', asunto: 'Sofía Auditada' },
        { usuario: 'Renata Solís', accion: 'CITA_ANOTADA', asunto: `cita #${PRIMER_FOLIO_NUEVO + 1}` },
        { usuario: 'Renata Solís', accion: 'CITA_REABIERTA', asunto: `cita #${PRIMER_FOLIO_NUEVO + 1}` },
        { usuario: 'Renata Solís', accion: 'CITA_NO_ASISTIO', asunto: `cita #${PRIMER_FOLIO_NUEVO + 1}` },
        { usuario: 'Renata Solís', accion: 'CITA_ATENDIDA', asunto: `cita #${PRIMER_FOLIO_NUEVO + 1}` },
        { usuario: 'Renata Solís', accion: 'CITA_CREADA', asunto: `cita #${PRIMER_FOLIO_NUEVO + 1}` },
        { usuario: null, accion: 'CITA_CANCELADA', asunto: `cita #${PRIMER_FOLIO_NUEVO}` },
        { usuario: null, accion: 'CITA_REPROGRAMADA', asunto: `cita #${PRIMER_FOLIO_NUEVO}` },
        { usuario: null, accion: 'CITA_CREADA', asunto: `cita #${PRIMER_FOLIO_NUEVO}` },
      ];

      expect(auditoria.map(({ usuario, accion, asunto }) => ({ usuario, accion, asunto }))).toEqual(esperado);

      // Comprobamos que se cubrieron todas las acciones de ACCIONES.
      const accionesVistas = new Set(auditoria.map((a) => a.accion));
      for (const accion of ACCIONES) {
        expect(accionesVistas.has(accion)).toBe(true);
      }

      // Ningún dato sensible ni contraseña se filtra en la auditoría.
      const texto = JSON.stringify(auditoria);
      expect(texto).not.toContain('clave-muy-secreta-999');
      expect(texto).not.toContain('privado@correo.example');
      expect(texto).not.toContain('audit.usr@flamboyan.example');
      expect(texto).not.toContain('9995550179');
      expect(texto).not.toContain(resPub.token);
    });
  });
}

async function adminProfesionalConHorarioLunes(api: Api) {
  return api.admin.crearProfesional({
    nombre: 'Temporal Lunes',
    color: '#774422',
    activo: true,
    orden: 9,
    servicioIds: [SRV_MANICURE],
    horarios: [{ diaSemana: 1, inicioMin: 600, finMin: 720 }],
  });
}
