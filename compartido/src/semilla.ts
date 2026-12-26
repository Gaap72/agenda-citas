// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/agenda-citas · gaap72-fp-ab5e065315
/**
 * Datos de ejemplo de un negocio FICTICIO, iguales para la base de datos y para la demo del navegador.
 * Las fechas son relativas a «ahora», para que la agenda nunca se vea vacía o vieja, y el azar lleva
 * semilla fija, para que siempre salga lo mismo. Los teléfonos 555-01xx no existen.
 */
import type { EstadoCita, NegocioCompleto, ProfesionalPanel, Rol, ServicioPanel } from './contrato.ts';
import { fechaEnZona, instanteLocal, sumarDias } from './fechas.ts';
import { calcularHuecos } from './huecos.ts';
import type { Intervalo } from './huecos.ts';

export interface SemillaCliente { id: string; nombre: string; telefono: string; correo: string | null; notas: string }
export interface SemillaCita {
  id: string; clienteId: string; nombreReserva: string; profesionalId: string; servicioId: string; inicio: Date; fin: Date;
  precioCentavos: number; estado: EstadoCita; origen: 'WEB' | 'PANEL'; notas: string; creadaEn: Date;
}
export interface SemillaBloqueo { id: string; profesionalId: string | null; inicio: Date; fin: Date; motivo: string }
export interface SemillaUsuario { id: string; correo: string; nombre: string; clave: string; rol: Rol; profesionalId: string | null }
export interface Semilla {
  negocio: NegocioCompleto; servicios: ServicioPanel[]; profesionales: ProfesionalPanel[]; clientes: SemillaCliente[];
  citas: SemillaCita[]; bloqueos: SemillaBloqueo[]; usuarios: SemillaUsuario[];
}

const idFijo = (grupo: number, n: number) => `${String(grupo).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Mulberry32: pequeño y reproducible. No sirve para nada de seguridad. */
function azarConSemilla(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Solo para la demo: son públicas a propósito y nunca deben usarse en un negocio real. */
export const USUARIOS_DEMO = [
  { correo: 'admin@flamboyan.example', clave: 'demo-admin-2026', nombre: 'Renata Solís', rol: 'ADMIN' },
  { correo: 'paola@flamboyan.example', clave: 'demo-paola-2026', nombre: 'Paola Canché', rol: 'EMPLEADO' },
] as const;

export function crearSemilla(ahora: Date): Semilla {
  const azar = azarConSemilla(20_261_226);
  const elegir = <T>(lista: readonly T[]): T => lista[Math.floor(azar() * lista.length)]!;

  const negocio: NegocioCompleto = {
    nombre: 'Estética Flamboyán', direccion: 'Calle 00 #000, Col. Ejemplo, Mérida, Yucatán', telefono: '+529995550100',
    zonaHoraria: 'America/Merida', intervaloMin: 15, antelacionMinimaMin: 60, diasMaximos: 30, horasCancelacion: 3,
  };

  const servicios: ServicioPanel[] = (
    [
      ['Corte de cabello', 'Lavado, corte y peinado sencillo.', 45, 28_000],
      ['Tinte completo', 'Color en todo el cabello, con lavado y secado.', 120, 95_000],
      ['Peinado para evento', 'Recogido u ondas, con fijación.', 60, 45_000],
      ['Manicure', 'Limado, cutícula y esmalte.', 40, 22_000],
      ['Pedicure spa', 'Exfoliación, masaje y esmalte.', 60, 35_000],
      ['Corte y barba', 'Corte, perfilado de barba y toalla caliente.', 50, 30_000],
    ] as const
  ).map(([nombre, descripcion, duracionMin, precioCentavos], i) => ({
    id: idFijo(1, i + 1), nombre, descripcion, duracionMin, precioCentavos, activo: true, orden: i,
  }));
  const s = (n: number) => servicios[n - 1]!.id;

  const semana = (dias: number[], ...tramos: [number, number][]) =>
    dias.flatMap((diaSemana) => tramos.map(([inicioMin, finMin]) => ({ diaSemana, inicioMin, finMin })));
  const profesionales: ProfesionalPanel[] = [
    { id: idFijo(2, 1), nombre: 'Paola Canché', color: '#b03a6b', activo: true, orden: 0, servicioIds: [s(1), s(2), s(3)],
      horarios: [...semana([2, 3, 4, 5], [600, 840], [960, 1200]), ...semana([6], [540, 900])] },
    { id: idFijo(2, 2), nombre: 'Iván Pech', color: '#1f6f8b', activo: true, orden: 1, servicioIds: [s(1), s(6)],
      horarios: [...semana([1, 2, 3, 4, 5], [600, 1080]), ...semana([6], [540, 900])] },
    { id: idFijo(2, 3), nombre: 'Lucía Uc', color: '#5b7f2a', activo: true, orden: 2, servicioIds: [s(4), s(5)],
      horarios: [...semana([1, 3, 4, 5], [660, 1140]), ...semana([6], [540, 900])] },
  ];

  const nombres = [
    'Sofía Ejemplo', 'Diego Muestra', 'Valeria Prueba', 'Andrés Demo', 'Camila Ficticia', 'Mateo Ejemplar', 'Regina Muestra', 'Emilio Prueba',
    'Daniela Demo', 'Tomás Ejemplo', 'Natalia Ficticia', 'Bruno Muestra', 'Elena Prueba', 'Marco Demo', 'Julieta Ejemplo', 'Óscar Ficticio',
  ];
  const clientes: SemillaCliente[] = nombres.map((nombre, i) => ({
    id: idFijo(3, i + 1), nombre, telefono: `+5299955501${String(i + 1).padStart(2, '0')}`,
    correo: i % 3 === 0 ? `cliente${i + 1}@correo.example` : null, notas: i === 0 ? 'Prefiere citas por la tarde.' : '',
  }));

  const hoy = fechaEnZona(ahora, negocio.zonaHoraria);
  const cierre = sumarDias(hoy, 12);
  const descanso = sumarDias(hoy, 3);
  const local = (fecha: string, min: number) => instanteLocal(fecha, min, negocio.zonaHoraria)!;
  const bloqueos: SemillaBloqueo[] = [
    { id: idFijo(5, 1), profesionalId: null, inicio: local(cierre, 0), fin: local(cierre, 1440), motivo: 'Cerrado por mantenimiento' },
    { id: idFijo(5, 2), profesionalId: profesionales[1]!.id, inicio: local(descanso, 780), fin: local(descanso, 900), motivo: 'Trámite personal' },
  ];

  const citas: SemillaCita[] = [];
  const ocupado = new Map<string, Intervalo[]>(
    profesionales.map((p) => [p.id, bloqueos.filter((b) => b.profesionalId === p.id).map(({ inicio, fin }) => ({ inicio, fin }))]),
  );
  const cierres = bloqueos.filter((b) => b.profesionalId === null);
  for (let d = -21; d <= 14; d += 1) {
    const fecha = sumarDias(hoy, d);
    // Más llena la semana en curso; menos hacia adelante, como en un negocio real.
    const intentos = d <= 1 ? 5 : d <= 7 ? 3 : 1;
    for (const profesional of profesionales) {
      for (let k = 0; k < intentos; k += 1) {
        const servicioId = elegir(profesional.servicioIds);
        const servicio = servicios.find((x) => x.id === servicioId)!;
        const huecos = calcularHuecos({
          // El reloj se coloca al empezar ese día para poder llenar también el pasado.
          ahora: local(fecha, 0), zona: negocio.zonaHoraria, desde: fecha, dias: 1, duracionMin: servicio.duracionMin, intervaloMin: 30,
          antelacionMinimaMin: 0, diasMaximos: 1, cierres, profesionales: [{ id: profesional.id, horarios: profesional.horarios, ocupado: ocupado.get(profesional.id)! }],
        })[0]!.huecos;
        if (!huecos.length) continue;
        const inicio = elegir(huecos).inicio;
        const fin = new Date(inicio.getTime() + servicio.duracionMin * 60_000);
        const suerte = azar();
        const pasada = fin <= ahora;
        const estado: EstadoCita = suerte < 0.08 ? 'CANCELADA' : pasada ? (suerte < 0.17 ? 'NO_ASISTIO' : 'ATENDIDA') : 'CONFIRMADA';
        if (estado !== 'CANCELADA') ocupado.get(profesional.id)!.push({ inicio, fin });
        const creada = new Date(inicio.getTime() - (1 + Math.floor(azar() * 6)) * 86_400_000);
        const cliente = elegir(clientes);
        citas.push({
          id: idFijo(4, citas.length + 1), clienteId: cliente.id, nombreReserva: cliente.nombre, profesionalId: profesional.id, servicioId: servicio.id, inicio, fin,
          precioCentavos: servicio.precioCentavos, estado, origen: azar() < 0.65 ? 'WEB' : 'PANEL', notas: '',
          creadaEn: creada < ahora ? creada : new Date(ahora.getTime() - 3_600_000),
        });
      }
    }
  }

  const usuarios: SemillaUsuario[] = USUARIOS_DEMO.map((u, i) => ({
    id: idFijo(6, i + 1), ...u, profesionalId: u.rol === 'EMPLEADO' ? profesionales[0]!.id : null,
  }));
  return { negocio, servicios, profesionales, clientes, citas, bloqueos, usuarios };
}
