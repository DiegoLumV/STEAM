// =====================================================================================
// camaro_audio.mjs - Estereo del Camaro (WebAudio) que reproduce LAS CANCIONES DEL USUARIO.   (v7.0.2)
//   * NO genera musica sintetica ni voz de noticias: solo suena lo que tu pongas.
//   * Fuentes de canciones (se juntan en una sola lista):
//       1) carpeta  simulador/musica/   (con  python serve.py  la lista se arma sola; con otro servidor corre  node generar_lista_musica.mjs)
//       2) boton CARGAR (pantalla MyLink o panel Conduccion): eliges varios mp3/wav/ogg/m4a y se GUARDAN en el navegador (IndexedDB)
//   * Perilla de volumen, mudo, graves/agudos, balance, analizador de espectro REAL, apagado si no hay energia (bateria/cables).
//   * Requiere un gesto del usuario (clic/toque) para iniciar el AudioContext (politica de autoplay del navegador).
// =====================================================================================
import { leerJSON } from './b3/archivos.mjs';
const DB = 'camaro_musica', STORE = 'canciones';
const cleanName = (n) => String(n || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Cancion';
function idb() { return new Promise((res, rej) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); }
const tx = (db, mode) => db.transaction(STORE, mode).objectStore(STORE);
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export class CarAudio {
  constructor() {
    this.ctx = null; this.power = true; this.s = { vol: 14, mute: false, src: 'MUSICA', station: 0, playing: false }; this.eq = { bass: 0, treble: 0 }; this.balance = 0;
    this.tracks = []; this.error = null; this._key = ''; this.onTracks = null; this.onAdvance = null; this._el = null; this._started = false;
    this.supported = typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
    if (this.supported) { const unlock = () => { this.unlock(); }; ['pointerdown', 'keydown', 'touchstart'].forEach((e) => window.addEventListener(e, unlock, { passive: true })); }
    this.reload();
  }
  // ---------------------------------------------------------------- lista de canciones
  /** vuelve a leer carpeta musica/ + canciones guardadas en el navegador */
  async reload() {
    const list = [];
    try { { const j = await leerJSON('musica/lista.json?t=' + Date.now()); (Array.isArray(j) ? j : j.canciones || []).forEach((f) => { const n = typeof f === 'string' ? f : f.archivo || f.file || f.url; if (n) list.push({ name: cleanName(f.nombre || f.name || n), url: /^(https?:|\/|blob:)/.test(n) ? n : 'musica/' + encodeURIComponent(n).replace(/%2F/g, '/'), origin: 'carpeta' }); }); } } catch (e) { /* sin carpeta musica/ */ }
    try { const db = await idb(), all = await reqP(tx(db, 'readonly').getAll()); all.forEach((x) => list.push({ name: x.name, blob: x.blob, id: x.id, origin: 'navegador' })); } catch (e) { /* IndexedDB no disponible */ }
    const cur = this.tracks[this.s.station], same = cur && list.findIndex((t) => t.name === cur.name);
    this.tracks = list; if (same >= 0 && cur) this.s.station = same; else if (this.s.station >= list.length) this.s.station = 0;
    if (this.onTracks) this.onTracks(this.tracks);
    if (this.ctx && this.running && this.s.src === 'MUSICA' && this.s.playing && !(this._el && !this._el.paused)) this._restart();
  }
  /** agrega archivos de audio elegidos por el usuario (se guardan en el navegador para la proxima vez) */
  async addFiles(files) {
    let n = 0; let db = null; try { db = await idb(); } catch (e) { /* sin guardado persistente */ }
    for (const f of Array.from(files || [])) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(f.name)) continue;
      try { if (db) await reqP(tx(db, 'readwrite').add({ name: cleanName(f.name), blob: f })); else this.tracks.push({ name: cleanName(f.name), blob: f, origin: 'sesion' }); n++; } catch (e) { this.error = 'No se pudo guardar ' + f.name; }
    }
    await this.reload(); if (n) { this.s.src = 'MUSICA'; this.s.station = Math.max(0, this.tracks.length - n); this.unlock(); this._restart(); if (this.onAdvance) this.onAdvance(this.s.station); }
    return n;
  }
  async clearSaved() { try { const db = await idb(); await reqP(tx(db, 'readwrite').clear()); } catch (e) { /* */ } this._stopAll(); await this.reload(); }
  openPicker() {
    if (typeof document === 'undefined') return; let inp = this._inp;
    if (!inp) { inp = this._inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac'; inp.style.display = 'none'; document.body.appendChild(inp); inp.addEventListener('change', () => { if (inp.files && inp.files.length) this.addFiles(inp.files); inp.value = ''; }); }
    inp.click();
  }
  // ---------------------------------------------------------------- contexto
  unlock() {
    if (!this.supported) return false;
    try {
      if (!this.ctx) this._build();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      if (this.ctx.state !== 'suspended' && !this._started) { this._started = true; this._restart(); }
    } catch (e) { this.error = String(e); return false; }
    return true;
  }
  get running() { return !!this.ctx && this.ctx.state === 'running'; }
  _build() {
    const AC = window.AudioContext || window.webkitAudioContext, c = (this.ctx = new AC());
    this.music = c.createGain(); this.music.gain.value = 0.9;
    this.bass = c.createBiquadFilter(); this.bass.type = 'lowshelf'; this.bass.frequency.value = 140; this.treb = c.createBiquadFilter(); this.treb.type = 'highshelf'; this.treb.frequency.value = 3200;
    this.master = c.createGain(); this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -10; this.comp.ratio.value = 3;
    this.pan = c.createStereoPanner ? c.createStereoPanner() : null;
    this.an = c.createAnalyser(); this.an.fftSize = 128; this.an.smoothingTimeConstant = 0.78; this._spec = new Uint8Array(this.an.frequencyBinCount);
    this.music.connect(this.bass); this.bass.connect(this.treb); this.treb.connect(this.master); this.master.connect(this.comp);
    if (this.pan) { this.comp.connect(this.pan); this.pan.connect(this.an); } else this.comp.connect(this.an); this.an.connect(c.destination);
    this._applyLevels(true);
  }
  // ---------------------------------------------------------------- estado desde la pantalla / perilla
  /** s: estado de MyLinkScreen {vol,mute,src,station,playing} */
  sync(s) {
    const was = this._key, wasPlaying = this.s.playing; this.s = { vol: s.vol, mute: s.mute, src: s.src, station: s.station, playing: s.playing };
    const key = `${s.src}|${s.station}`; this._key = key;
    if (this.ctx) this._applyLevels();
    if (!this.ctx || !this.running) return;
    if (key !== was) this._restart();
    else if (wasPlaying !== s.playing) { if (this._el) { if (s.playing) this._el.play().catch(() => { }); else this._el.pause(); } else if (s.playing) this._restart(); }
  }
  setPower(on) { if (on === this.power) return; this.power = on; if (this.ctx) { this._applyLevels(); if (!on) this._stopAll(); else if (this.running) this._restart(); } else if (!on) this._stopAll(); }
  setEq(bass, treble) { this.eq.bass = bass; this.eq.treble = treble; if (this.ctx) { this.bass.gain.value = bass; this.treb.gain.value = treble; } }
  setBalance(b) { this.balance = Math.max(-1, Math.min(1, b)); if (this.pan) this.pan.pan.value = this.balance; }
  _applyLevels(now) {
    const s = this.s, c = this.ctx, g = !this.power || s.mute ? 0 : Math.pow(s.vol / 30, 1.7) * 0.95, t = c.currentTime;
    this.master.gain.cancelScheduledValues(t); if (now) this.master.gain.value = g; else this.master.gain.setTargetAtTime(g, t, 0.04);
    this.bass.gain.value = this.eq.bass; this.treb.gain.value = this.eq.treble;
  }
  tuneBurst() { /* sin efectos sinteticos: solo suenan tus canciones */ }
  // ---------------------------------------------------------------- reproduccion
  _stopAll() { if (this._el) { try { this._el.pause(); } catch (e) { /* */ } } if (this._url) { try { URL.revokeObjectURL(this._url); } catch (e) { /* */ } this._url = null; } }
  _ensureEl() {
    if (this._el) return this._el; const el = (this._el = new Audio()); el.crossOrigin = 'anonymous'; el.preload = 'auto';
    this._node = this.ctx.createMediaElementSource(el); this._node.connect(this.music);
    el.addEventListener('ended', () => this.next(1, true));
    el.addEventListener('error', () => { const t = this.tracks[this.s.station]; this.error = 'No se pudo reproducir: ' + (t ? t.name : '?'); if (this.tracks.length > 1) setTimeout(() => this.next(1, true), 400); });
    return el;
  }
  _restart() {
    if (!this.ctx || !this.running) return; this._stopAll(); if (!this.power || !this.s.playing) return;
    if (this.s.src !== 'MUSICA' || !this.tracks.length) return;
    const t = this.tracks[this.s.station % this.tracks.length], el = this._ensureEl();
    if (t.blob) { this._url = URL.createObjectURL(t.blob); el.src = this._url; } else el.src = t.url;
    this.error = null; el.play().catch((e) => { this.error = 'El navegador bloqueo el audio: toca la pantalla'; });
  }
  /** siguiente / anterior (auto = termino la cancion) */
  next(d = 1, auto = false) {
    const n = this.tracks.length; if (!n) return; this.s.station = (this.s.station + d + n * 4) % n; this._key = `${this.s.src}|${this.s.station}`; this._restart(); if (this.onAdvance) this.onAdvance(this.s.station, auto);
  }
  play(i) { if (i < 0 || i >= this.tracks.length) return; this.s.src = 'MUSICA'; this.s.playing = true; this.s.station = i; this._key = `MUSICA|${i}`; this.unlock(); this._restart(); if (this.onAdvance) this.onAdvance(i); }
  get progress() { return this._el && this._el.duration ? this._el.currentTime / this._el.duration : 0; }
  /** espectro real 0..255 en n barras */
  spectrum(n = 26) {
    const out = new Array(n).fill(0); if (!this.ctx || !this.an || !this.running) return out; this.an.getByteFrequencyData(this._spec);
    const m = this._spec.length - 6; for (let i = 0; i < n; i++) { const a = Math.floor(Math.pow(i / n, 1.6) * m) + 1, b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / n, 1.6) * m) + 1); let s = 0; for (let k = a; k < b; k++) s += this._spec[k]; out[i] = s / (b - a); }
    return out;
  }
  /** texto para la pantalla */
  info() {
    const s = this.s;
    if (!this.supported) return { title: 'Audio no disponible', sub: 'El navegador no soporta WebAudio', live: false };
    if (!this.power) return { title: 'SIN ENERGIA', sub: 'Revisa bateria y cables', live: false };
    if (!this.running) return { title: 'Toca la pantalla para activar el audio', sub: 'El navegador exige un clic', live: false };
    if (s.src === 'AUX') return { title: 'AUX', sub: 'Sin senal de entrada', live: false };
    if (!this.tracks.length) return { title: 'Sin canciones', sub: 'Toca CARGAR o pon tus archivos en la carpeta musica/', live: false };
    const t = this.tracks[s.station % this.tracks.length]; return { title: t.name, sub: `Cancion ${(s.station % this.tracks.length) + 1} de ${this.tracks.length}`, live: true };
  }
  count() { return this.tracks.length; }
}
