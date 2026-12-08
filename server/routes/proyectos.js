import { Router } from 'express';
import { query } from '../db.js';
import { verifyToken } from '../middleware/auth.js';
import { buscarImagen, versionImagen, idValido } from '../imagenesProyectos.js';

const router = Router();

// Portada del proyecto. Sin token a propósito: un <img> no puede mandar el encabezado Authorization
// y la imagen no es información privada. Solo sirve archivos de server/uploads/proyectos/<id>.*
router.get('/proyectos/:id/imagen', (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).end();
  const img = buscarImagen(req.params.id);
  if (!img) return res.status(404).end();
  res.set({ 'Content-Type': img.tipo, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400' });
  res.sendFile(img.archivo);
});

// Endpoint para que cualquier usuario autenticado vea los proyectos activos
router.get('/proyectos', verifyToken, async (req, res) => {
  try {
    const result = await query(
      `SELECT id, nombre, descripcion, url_simulador 
       FROM proyectos 
       WHERE activo = true
       ORDER BY id ASC`
    );
    res.json({ proyectos: result.rows.map(p => ({ ...p, imagen_v: versionImagen(p.id) })) });
  } catch (err) {
    console.error('Error listando proyectos activos:', err);
    res.status(500).json({ error: 'Error obteniendo proyectos' });
  }
});

export default router;
