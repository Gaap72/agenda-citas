import { USUARIOS_DEMO } from '@agenda/compartido';
import { describe, expect, it } from 'vitest';
import { ErrorApi } from '../api.ts';
import { MAX_AUDITORIA } from './estado.ts';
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

describe('API demo — sesión, panel y administración', () => {
  const ahoraBase = new Date('2027-01-06T15:00:00Z');
  const [adminDemo, empleadaDemo] = USUARIOS_DEMO;

  it('controla autenticación, credenciales inválidas y permisos por rol', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });

    expect(await api.sesion.actual()).toBeNull();
    expect((await esperarErrorApi(api.panel.negocio())).codigo).toBe('SIN_SESION');
    expect((await esperarErrorApi(api.admin.usuarios())).codigo).toBe('SIN_SESION');

    expect((await esperarErrorApi(api.sesion.entrar({ correo: adminDemo.correo, clave: 'incorrecta' }))).codigo).toBe(
      'CREDENCIALES',
    );

    const sesionEmp = await api.sesion.entrar({ correo: empleadaDemo.correo, clave: empleadaDemo.clave });
    expect(sesionEmp.rol).toBe('EMPLEADO');
    expect('clave' in sesionEmp).toBe(false);
    expect((await api.sesion.actual())?.correo).toBe(empleadaDemo.correo);

    // Un EMPLEADO no puede llamar nada de admin.
    expect((await esperarErrorApi(api.admin.usuarios())).codigo).toBe('SIN_PERMISO');
    expect((await esperarErrorApi(api.admin.auditoria())).codigo).toBe('SIN_PERMISO');

    await api.sesion.salir();
    expect(await api.sesion.actual()).toBeNull();
  });

  it('aísla a EMPLEADO a su propio profesional y devuelve NO_ENCONTRADO en lo ajeno', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    await api.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });

    const profesionales = await api.panel.profesionales();
    const servicios = await api.panel.servicios();
    const paola = profesionales[0]!;
    const ivan = profesionales[1]!;

    // Creamos cita y bloqueo para Iván, y cliente exclusivo de Iván.
    const citaIvan = await api.panel.crearCita({
      servicioId: servicios[0]!.id,
      profesionalId: ivan.id,
      inicio: '2027-02-01T10:00:00Z',
      cliente: { nombre: 'Cliente Exclusivo Iván', telefono: '999 555 0180', correo: '' },
    });
    const bloqueoIvan = await api.panel.crearBloqueo({
      profesionalId: ivan.id,
      inicio: '2027-02-02T10:00:00Z',
      fin: '2027-02-02T12:00:00Z',
      motivo: 'Curso externo',
    });
    const cierreGeneral = await api.panel.crearBloqueo({
      profesionalId: null,
      inicio: '2027-02-03T06:00:00Z',
      fin: '2027-02-04T06:00:00Z',
      motivo: 'Inventario',
    });

    // Ahora entra Paola (EMPLEADO).
    await api.sesion.entrar({ correo: empleadaDemo.correo, clave: empleadaDemo.clave });

    const prosVisibles = await api.panel.profesionales();
    expect(prosVisibles.map((p) => p.id)).toEqual([paola.id]);

    const agenda = await api.panel.agenda({ desde: '2027-02-01', hasta: '2027-02-04' });
    expect(agenda.citas.every((c) => c.profesional.id === paola.id)).toBe(true);
    expect(agenda.bloqueos.some((b) => b.id === bloqueoIvan.id)).toBe(false);
    expect(agenda.bloqueos.some((b) => b.id === cierreGeneral.id)).toBe(true);

    // Pedir agenda de otro profesional, editar cita ajena, crear cita ajena, ver/editar cliente ajeno -> NO_ENCONTRADO.
    expect((await esperarErrorApi(api.panel.agenda({ desde: '2027-02-01', hasta: '2027-02-02', profesionalId: ivan.id }))).codigo).toBe(
      'NO_ENCONTRADO',
    );
    expect((await esperarErrorApi(api.panel.editarCita(citaIvan.id, { notas: 'Intento' }))).codigo).toBe('NO_ENCONTRADO');
    expect(
      (
        await esperarErrorApi(
          api.panel.crearCita({
            servicioId: servicios[0]!.id,
            profesionalId: ivan.id,
            inicio: '2027-02-05T10:00:00Z',
            cliente: { nombre: 'Intento Ajeno', telefono: '999 555 0181', correo: '' },
          }),
        )
      ).codigo,
    ).toBe('NO_ENCONTRADO');

    const busquedaCliente = await api.panel.clientes({ buscar: 'Exclusivo', pagina: 1 });
    expect(busquedaCliente.clientes).toHaveLength(0);
    expect((await esperarErrorApi(api.panel.cliente(citaIvan.cliente.id))).codigo).toBe('NO_ENCONTRADO');
    expect(
      (await esperarErrorApi(api.panel.editarCliente(citaIvan.cliente.id, { nombre: 'Otro', notas: '' }))).codigo,
    ).toBe('NO_ENCONTRADO');

    // Bloqueo ajeno -> NO_ENCONTRADO; cierre general -> SIN_PERMISO.
    expect((await esperarErrorApi(api.panel.borrarBloqueo(bloqueoIvan.id))).codigo).toBe('NO_ENCONTRADO');
    expect((await esperarErrorApi(api.panel.borrarBloqueo(cierreGeneral.id))).codigo).toBe('SIN_PERMISO');
    expect(
      (
        await esperarErrorApi(
          api.panel.crearBloqueo({
            profesionalId: null,
            inicio: '2027-02-06T10:00:00Z',
            fin: '2027-02-06T12:00:00Z',
            motivo: 'Intento cierre',
          }),
        )
      ).codigo,
    ).toBe('SIN_PERMISO');

    // Sí puede crear y borrar su propio bloqueo.
    const bloqueoPropio = await api.panel.crearBloqueo({
      profesionalId: paola.id,
      inicio: '2027-02-06T10:00:00Z',
      fin: '2027-02-06T12:00:00Z',
      motivo: 'Consulta médica',
    });
    await api.panel.borrarBloqueo(bloqueoPropio.id);
  });

  it('aplica reglas del panel: fuera de horario/pasado, solapes, TRANSICIONES y bloqueos vs confirmadas', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    await api.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });
    const servicio = (await api.panel.servicios())[0]!; // 45 min
    const profesional = (await api.panel.profesionales())[0]!;

    // El panel puede agendar en el pasado y fuera de horario (domingo 03:00 local).
    const pasada = await api.panel.crearCita({
      servicioId: servicio.id,
      profesionalId: profesional.id,
      inicio: '2026-12-06T09:00:00Z',
      cliente: { nombre: 'Cita Pasada', telefono: '999 555 0182', correo: '' },
    });
    expect(pasada.origen).toBe('PANEL');

    // Una cita pasada sí se puede marcar ATENDIDA y luego corregir a NO_ASISTIO.
    const atendida = await api.panel.editarCita(pasada.id, { estado: 'ATENDIDA' });
    expect(atendida.estado).toBe('ATENDIDA');
    // De ATENDIDA no se puede pasar directo a CANCELADA.
    expect((await esperarErrorApi(api.panel.editarCita(pasada.id, { estado: 'CANCELADA' }))).codigo).toBe(
      'CAMBIO_NO_PERMITIDO',
    );
    const noAsistio = await api.panel.editarCita(pasada.id, { estado: 'NO_ASISTIO' });
    expect(noAsistio.estado).toBe('NO_ASISTIO');

    // Cita futura confirmada: no se puede marcar ATENDIDA ni NO_ASISTIO antes de empezar.
    const futura = await api.panel.crearCita({
      servicioId: servicio.id,
      profesionalId: profesional.id,
      inicio: '2027-02-10T18:00:00Z',
      cliente: { nombre: 'Cita Futura', telefono: '999 555 0183', correo: '' },
    });
    expect((await esperarErrorApi(api.panel.editarCita(futura.id, { estado: 'ATENDIDA' }))).codigo).toBe(
      'CAMBIO_NO_PERMITIDO',
    );
    expect((await esperarErrorApi(api.panel.editarCita(futura.id, { estado: 'NO_ASISTIO' }))).codigo).toBe(
      'CAMBIO_NO_PERMITIDO',
    );

    // No se puede crear otra cita encima ni un bloqueo encima de una confirmada.
    expect(
      (
        await esperarErrorApi(
          api.panel.crearCita({
            servicioId: servicio.id,
            profesionalId: profesional.id,
            inicio: '2027-02-10T18:30:00Z',
            cliente: { nombre: 'Encimada', telefono: '999 555 0184', correo: '' },
          }),
        )
      ).codigo,
    ).toBe('HUECO_OCUPADO');

    expect(
      (
        await esperarErrorApi(
          api.panel.crearBloqueo({
            profesionalId: profesional.id,
            inicio: '2027-02-10T18:15:00Z',
            fin: '2027-02-10T19:00:00Z',
            motivo: 'Pisa cita',
          }),
        )
      ).codigo,
    ).toBe('HUECO_OCUPADO');

    // Al cancelar la futura, no se puede reactivar, pero sí se puede crear un bloqueo encima.
    await api.panel.editarCita(futura.id, { estado: 'CANCELADA' });
    expect((await esperarErrorApi(api.panel.editarCita(futura.id, { estado: 'CONFIRMADA' }))).codigo).toBe(
      'CAMBIO_NO_PERMITIDO',
    );

    const bloqueo = await api.panel.crearBloqueo({
      profesionalId: profesional.id,
      inicio: '2027-02-10T18:00:00Z',
      fin: '2027-02-10T19:00:00Z',
      motivo: 'Mantenimiento',
    });

    // No se puede crear una cita encima de un bloqueo.
    expect(
      (
        await esperarErrorApi(
          api.panel.crearCita({
            servicioId: servicio.id,
            profesionalId: profesional.id,
            inicio: '2027-02-10T18:15:00Z',
            cliente: { nombre: 'Sobre Bloqueo', telefono: '999 555 0185', correo: '' },
          }),
        )
      ).codigo,
    ).toBe('HUECO_OCUPADO');

    await api.panel.borrarBloqueo(bloqueo.id);
  });

  it('protege al administrador propio/último, no devuelve contraseñas y limita auditoría a 200 entradas', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    const adminActual = await api.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });

    // No puede desactivarse ni quitarse el rol de ADMIN.
    expect((await esperarErrorApi(api.admin.editarUsuario(adminActual.id, { activo: false }))).codigo).toBe(
      'CAMBIO_NO_PERMITIDO',
    );
    expect((await esperarErrorApi(api.admin.editarUsuario(adminActual.id, { rol: 'EMPLEADO' }))).codigo).toBe(
      'CAMBIO_NO_PERMITIDO',
    );

    // Crear segundo admin, iniciar sesión con su clave y verificar que nunca se devuelve la clave.
    const segundoAdmin = await api.admin.crearUsuario({
      correo: 'segundo@flamboyan.example',
      nombre: 'Carlos Demo',
      clave: 'clave-super-segura-2026',
      rol: 'ADMIN',
      profesionalId: null,
    });
    expect('clave' in segundoAdmin).toBe(false);

    // Correo duplicado -> YA_EXISTE.
    expect(
      (
        await esperarErrorApi(
          api.admin.crearUsuario({
            correo: 'SEGUNDO@flamboyan.example',
            nombre: 'Duplicado',
            clave: 'otra-clave-segura-2026',
            rol: 'EMPLEADO',
            profesionalId: null,
          }),
        )
      ).codigo,
    ).toBe('YA_EXISTE');

    // El nuevo usuario puede entrar con su clave, y desactivar al primero (queda él activo).
    const sesionSegundo = await api.sesion.entrar({
      correo: 'segundo@flamboyan.example',
      clave: 'clave-super-segura-2026',
    });
    expect(sesionSegundo.id).toBe(segundoAdmin.id);
    await api.admin.editarUsuario(adminActual.id, { activo: false });

    // Ya inactivo, el primero no puede entrar, y el segundo no puede desactivarse.
    expect((await esperarErrorApi(api.admin.editarUsuario(segundoAdmin.id, { activo: false }))).codigo).toBe(
      'CAMBIO_NO_PERMITIDO',
    );
    const usuarios = await api.admin.usuarios();
    for (const u of usuarios) {
      expect('clave' in u).toBe(false);
    }

    // Genera más de MAX_AUDITORIA mutaciones y verifica que se conservan solo las 200 últimas.
    const negocio = await api.panel.negocio();
    for (let i = 0; i < MAX_AUDITORIA + 15; i += 1) {
      await api.admin.guardarNegocio({ ...negocio, nombre: `Estética ${i}` });
    }
    const auditoria = await api.admin.auditoria();
    expect(auditoria).toHaveLength(MAX_AUDITORIA);
    expect(auditoria[0]!.detalle.nombre).toBe(`Estética ${MAX_AUDITORIA + 14}`);
    // Ninguna entrada de auditoría expone contraseñas.
    expect(JSON.stringify(auditoria)).not.toContain('clave-super-segura-2026');

    // Comprobar que el correo del usuario desactivado ya no permite iniciar sesión.
    await api.sesion.salir();
    expect((await esperarErrorApi(api.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave }))).codigo).toBe(
      'CREDENCIALES',
    );
  });

  it('permite crear servicios y profesionales y rechaza asignar un profesional ya vinculado a otro usuario', async () => {
    const api = crearApiDemo({ almacen: crearAlmacenMemoria(), ahora: () => ahoraBase, retardoMs: 0 });
    await api.sesion.entrar({ correo: adminDemo.correo, clave: adminDemo.clave });

    const servicio = await api.admin.crearServicio({
      nombre: 'Tratamiento capilar',
      descripcion: 'Hidratación profunda.',
      duracionMin: 40,
      precioCentavos: 38_000,
      activo: true,
      orden: 10,
    });
    const profesional = await api.admin.crearProfesional({
      nombre: 'Elena Demo',
      color: '#336699',
      activo: true,
      orden: 10,
      servicioIds: [servicio.id],
      horarios: [{ diaSemana: 1, inicioMin: 600, finMin: 900 }],
    });
    expect(profesional.servicioIds).toEqual([servicio.id]);

    // Paola ya está ligada al usuario empleadaDemo -> EN_USO.
    const paolaId = (await api.panel.profesionales())[0]!.id;
    expect(
      (
        await esperarErrorApi(
          api.admin.crearUsuario({
            correo: 'duplicado-prof@flamboyan.example',
            nombre: 'Otro Usuario',
            clave: 'clave-larga-segura-2026',
            rol: 'EMPLEADO',
            profesionalId: paolaId,
          }),
        )
      ).codigo,
    ).toBe('EN_USO');
  });
});
