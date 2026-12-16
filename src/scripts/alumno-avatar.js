/* Foto de perfil del alumno (alumno.html → pestaña Ajustes, sección «Foto de perfil»).
 *
 * Subir una foto (botón, cámara sobre la foto o arrastrando la imagen) o quitarla. La imagen se recorta al centro y se
 * achica a 200×200 en el navegador y se guarda con PUT /api/auth/foto; quitarla usa DELETE /api/auth/foto (los mismos
 * endpoints del modal «Ajustes de cuenta», que el alumno ya no tiene).
 * Al guardar avisa con «steam:foto-actualizada» (detail.foto): ajustes.js repinta las barras y alumno.js, «Mi perfil». */

const API = '/api/auth';
const LADO = 200;
const FOTO_MAX_BYTES = 1024 * 1024;
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
const ESPERA_MS = 15000;
const $ = id => document.getElementById(id);
const token = () => { try { return localStorage.getItem('token') || ''; } catch (_) { return ''; } };

let fotoActual = window.__fotoPerfilAlumno ?? null;
let ocupado = false;

async function enviar(metodo, cuerpo) {
  const control = new AbortController();
  const t = setTimeout(() => control.abort(), ESPERA_MS);
  try {
    const cab = { Authorization: `Bearer ${token()}` };
    if (cuerpo !== undefined) cab['Content-Type'] = 'application/json';
    const res = await fetch(`${API}/foto`, { method: metodo, headers: cab, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: control.signal });
    const datos = await res.json().catch(() => ({}));
    return { ok: res.ok, datos };
  } finally { clearTimeout(t); }
}

function mensaje(texto, tipo) {
  const el = $('avMsg');
  if (!el) return;
  el.textContent = texto || '';
  el.className = 'aj-msg' + (tipo ? ' ' + tipo : '');
}

/** Pinta la foto (o las iniciales) en la sección y en la tarjeta «quién soy» del encabezado. */
function pintarFoto(estrena = false) {
  const iniciales = $('ajYoIniciales')?.dataset.iniciales || 'A';
  for (const el of [$('avVista'), $('ajYoIniciales')]) {
    if (!el) continue;
    if (fotoActual) {
      el.textContent = '';
      const img = document.createElement('img');
      img.alt = '';
      img.src = fotoActual;
      img.addEventListener('error', () => { img.remove(); el.textContent = iniciales; });
      el.appendChild(img);
    } else {
      el.textContent = iniciales;
    }
  }
  $('avVista')?.classList.toggle('sin-foto', !fotoActual);
  if (estrena) { const v = $('avVista'); v?.classList.remove('estrena'); void v?.offsetWidth; v?.classList.add('estrena'); }
  const quitar = $('avQuitar');
  if (quitar) quitar.disabled = ocupado || !fotoActual;
}

function bloquear(si) {
  ocupado = si;
  $('ajAvatar')?.classList.toggle('guardando', si);
  const quitar = $('avQuitar');
  if (quitar) quitar.disabled = si || !fotoActual;
}

function avisarFoto(foto) {
  fotoActual = foto;
  window.__fotoPerfilAlumno = foto;
  pintarFoto(true);
  window.dispatchEvent(new CustomEvent('steam:foto-actualizada', { detail: { foto } }));
}

/** Recorta al centro (cuadrado), achica a 200×200 y devuelve un data URL JPEG. */
async function achicar(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((resolver, rechazar) => {
      const i = new Image();
      i.onload = () => resolver(i);
      i.onerror = () => rechazar(new Error('imagen ilegible'));
      i.src = url;
    });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    if (!lado) throw new Error('imagen vacía');
    const lienzo = document.createElement('canvas');
    lienzo.width = LADO; lienzo.height = LADO;
    const c = lienzo.getContext('2d');
    c.fillStyle = '#ffffff';                                  // un PNG transparente no queda negro al pasar a JPEG
    c.fillRect(0, 0, LADO, LADO);
    c.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, LADO, LADO);
    return lienzo.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

async function subir(archivo) {
  if (!archivo || ocupado) return;
  if (!TIPOS_FOTO.includes(archivo.type)) return mensaje('Usa una imagen JPG, PNG o WebP.', 'error');
  if (archivo.size > FOTO_MAX_BYTES) return mensaje('La imagen pesa más de 1 MB. Elige una más ligera.', 'error');
  bloquear(true);
  mensaje('Subiendo…');
  try {
    const foto = await achicar(archivo);
    const { ok, datos } = await enviar('PUT', { foto_base64: foto });
    if (!ok) return mensaje(datos.error || 'No se pudo guardar la foto.', 'error');
    avisarFoto(foto);
    mensaje('Foto actualizada.', 'ok');
  } catch (_) {
    mensaje('No se pudo leer o subir la imagen. Revisa tu conexión e inténtalo de nuevo.', 'error');
  } finally { bloquear(false); }
}

async function quitar() {
  if (ocupado || !fotoActual) return;
  bloquear(true);
  mensaje('Quitando…');
  try {
    const { ok, datos } = await enviar('DELETE');
    if (!ok) return mensaje(datos.error || 'No se pudo quitar la foto.', 'error');
    avisarFoto(null);
    mensaje('Foto quitada. Se verán tus iniciales.', 'ok');
  } catch (_) {
    mensaje('No se pudo quitar. Revisa tu conexión e inténtalo de nuevo.', 'error');
  } finally { bloquear(false); }
}

if ($('ajAvatar')) {
  pintarFoto();
  $('avSubir').addEventListener('change', e => { const f = e.target.files?.[0]; e.target.value = ''; subir(f); });
  $('avQuitar').addEventListener('click', quitar);
  // Arrastrar y soltar sobre la zona o sobre la foto
  for (const zona of [$('avZona'), $('avVista')]) {
    zona.addEventListener('dragover', e => { e.preventDefault(); $('ajAvatar').classList.add('arrastrando'); });
    zona.addEventListener('dragleave', () => $('ajAvatar').classList.remove('arrastrando'));
    zona.addEventListener('drop', e => { e.preventDefault(); $('ajAvatar').classList.remove('arrastrando'); subir(e.dataTransfer?.files?.[0]); });
  }
  window.addEventListener('steam:ajustes-usuario', e => { fotoActual = e.detail?.foto || null; if (!ocupado) pintarFoto(); });
}
