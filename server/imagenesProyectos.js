// Imagen de portada de cada proyecto, guardada como archivo (sin columnas nuevas en la base de datos):
//   server/uploads/proyectos/<id>.<jpg|png|webp>
// - Subir/quitar: PUT/DELETE /api/admin/proyectos/:id/imagen (solo admin, routes/admin.js).
// - Ver: GET /api/proyectos/:id/imagen (pública para poder usarla en <img>, routes/proyectos.js).
// - Los listados de proyectos agregan "imagen_v" (marca de versión para refrescar la caché) o null.
// Validación: el tipo se decide por los primeros bytes del archivo (no por lo que diga el navegador)
// y el tamaño máximo es TAM_MAXIMO.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CARPETA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'uploads', 'proyectos');
export const TAM_MAXIMO = 3 * 1024 * 1024;   // 3 MB (el panel ya reduce la imagen antes de subirla)
const EXTENSIONES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TIPOS_POR_EXT = Object.fromEntries(Object.entries(EXTENSIONES).map(([t, e]) => [e, t]));

// Id válido: entero positivo razonable (evita rutas raras como "../")
export const idValido = (v) => /^[1-9]\d{0,9}$/.test(String(v ?? ''));

// Tipo real según la firma del archivo
export function detectarTipo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Archivo actual del proyecto (o null)
export function buscarImagen(id) {
  if (!idValido(id)) return null;
  for (const ext of Object.values(EXTENSIONES)) {
    const archivo = path.join(CARPETA, `${id}.${ext}`);
    try {
      const st = fs.statSync(archivo);
      if (st.isFile()) return { archivo, tipo: TIPOS_POR_EXT[ext], version: Math.floor(st.mtimeMs) };
    } catch { /* no existe con esta extensión */ }
  }
  return null;
}

export const versionImagen = (id) => buscarImagen(id)?.version ?? null;

export function borrarImagen(id) {
  if (!idValido(id)) return false;
  let borro = false;
  for (const ext of Object.values(EXTENSIONES)) {
    try { fs.unlinkSync(path.join(CARPETA, `${id}.${ext}`)); borro = true; } catch { /* no existía */ }
  }
  return borro;
}

// Guarda la imagen ya validada; reemplaza la anterior aunque tenga otra extensión.
// Escribe primero a un temporal y luego renombra (no deja archivos a medias).
export function guardarImagen(id, buf) {
  const tipo = detectarTipo(buf);
  if (!idValido(id)) throw Object.assign(new Error('Proyecto inválido'), { status: 400 });
  if (!tipo) throw Object.assign(new Error('Formato no permitido: usa JPG, PNG o WEBP'), { status: 415 });
  if (buf.length > TAM_MAXIMO) throw Object.assign(new Error('La imagen pesa más de 3 MB'), { status: 413 });
  fs.mkdirSync(CARPETA, { recursive: true });
  const destino = path.join(CARPETA, `${id}.${EXTENSIONES[tipo]}`);
  const temporal = `${destino}.${process.pid}.tmp`;
  fs.writeFileSync(temporal, buf);
  borrarImagen(id);
  fs.renameSync(temporal, destino);
  return { tipo, version: versionImagen(id) };
}
