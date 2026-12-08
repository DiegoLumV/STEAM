// server/routes/presencia.js
// Quién está conectado ahora, en tiempo real, para el panel del admin.
// Cada página abierta (scripts/presencia.js) avisa cada 15 s; al cerrarla avisa que se fue.
// Se guarda EN MEMORIA (no en la BD): no necesita tablas ni columnas nuevas. Si el servidor se reinicia,
// la lista se vacía y se vuelve a llenar sola en 15 s, con el siguiente aviso de cada página.
import { Router } from 'express';
import { verifyToken, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(verifyToken);

/** Pasado este tiempo sin aviso, la persona ya no cuenta como "en línea" (aviso cada 15 s + margen). */
const VIGENCIA_MS = 40_000;

// usuarioId → Map(pestañaId → último aviso). Una persona sigue en línea mientras le quede alguna pestaña abierta.
const conectados = new Map();

const pestanaValida = (p) => typeof p === 'string' && /^[\w-]{8,64}$/.test(p);

function limpiarVencidos(ahora = Date.now()) {
  for (const [usuarioId, pestanas] of conectados) {
    for (const [pestana, visto] of pestanas) {
      if (ahora - visto > VIGENCIA_MS) pestanas.delete(pestana);
    }
    if (!pestanas.size) conectados.delete(usuarioId);
  }
}

/* POST /api/presencia  { pestana } — "sigo aquí" (cada 15 s) */
router.post('/', (req, res) => {
  const { pestana } = req.body || {};
  if (!pestanaValida(pestana)) return res.sendStatus(400);
  const usuarioId = Number(req.user.id);
  if (!conectados.has(usuarioId)) conectados.set(usuarioId, new Map());
  const pestanas = conectados.get(usuarioId);
  if (pestanas.size >= 20 && !pestanas.has(pestana)) return res.sendStatus(204); // tope por si una página se recarga en bucle
  pestanas.set(pestana, Date.now());
  res.sendStatus(204);
});

/* POST /api/presencia/salir  { pestana } — se cerró o se recargó esa pestaña */
router.post('/salir', (req, res) => {
  const { pestana } = req.body || {};
  const pestanas = conectados.get(Number(req.user.id));
  if (pestanas && pestanaValida(pestana)) {
    pestanas.delete(pestana);
    if (!pestanas.size) conectados.delete(Number(req.user.id));
  }
  res.sendStatus(204);
});

/* GET /api/presencia/admin — ids de quienes están en línea (solo admin) */
router.get('/admin', requireRole('admin'), (req, res) => {
  limpiarVencidos();
  res.json({ en_linea: [...conectados.keys()] });
});

export default router;
