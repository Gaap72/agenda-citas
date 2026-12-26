import { esquemaCrearUsuario, esquemaEditarUsuario } from '@agenda/compartido';
import { Router } from 'express';
import type { Bd } from '../../bd.ts';
import { obtenerUsuarioActual, requiereAdmin } from '../../middlewares/autenticacion.ts';
import { validarCuerpo, validarUuid } from '../../middlewares/validar.ts';
import type { Reloj } from '../../tipos.ts';
import { crearServicioUsuarios } from './servicio.ts';

export function crearRutasUsuarios(prisma: Bd, reloj: Reloj): Router {
  const router = Router();
  const servicio = crearServicioUsuarios(prisma, reloj);

  router.use(requiereAdmin);

  router.get('/', async (_req, res) => {
    res.json(await servicio.listar());
  });

  router.post('/', async (req, res) => {
    const actor = obtenerUsuarioActual(res);
    const datos = validarCuerpo(esquemaCrearUsuario, req.body);
    res.status(201).json(await servicio.crear(actor, datos));
  });

  router.patch('/:id', async (req, res) => {
    const actor = obtenerUsuarioActual(res);
    const id = validarUuid(req.params.id);
    const cambios = validarCuerpo(esquemaEditarUsuario, req.body);
    res.json(await servicio.editar(actor, id, cambios));
  });

  return router;
}
