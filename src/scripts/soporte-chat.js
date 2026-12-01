// Soporte técnico · piezas compartidas por el widget (scripts/soporte.js) y la pestaña del admin
// (scripts/soporte-admin.js): llamadas a /api/soporte, conexión en tiempo real y el chat de un reporte.
// Todo el texto de usuarios se pinta con textContent (nunca innerHTML con datos). Estilos: Css/soporte.css.

export const CATEGORIAS = {
  acceso: { texto: 'Cuenta e inicio de sesión', icono: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3' },
  simulador: { texto: 'Simulador 3D', icono: 'M21 16V8l-9-5-9 5v8l9 5 9-5zM3.3 7 12 12l8.7-5M12 22V12' },
  lecciones: { texto: 'Lecciones y avance', icono: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' },
  entregas: { texto: 'Entregas y calificaciones', icono: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  sugerencia: { texto: 'Sugerencia', icono: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z' },
  otro: { texto: 'Otro', icono: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01' },
};
export const ESTADOS = { pendiente: 'Pendiente', revisado: 'En revisión', resuelto: 'Resuelto' };
export const LIMITES = { DESC_MIN: 10, DESC_MAX: 2000, MSG_MAX: 1000, ARCHIVO_MAX: 20 * 1024 * 1024, VIDEO_MAX: 25 * 1024 * 1024 };
const VIDEOS_OK = ['video/mp4', 'video/webm', 'video/quicktime'];
export const TIPOS_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', ...VIDEOS_OK];
export const esVideo = (tipo) => VIDEOS_OK.includes(tipo);

/* ───────── Utilidades ───────── */
export function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
}
export function svg(d, clase = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  if (clase) s.setAttribute('class', clase);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}
export const ICONOS = {
  enviar: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  clip: 'm21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5',
  cerrar: 'M18 6 6 18M6 6l12 12',
  atras: 'm15 18-6-6 6-6',
  pdf: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15h6M9 18h4',
  check: 'M20 6 9 17l-5-5',
  dobleCheck: 'M18 7 7.5 17.5 3 13M22 7l-10.5 10.5L10 16',
  salvavidas: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.9 4.9l4.3 4.3M14.8 14.8l4.3 4.3M14.8 9.2l4.3-4.3M4.9 19.1l4.3-4.3',
  video: 'm22 8-6 4 6 4V8zM2 6h14v12H2z',
  play: 'M7 4v16l13-8z',
  descargar: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
};

export const token = () => localStorage.getItem('token') || '';

/** Llamada a la API con el token. Lanza Error con .status y el mensaje del servidor. */
export async function api(ruta, { method = 'GET', json, body, headers = {}, signal } = {}) {
  const r = await fetch(`/api/soporte${ruta}`, {
    method,
    signal: signal || AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${token()}`, ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: json ? JSON.stringify(json) : body,
  });
  if (r.status === 401) { location.replace('index.html'); throw Object.assign(new Error('Tu sesión venció'), { status: 401 }); }
  const datos = r.headers.get('content-type')?.includes('json') ? await r.json().catch(() => ({})) : null;
  if (!r.ok) {
    const msg = datos?.error || (r.status === 404 ? 'El servidor no reconoce el soporte técnico; reinicia el backend (npm run server).' : `Error ${r.status}`);
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return datos;
}

export function fechaCorta(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const seg = (Date.now() - d.getTime()) / 1000;
  if (seg < 60) return 'ahora';
  if (seg < 3600) return `hace ${Math.floor(seg / 60)} min`;
  const hoy = new Date();
  if (d.toDateString() === hoy.toDateString()) return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  const ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === ayer.toDateString()) return 'ayer';
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}
const hora = (iso) => new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
function dia(iso) {
  const d = new Date(iso);
  const hoy = new Date();
  if (d.toDateString() === hoy.toDateString()) return 'Hoy';
  const ayer = new Date(hoy); ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
}
export const duracion = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const peso = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const iniciales = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
const COLORES = ['#2e915f', '#3a70db', '#d45945', '#814eb8', '#c29540', '#1f7a8c', '#b5487a', '#5c7a2e'];
export const colorDe = (s) => COLORES[[...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORES.length];

export function chipEstado(estado) {
  const c = el('span', `sp-estado ${estado}`, ESTADOS[estado] || estado);
  return c;
}

/** Valida un archivo antes de subirlo; devuelve el mensaje de error o '' */
export function errorArchivo(f) {
  if (!f) return 'No se eligió ningún archivo';
  if (!TIPOS_OK.includes(f.type)) return 'Solo fotos (JPG, PNG, WEBP, GIF), PDF o videos (MP4, WEBM, MOV)';
  if (!f.size) return 'El archivo está vacío';
  if (esVideo(f.type) && f.size > LIMITES.VIDEO_MAX) return `El video pesa ${peso(f.size)}; el máximo es 25 MB. Grábalo más corto o en menor calidad.`;
  if (!esVideo(f.type) && f.size > LIMITES.ARCHIVO_MAX) return `Pesa ${peso(f.size)}; el máximo para fotos y PDF es 20 MB`;
  return '';
}

/** Sube un adjunto (con texto opcional) al reporte. alProgreso(0–100) informa el avance (útil con videos). */
export function subirAdjunto(base, ticketId, archivo, textoOpcional = '', alProgreso = () => {}) {
  return new Promise((resolver, rechazar) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/soporte${base}/${ticketId}/adjunto`);
    x.timeout = 5 * 60 * 1000;
    x.setRequestHeader('Authorization', `Bearer ${token()}`);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.setRequestHeader('X-Nombre', encodeURIComponent(archivo.name || 'archivo'));
    x.setRequestHeader('X-Texto', encodeURIComponent(textoOpcional));
    x.upload.onprogress = (e) => { if (e.lengthComputable) alProgreso(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => {
      if (x.status === 401) { location.replace('index.html'); return rechazar(new Error('Tu sesión venció')); }
      let datos = null;
      try { datos = JSON.parse(x.responseText); } catch { /* sin JSON */ }
      if (x.status >= 200 && x.status < 300 && datos) resolver(datos);
      else rechazar(Object.assign(new Error(datos?.error || (x.status === 404 ? 'El servidor no reconoce el soporte técnico; reinicia el backend (npm run server).' : `Error ${x.status}`)), { status: x.status }));
    };
    x.onerror = () => rechazar(new Error('Se cortó la conexión al subir el archivo'));
    x.ontimeout = () => rechazar(new Error('La subida tardó demasiado. Revisa tu conexión e inténtalo de nuevo.'));
    x.send(archivo);
  });
}

/* ───────── Tiempo real ─────────
   Lee /api/soporte/stream con fetch (para mandar el token). Se reconecta solo, con espera creciente. */
export function conectarTiempoReal(alEvento) {
  let vivo = true;
  let ctrl = null;
  let espera = 2000;
  async function abrir() {
    if (!vivo) return;
    ctrl = new AbortController();
    try {
      const r = await fetch('/api/soporte/stream', { headers: { Authorization: `Bearer ${token()}` }, signal: ctrl.signal });
      if (r.status === 401 || r.status === 403) { vivo = false; alEvento('desconectado'); return; }
      if (!r.ok || !r.body) throw new Error('sin stream');
      espera = 2000;
      alEvento('conectado');
      const lector = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let corte;
        while ((corte = buf.indexOf('\n\n')) >= 0) {
          const bloque = buf.slice(0, corte);
          buf = buf.slice(corte + 2);
          let evento = 'message';
          let datos = '';
          bloque.split('\n').forEach((l) => {
            if (l.startsWith('event:')) evento = l.slice(6).trim();
            else if (l.startsWith('data:')) datos += l.slice(5).trim();
          });
          if (!datos) continue;
          try { alEvento(evento, JSON.parse(datos)); } catch { /* aviso mal formado */ }
        }
      }
    } catch { /* se cortó: se reintenta */ }
    if (!vivo) return;
    alEvento('desconectado');
    setTimeout(abrir, espera);
    espera = Math.min(espera * 2, 30000);
  }
  abrir();
  // Al volver a la pestaña tras mucho tiempo, reconecta enseguida
  const alVolver = () => { if (!document.hidden && vivo) { espera = 2000; } };
  document.addEventListener('visibilitychange', alVolver);
  return () => { vivo = false; ctrl?.abort(); document.removeEventListener('visibilitychange', alVolver); };
}

/* ───────── Chat de un reporte ─────────
   lado: 'usuario' | 'admin'. Construye dentro de "raiz": mensajes, "escribiendo…" y la caja para escribir. */
export class ChatSoporte {
  constructor(raiz, { lado, alEnviar, alError, pintarCerrado }) {
    this.lado = lado;
    this.base = lado === 'admin' ? '/admin/tickets' : '/tickets';
    this.alEnviar = alEnviar || (() => {});
    this.alError = alError || (() => {});
    this.ticket = null;
    this.mensajes = [];
    this.urls = new Map(); // mensajeId → objectURL
    this.adjunto = null;
    this.ultimoAviso = 0;

    raiz.classList.add('sc-chat');
    this.lista = el('div', 'sc-mensajes');
    this.lista.setAttribute('role', 'log');
    this.lista.setAttribute('aria-live', 'polite');
    this.escribe = el('div', 'sc-escribiendo');
    this.escribe.hidden = true;
    this.escribe.append(el('span', 'sc-puntos'), el('span', null, lado === 'admin' ? 'El usuario está escribiendo…' : 'Soporte está escribiendo…'));
    this.escribe.firstChild.append(el('i'), el('i'), el('i'));

    // Caja para escribir
    this.form = el('form', 'sc-caja');
    this.previa = el('div', 'sc-previa');
    this.previa.hidden = true;
    this.archivoInput = el('input');
    Object.assign(this.archivoInput, { type: 'file', accept: TIPOS_OK.join(','), hidden: true });
    const clip = el('button', 'sc-boton-clip');
    clip.type = 'button';
    clip.title = 'Adjuntar foto o PDF (20 MB) o video (25 MB)';
    clip.setAttribute('aria-label', 'Adjuntar foto, PDF o video');
    clip.append(svg(ICONOS.clip));
    this.texto = el('textarea', 'sc-texto');
    Object.assign(this.texto, { rows: 1, maxLength: LIMITES.MSG_MAX, placeholder: 'Escribe un mensaje…' });
    this.texto.setAttribute('aria-label', 'Mensaje');
    this.enviarBtn = el('button', 'sc-boton-enviar');
    this.enviarBtn.type = 'submit';
    this.enviarBtn.setAttribute('aria-label', 'Enviar');
    this.enviarBtn.append(svg(ICONOS.enviar));
    this.cuenta = el('span', 'sc-cuenta');
    const fila = el('div', 'sc-fila');
    fila.append(clip, this.texto, this.enviarBtn);
    this.form.append(this.previa, fila, this.cuenta, this.archivoInput);
    // Conversación cerrada (reporte resuelto): reemplaza la caja para escribir. Cada lado pone sus botones con pintarCerrado.
    this.cerrado = el('div', 'sc-cerrado');
    this.cerrado.setAttribute('role', 'status');
    this.cerrado.hidden = true;
    const ico = el('span', 'sc-cerrado-icono');
    ico.append(svg(ICONOS.check));
    const txt = el('div', 'sc-cerrado-texto');
    txt.append(el('strong', null, 'Reporte resuelto'), el('span', null, 'La conversación está cerrada.'));
    this.cerrado.append(ico, txt);
    pintarCerrado?.(this.cerrado, txt);
    raiz.append(this.lista, this.escribe, this.form, this.cerrado);

    clip.addEventListener('click', () => this.archivoInput.click());
    this.archivoInput.addEventListener('change', () => { this.elegir(this.archivoInput.files[0]); this.archivoInput.value = ''; });
    this.texto.addEventListener('input', () => { this.ajustar(); this.avisarEscribiendo(); });
    this.texto.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.form.requestSubmit(); }
    });
    this.texto.addEventListener('paste', (e) => {
      const f = [...(e.clipboardData?.files || [])][0];
      if (f) { e.preventDefault(); this.elegir(f); }
    });
    raiz.addEventListener('dragover', (e) => { if (this.ticket && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); raiz.classList.add('sc-soltando'); } });
    raiz.addEventListener('dragleave', (e) => { if (!raiz.contains(e.relatedTarget)) raiz.classList.remove('sc-soltando'); });
    raiz.addEventListener('drop', (e) => {
      raiz.classList.remove('sc-soltando');
      const f = e.dataTransfer?.files?.[0];
      if (f && this.ticket) { e.preventDefault(); this.elegir(f); }
    });
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.enviar(); });
    this.ajustar();
  }

  ajustar() {
    this.texto.style.height = 'auto';
    this.texto.style.height = `${Math.min(this.texto.scrollHeight, 130)}px`;
    const n = this.texto.value.length;
    this.cuenta.textContent = n > LIMITES.MSG_MAX * 0.8 ? `${n}/${LIMITES.MSG_MAX}` : '';
    this.enviarBtn.disabled = this.enviando || (!this.texto.value.trim() && !this.adjunto);
  }

  avisarEscribiendo() {
    if (!this.ticket || !this.texto.value.trim() || Date.now() - this.ultimoAviso < 2500) return;
    this.ultimoAviso = Date.now();
    api(`${this.base}/${this.ticket.id}/escribiendo`, { method: 'POST' }).catch(() => {});
  }

  elegir(f) {
    if (this.ticket?.estado === 'resuelto') return; // conversación cerrada
    const err = errorArchivo(f);
    if (err) { this.alError(err); return; }
    this.adjunto = f;
    this.previa.replaceChildren();
    const quitar = el('button', 'sc-previa-quitar');
    quitar.type = 'button';
    quitar.setAttribute('aria-label', 'Quitar archivo');
    quitar.append(svg(ICONOS.cerrar));
    quitar.addEventListener('click', () => { this.adjunto = null; this.soltarPrevia(); this.previa.hidden = true; this.ajustar(); });
    this.soltarPrevia();
    let mini;
    if (f.type.startsWith('image/')) {
      mini = el('img', 'sc-previa-img');
      mini.alt = '';
      mini.src = URL.createObjectURL(f);
      mini.onload = () => URL.revokeObjectURL(mini.src);
    } else if (esVideo(f.type)) {
      // Primer cuadro del video como miniatura (si el navegador no lo puede leer, queda el icono)
      mini = el('span', 'sc-previa-pdf sc-previa-video');
      mini.append(svg(ICONOS.video));
      const v = el('video');
      Object.assign(v, { muted: true, playsInline: true, preload: 'metadata' });
      v.src = URL.createObjectURL(f);
      v.addEventListener('loadeddata', () => { mini.replaceChildren(v); v.currentTime = Math.min(0.5, (v.duration || 1) / 2); }, { once: true });
      v.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(v.duration)) info.querySelector('small').textContent = `${peso(f.size)} · ${duracion(v.duration)}`;
      }, { once: true });
      this.urlPrevia = v.src;
    } else {
      mini = el('span', 'sc-previa-pdf');
      mini.append(svg(ICONOS.pdf));
    }
    const info = el('span', 'sc-previa-info');
    info.append(el('strong', null, f.name), el('small', null, peso(f.size)));
    this.barra = el('span', 'sc-progreso');
    this.barra.hidden = true;
    info.append(this.barra);
    this.previa.append(mini, info, quitar);
    this.previa.hidden = false;
    this.ajustar();
    this.texto.focus();
  }

  // Libera la miniatura del video elegido
  soltarPrevia() {
    if (this.urlPrevia) { URL.revokeObjectURL(this.urlPrevia); this.urlPrevia = null; }
  }

  /** Abre o cierra la conversación según el estado del reporte ('resuelto' = cerrada) */
  aplicarEstado(estado) {
    const cerrada = estado === 'resuelto';
    if (this.ticket) this.ticket.estado = estado;
    this.form.hidden = cerrada;
    this.cerrado.hidden = !cerrada;
    if (cerrada) {
      this.adjunto = null;
      this.soltarPrevia();
      this.previa.hidden = true;
      this.escribe.hidden = true;
      clearTimeout(this.tEscribe);
    }
  }

  async abrir(ticketId) {
    this.ticket = { id: ticketId };
    this.mensajes = [];
    this.pintados = null; // al abrir un reporte, la conversación entra sin animar burbuja por burbuja
    this.lista.replaceChildren(el('div', 'sc-cargando', 'Cargando conversación…'));
    this.escribe.hidden = true;
    const d = await api(`${this.base}/${ticketId}`);
    if (this.ticket?.id !== ticketId) return d; // se abrió otro mientras tanto
    this.ticket = d.ticket;
    this.mensajes = d.mensajes;
    this.pintar();
    this.aplicarEstado(d.ticket.estado);
    return d;
  }

  cerrar() {
    this.ticket = null;
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls.clear();
  }

  // Vuelve a leer en silencio (marca como leído lo nuevo del otro lado)
  async refrescar() {
    if (!this.ticket) return null;
    try {
      const d = await api(`${this.base}/${this.ticket.id}`);
      if (this.ticket?.id !== d.ticket.id) return d;
      this.ticket = d.ticket;
      this.mensajes = d.mensajes;
      this.pintar();
      this.aplicarEstado(d.ticket.estado);
      return d;
    } catch { return null; }
  }

  // Aviso del servidor; devuelve true si era de este reporte
  recibir(evento, datos) {
    if (!this.ticket || datos?.ticket_id !== this.ticket.id) return false;
    if (evento === 'mensaje') {
      if (this.mensajes.some((m) => m.id === datos.id)) return true;
      this.mensajes.push(datos);
      this.escribe.hidden = true;
      this.pintar();
    } else if (evento === 'leido' && datos.lado !== this.lado) {
      this.mensajes.forEach((m) => { if (m.autor === this.lado && m.id <= datos.hasta) m.leido = true; });
      this.lista.querySelectorAll('.sc-burbuja.mia .sc-visto').forEach((v) => { v.classList.add('leido'); v.title = 'Leído'; });
    } else if (evento === 'escribiendo' && datos.lado !== this.lado && this.ticket.estado !== 'resuelto') {
      this.escribe.hidden = false;
      this.desplazar();
      clearTimeout(this.tEscribe);
      this.tEscribe = setTimeout(() => { this.escribe.hidden = true; }, datos.por_ms || 6000);
    }
    return true;
  }

  desplazar() {
    requestAnimationFrame(() => { this.lista.scrollTop = this.lista.scrollHeight; });
  }

  pintar() {
    const abajo = this.lista.scrollHeight - this.lista.scrollTop - this.lista.clientHeight < 80;
    const frag = document.createDocumentFragment();
    let diaPrevio = '';
    this.mensajes.forEach((m, i) => {
      const d = dia(m.creado_en);
      if (d !== diaPrevio) { frag.append(el('div', 'sc-dia', d)); diaPrevio = d; }
      if (m.autor === 'sistema') { frag.append(el('div', 'sc-sistema', m.mensaje)); return; }
      const mia = m.autor === this.lado;
      const sigue = this.mensajes[i + 1]?.autor === m.autor && dia(this.mensajes[i + 1].creado_en) === d;
      // Solo entra con animación lo que no estaba pintado (al llegar un mensaje no se reanima toda la conversación)
      const nueva = this.pintados && !this.pintados.has(m.id);
      const b = el('div', `sc-burbuja ${mia ? 'mia' : 'otra'}${sigue ? ' sigue' : ''}${nueva ? ' entra' : ''}`);
      if (!mia && this.lado === 'usuario' && m.autor === 'admin') b.append(el('span', 'sc-autor', 'Soporte STEAM'));
      if (m.archivo) b.append(this.adjuntoVista(m));
      if (m.mensaje) b.append(el('p', 'sc-texto-msg', m.mensaje));
      const pie = el('span', 'sc-pie', hora(m.creado_en));
      if (mia) {
        const visto = svg(m.leido ? ICONOS.dobleCheck : ICONOS.check, `sc-visto${m.leido ? ' leido' : ''}`);
        visto.setAttribute('aria-label', m.leido ? 'Leído' : 'Enviado');
        pie.append(visto);
      }
      b.append(pie);
      frag.append(b);
    });
    if (!this.mensajes.length) frag.append(el('div', 'sc-vacio', 'Aún no hay mensajes. Escribe para empezar la conversación.'));
    this.lista.replaceChildren(frag);
    this.pintados = new Set(this.mensajes.map((m) => m.id));
    if (abajo || this.lista.dataset.primera !== String(this.ticket?.id)) {
      this.lista.dataset.primera = String(this.ticket?.id);
      this.desplazar();
    }
  }

  adjuntoVista(m) {
    const a = m.archivo;
    if (a.tipo.startsWith('image/')) {
      const fig = el('button', 'sc-foto');
      fig.type = 'button';
      fig.setAttribute('aria-label', `Ver imagen ${a.nombre}`);
      const img = el('img');
      img.alt = a.nombre;
      img.loading = 'lazy';
      fig.append(img);
      this.blob(m.id).then((u) => { if (u) img.src = u; else fig.classList.add('error'); });
      fig.addEventListener('click', async () => { const u = await this.blob(m.id); if (u) window.open(u, '_blank', 'noopener'); });
      return fig;
    }
    if (esVideo(a.tipo)) return this.videoVista(m);
    const doc = el('button', 'sc-doc');
    doc.type = 'button';
    doc.append(svg(ICONOS.pdf));
    const info = el('span');
    info.append(el('strong', null, a.nombre), el('small', null, `PDF · ${peso(a.peso || 0)}`));
    doc.append(info);
    doc.addEventListener('click', async () => {
      const u = await this.blob(m.id);
      if (u) window.open(u, '_blank', 'noopener'); else this.alError('No se pudo abrir el archivo');
    });
    return doc;
  }

  // Video: tarjeta con "reproducir"; se descarga solo al pulsarla (no gasta datos al abrir el chat)
  videoVista(m) {
    const a = m.archivo;
    const caja = el('div', 'sc-video');
    const portada = el('button', 'sc-video-portada');
    portada.type = 'button';
    portada.setAttribute('aria-label', `Reproducir video ${a.nombre}`);
    const play = el('span', 'sc-video-play');
    play.append(svg(ICONOS.play));
    const datos = el('span', 'sc-video-datos');
    datos.append(svg(ICONOS.video), el('span', null, `${a.nombre} · ${peso(a.peso || 0)}`));
    portada.append(play, datos);
    caja.append(portada);
    const cargar = async () => {
      if (portada.classList.contains('cargando')) return;
      portada.classList.add('cargando');
      const u = await this.blob(m.id);
      if (!u) { portada.classList.remove('cargando'); this.alError('No se pudo cargar el video'); return; }
      const v = el('video', 'sc-video-player');
      Object.assign(v, { controls: true, playsInline: true, preload: 'metadata', src: u });
      v.setAttribute('aria-label', a.nombre);
      // Si el navegador no sabe reproducirlo (p. ej. MOV de iPhone en Windows), se ofrece descargarlo
      v.addEventListener('error', () => {
        const aviso = el('div', 'sc-video-error');
        const bajar = el('a', 'sc-video-bajar');
        bajar.href = u;
        bajar.download = a.nombre;
        bajar.append(svg(ICONOS.descargar), document.createTextNode('Descargar video'));
        aviso.append(el('span', null, 'Este navegador no puede reproducir el video.'), bajar);
        caja.replaceChildren(aviso);
      }, { once: true });
      caja.replaceChildren(v);
      v.play().catch(() => { /* el usuario lo inicia con los controles */ });
    };
    portada.addEventListener('click', cargar);
    return caja;
  }

  // Los adjuntos se piden con el token y se muestran como URL local
  async blob(id) {
    if (this.urls.has(id)) return this.urls.get(id);
    try {
      const r = await fetch(`/api/soporte/archivo/${id}`, { headers: { Authorization: `Bearer ${token()}` } });
      if (!r.ok) return null;
      const u = URL.createObjectURL(await r.blob());
      this.urls.set(id, u);
      return u;
    } catch { return null; }
  }

  async enviar() {
    const t = this.texto.value.trim();
    if (!this.ticket || this.enviando || this.ticket.estado === 'resuelto' || (!t && !this.adjunto)) return;
    if (t.length > LIMITES.MSG_MAX) { this.alError(`Máximo ${LIMITES.MSG_MAX} caracteres`); return; }
    this.enviando = true;
    this.form.classList.add('sc-enviando');
    this.ajustar();
    try {
      const progreso = (p) => {
        if (!this.barra) return;
        this.barra.hidden = false;
        this.barra.style.setProperty('--p', `${p}%`);
        this.barra.textContent = p < 100 ? `Subiendo… ${p}%` : 'Procesando…';
      };
      const r = this.adjunto
        ? await subirAdjunto(this.base, this.ticket.id, this.adjunto, t, progreso)
        : await api(`${this.base}/${this.ticket.id}/mensajes`, { method: 'POST', json: { mensaje: t } });
      if (!this.mensajes.some((m) => m.id === r.mensaje.id)) this.mensajes.push(r.mensaje);
      this.texto.value = '';
      this.adjunto = null;
      this.soltarPrevia();
      this.previa.hidden = true;
      this.lista.dataset.primera = '';
      this.pintar();
      this.alEnviar(r.mensaje);
    } catch (e) {
      this.alError(e.message);
      if (this.barra) this.barra.hidden = true;
      if (e.status === 409) this.aplicarEstado('resuelto'); // se cerró mientras escribía
    } finally {
      this.enviando = false;
      this.form.classList.remove('sc-enviando');
      this.ajustar();
      this.texto.focus();
    }
  }
}
