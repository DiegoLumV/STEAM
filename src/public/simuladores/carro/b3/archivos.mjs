// b3/archivos.mjs — lectura de archivos locales (modelos, listas, audio) sin llamadas de red propias.
// Restriccion del curso: los activos se cargan con las utilidades de Babylon.js (Tools.LoadFile / SceneLoader) y rutas relativas locales.
// `lector` es reemplazable (las pruebas de Node lo sustituyen porque alli no existe Babylon).
const BJS = () => { const b = globalThis.BABYLON; if (!b) throw new Error('Babylon.js no esta cargado (CDN)'); return b; };

/** Decodifica un data: URI (base64 o texto) a ArrayBuffer, sin red. */
export function decodificarDataUri(uri) {
  const i = uri.indexOf(','), meta = uri.slice(5, i), datos = uri.slice(i + 1);
  if (/;base64/i.test(meta)) { const bin = atob(datos), n = bin.length, u = new Uint8Array(n); for (let k = 0; k < n; k++) u[k] = bin.charCodeAt(k); return u.buffer; }
  const t = decodeURIComponent(datos), u = new TextEncoder().encode(t); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
}

function cargar(url, binario, onProgress) {
  const B = BJS();
  return new Promise((ok, mal) => {
    B.Tools.LoadFile(url, (d) => ok(d), onProgress ? (ev) => { if (ev && ev.lengthComputable && ev.total) onProgress(Math.min(1, ev.loaded / ev.total)); } : undefined, undefined, binario, (req, ex) => mal(ex || new Error('No se pudo leer ' + url + (req && req.status ? ' (HTTP ' + req.status + ')' : ''))));
  });
}

export const lector = {
  async binario(url, onProgress) { if (/^data:/i.test(url)) return decodificarDataUri(url); return cargar(url, true, onProgress); },
  async texto(url) { if (/^data:/i.test(url)) return new TextDecoder().decode(decodificarDataUri(url)); return cargar(url, false); }
};
export const leerBinario = (url, onProgress) => lector.binario(url, onProgress);
export const leerTexto = (url) => lector.texto(url);
export const leerJSON = async (url) => JSON.parse(await lector.texto(url));

/** Entrega un archivo al usuario (descarga) sin red: Blob + enlace con atributo download. */
export function descargarArchivo(nombre, contenido, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([contenido], { type: mime }), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = nombre; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); return nombre;
}
/** Lee un archivo elegido por el usuario (input type=file) como texto. */
export const leerArchivoUsuario = (file) => (file && file.text ? file.text() : Promise.reject(new Error('sin archivo')));
