/**
 * camaro_persist.mjs — Persistencia en localStorage CON VERSION (Carro desde Cero · Dia 7)
 *
 * Objetivo: que el navegador SIEMPRE arranque la ultima version del simulador con los cambios mas recientes
 * y que el estado del usuario (color, calidad, volumen, gasolina, odometro, desgaste, emisoras) se recupere.
 *
 *  1) APP_VERSION es la unica fuente de verdad de la version. El script  actualizar_version.mjs  la copia al
 *     <importmap> de index.html (cada .mjs se pide como  ./archivo.mjs?v=APP_VERSION): al subir la version el
 *     navegador descarta los modulos viejos de su cache sin necesidad de "Ctrl+F5".
 *  2) Al abrir la pagina se lee la clave 'camaro_sim_state'. Si su version != APP_VERSION se hace una MIGRACION:
 *     se conservan solo las preferencias seguras (color, calidad, volumen, mudo) y se aplican las MIGRACIONES de cada formato
 *     (v7.8.2: antes se borraba toda clave que empezara con 'camaro'/'carro', y con ella la bitácora y los guardados del taller).
 *     Ahora solo se borran las claves de la lista CLAVES_OBSOLETAS; lo demás se migra o se respeta.
 *  3) Autoguardado cada 2 s solo si algo cambio (+ al ocultar/cerrar la pestana).
 *
 * Sin dependencias; todas las lecturas/escrituras van en try/catch (modo privado, almacenamiento bloqueado, etc.).
 */
export const APP_NAME = 'Carro desde Cero · Camaro 1LS 2017';
export const APP_VERSION = '7.8.2';
export const APP_BUILD = '2026-12-02';
export const STATE_KEY = 'camaro_sim_state';
export const RADIO_KEY = 'camaro_radio_urls';          // la usa camaro_audio.mjs (URLs de streaming por emisora)
export const KEEP_ON_MIGRATE = ['color', 'quality', 'vol', 'mute'];   // preferencias que sobreviven a una actualizacion
/** v7.8: claves VIGENTES (se documentan; desde la v7.8.2 nada se borra por prefijo, así que todas sobreviven a una actualización). */
export const KEEP_KEYS = ['camaro_juego_v1', 'camaro_guia_motor_v1', 'camaro_juego_carro_v1', 'camaro_bitacora_v1', 'camaro_telemetria_v1', 'camaro_sesion_id', 'camaro_musica', 'camaro_bienvenida_vista'];
/** v7.8.2: las ÚNICAS claves que se borran al actualizar (cachés de versiones viejas, nunca trabajo del alumno). */
export const CLAVES_OBSOLETAS = ['camaro_cache_viejo', 'carro_tmp', 'cdc_fps_resultados', 'cdc_bloques_progreso_v1'];
/** v7.8.2: migraciones específicas de formato. Cada una revisa su propia clave y devuelve true si cambió algo. */
export const MIGRACIONES = [
  {
    id: 'guia-motor-separada-de-misiones',
    descripcion: 'La guía Construir del motor (save.js) y las Misiones STEAM (juego.js) usaban la misma clave camaro_juego_v1 y se pisaban. El guardado de la guía pasa a camaro_guia_motor_v1.',
    aplicar(store) {
      let o = null; try { o = JSON.parse(store.getItem('camaro_juego_v1') || 'null'); } catch (e) { return false; }
      if (!o || o.tipo !== 'camaro-guardado') return false;   // son las estrellas de las misiones: no se tocan
      if (store.getItem('camaro_guia_motor_v1') === null) store.setItem('camaro_guia_motor_v1', JSON.stringify(o));
      store.removeItem('camaro_juego_v1'); return true;
    },
  },
];
export function migrarAlmacen(store = defaultStore()) {
  const hechas = [];
  for (const m of MIGRACIONES) { try { if (m.aplicar(store)) hechas.push(m.id); } catch (e) { /* una migración rota no detiene a las demás */ } }
  return hechas;
}
import { conectarCore } from './guardado_core.mjs';

/** Almacenamiento inyectable (pruebas en Node usan uno en memoria). */
function defaultStore() {
  try { if (typeof localStorage !== 'undefined') { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } } catch (e) { /* bloqueado */ }
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}

/** Lee y, si hace falta, MIGRA el estado. Devuelve { state, info:{status:'primera'|'igual'|'actualizada'|'reiniciada', from?} }. */
export function loadState(store = defaultStore(), version = APP_VERSION) {
  let raw = null, corrupt = false;
  try { raw = JSON.parse(store.getItem(STATE_KEY) || 'null'); } catch (e) { raw = null; corrupt = true; }
  const fresh = { v: version, build: APP_BUILD };
  if (!raw || typeof raw !== 'object') return { state: fresh, info: { status: raw === null && !corrupt ? 'primera' : 'reiniciada' } };
  if (raw.v === version) return { state: raw, info: { status: 'igual' } };
  const keep = { ...fresh, prev: raw.v || '?' };
  KEEP_ON_MIGRATE.forEach((k) => { if (raw[k] !== undefined) keep[k] = raw[k]; });
  if (keep.quality === 'low') delete keep.quality;   // versiones anteriores guardaban la calidad BAJA que el auto-ajuste ponia durante la carga lenta
  purgeLegacy(store); migrarAlmacen(store);
  return { state: keep, info: { status: 'actualizada', from: raw.v || '?' } };
}

/** Borra SOLO las claves obsoletas conocidas (lista explícita). v7.8.2: antes borraba por prefijo y se llevaba la bitácora,
 *  los guardados del taller y cualquier clave nueva que empezara con «camaro». */
export function purgeLegacy(store = defaultStore()) {
  const del = [];
  for (const k of CLAVES_OBSOLETAS) { try { if (store.getItem(k) !== null) { store.removeItem(k); del.push(k); } } catch (e) { /* ignora */ } }
  return del;
}

export function saveState(state, store = defaultStore()) { try { store.setItem(STATE_KEY, JSON.stringify({ ...state, v: APP_VERSION, build: APP_BUILD, savedAt: new Date().toISOString() })); return true; } catch (e) { return false; } }

/** Captura el estado actual de la aplicacion (solo datos simples y serializables). */
export function snapshot(A, extra = {}) {
  const s = { v: APP_VERSION, build: APP_BUILD };
  try { if (A.currentColor) s.color = A.currentColor; } catch (e) { /* ignora */ }
  try { if (extra.getQuality) s.quality = extra.getQuality(); } catch (e) { /* ignora */ }
  try { const au = A.engineAudio; if (au) { s.vol = +(au.vol0 ?? au.vol).toFixed(2); s.mute = !!au.mute; } } catch (e) { /* ignora */ }
  try { const v = A.vehicle; if (v) { s.fuel_L = +v.fuel_L.toFixed(2); s.odo_m = Math.round(v.odometer_m); s.wear = v.tires.map((t) => +(t.wear || 0).toFixed(4)); } } catch (e) { /* ignora */ }
  try { const d = A.drive; if (d) { if (d.fuel) s.octane = +d.fuel.octane.toFixed(1); if (d.haz) s.risk = d.haz.risk; if (d.opp) s.opp = { engine: d.opp.engine, count: d.opp.count }; } } catch (e) { /* ignora */ }
  return { ...s, ...extra.fixed };
}

/** Aplica un estado guardado sobre la aplicacion en marcha (cada paso aislado: un fallo no impide los demas). */
export function applyState(A, st, hooks = {}) {
  const done = [];
  const step = (n, f) => { try { f(); done.push(n); } catch (e) { console.warn('[persist] no se pudo restaurar', n, e); } };
  if (st.quality && hooks.setQuality) step('calidad', () => hooks.setQuality(st.quality));
  if (A.engineAudio) { step('audio', () => { if (st.vol !== undefined) { A.engineAudio.vol0 = st.vol; A.engineAudio.setVolume(st.vol); } if (st.mute !== undefined) A.engineAudio.setMute(!!st.mute); }); }
  const v = A.vehicle;
  if (v) step('vehiculo', () => {
    if (st.fuel_L !== undefined && isFinite(st.fuel_L)) v.fuel_L = Math.max(0, Math.min(st.fuel_L, 72));
    if (st.odo_m !== undefined && isFinite(st.odo_m)) v.odometer_m = Math.max(0, st.odo_m);
    if (Array.isArray(st.wear)) st.wear.forEach((w, i) => { if (v.tires[i] && isFinite(w)) v.tires[i].wear = Math.max(0, Math.min(1, w)); });
  });
  const d = A.drive;
  if (d) step('conduccion', () => { if (st.octane !== undefined && d.fuel) d.fuel.octane = st.octane; if (st.risk && d.haz) d.haz.setRisk(st.risk); if (st.opp && d.opp) Object.assign(d.opp, st.opp); });
  return done;
}

export class Persist {
  /** hooks: { setCarColor(hex), setQuality(level), getQuality() } */
  constructor(A, hooks = {}, store = defaultStore(), db = null) { this.A = A; this.hooks = hooks; this.store = store; this.db = db; this.core = conectarCore(undefined, this.store); this._dbColor = null; this._last = ''; this._t = null; this.info = { status: 'primera' }; this.state = { v: APP_VERSION }; }
  start() {
    migrarAlmacen(this.store);   // v7.8.2: migraciones específicas (idempotentes) en cada arranque
    const r = loadState(this.store); this.state = r.state; this.info = r.info; this.A.appVersion = { version: APP_VERSION, build: APP_BUILD, status: r.info.status };
    this._badge(); applyState(this.A, this.state, this.hooks);
    this._restoreColor(this.state.color);
    saveState(this.snap(), this.store);
    // v7.8.2: PRIMERO se intenta recuperar el estado del Core (puede ser asíncrono) y SOLO DESPUÉS se escribe en él;
    // antes se guardaba el estado inicial encima del remoto y se perdía lo que el alumno tenía en otro equipo.
    this._coreListo = false; this.listo = this._arrancarCore(r.info.status);
    if (r.info.status === 'actualizada') this._toast(`Se cargó la versión ${APP_VERSION} (${APP_BUILD}). Se descartó el estado de la versión ${r.info.from} y se conservaron tus preferencias.`);
    else if (r.info.status === 'igual') this._toast(`Versión ${APP_VERSION} · se recuperó tu última sesión.`, 2600);
    this._iniciarBD(r.info.status); this._badgeSync();
    this._t = setInterval(() => this.save(), 2000);
    try { document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.save(true); }); window.addEventListener('pagehide', () => this.save(true)); } catch (e) { /* sin DOM */ }
    return this;
  }
  async _arrancarCore(status) {
    const core = this.core; if (!core) { this._coreListo = true; return null; }
    let cst = null;
    try { cst = core.cargarAsync ? await core.cargarAsync('estado') : core.cargar('estado'); } catch (e) { cst = null; }
    const local = (() => { try { return JSON.parse(this.store.getItem(STATE_KEY) || 'null'); } catch (e) { return null; } })();
    const masNuevo = cst && typeof cst === 'object' && (status === 'primera' || (cst.savedAt && (!local || !local.savedAt || cst.savedAt > local.savedAt)));
    if (masNuevo) { applyState(this.A, cst, this.hooks); if (cst.color) this._restoreColor(cst.color); }
    this._coreListo = true;
    // si se aplicó lo remoto, se escribe lo remoto (el color se pinta con retraso y snap() aún tendría el viejo)
    const base = masNuevo ? { ...this.snap(), ...cst } : this.snap();
    if (masNuevo) { this.state = { ...this.state, ...cst }; saveState(base, this.store); }
    try { if (core.guardarAsync) await core.guardarAsync('estado', { ...base, savedAt: new Date().toISOString() }); } catch (e) { /* queda en estado.ultimo */ }
    return masNuevo ? cst : null;
  }
  /** Comprueba la API; si este navegador no tenia estado (primera vez / otro equipo) recupera el de la base de datos. */
  async _iniciarBD(status) {
    const db = this.db; if (!db) return; const ok = await db.iniciar(); this._badgeBD();
    if (ok && status === 'primera') {
      const st = await db.leerEstado();
      if (st && typeof st === 'object') { applyState(this.A, st, this.hooks); if (st.color) this._restoreColor(st.color); this._toast('Se recuperó tu sesión desde la base de datos PostgreSQL.', 3000); }
    }
  }
  /** v7.8.2: en el encabezado, siempre visible: ¿el trabajo está solo en este equipo o sincronizado con la plataforma? */
  _badgeSync() {
    const pintar = (s) => { try { let e = document.getElementById('sync-estado'); const f = document.getElementById('db-estado'); if (!e && f && f.parentNode) { e = document.createElement('span'); e.id = 'sync-estado'; f.parentNode.insertBefore(e, f.nextSibling); } if (!e) return;
      const t = !s || s.modo !== 'core' ? ['💾 solo en este equipo', 'Tu trabajo se guarda en este navegador. Para seguir en otra computadora abre el simulador desde la plataforma o descarga una copia.']
        : s.ultimo === 'sincronizado' ? ['☁️ sincronizado', 'Guardado en la plataforma: puedes continuar en otro equipo.'] : s.ultimo === 'error' ? ['⚠️ sin sincronizar', 'No se pudo guardar en la plataforma: por ahora está solo en este equipo. ' + (s.error || '')] : ['⏳ sincronizando', 'Enviando a la plataforma…'];
      e.textContent = ' · ' + t[0]; e.title = t[1]; } catch (err) { /* sin DOM */ } };
    pintar(this.core && this.core.estado);
    try { addEventListener('cdc:sync', (ev) => pintar(ev.detail)); } catch (e) { /* sin DOM */ }
  }
  _badgeBD() { try { const e = document.getElementById('db-estado'); if (e && this.db) { e.textContent = ' · BD: ' + this.db.estado; e.title = 'PostgreSQL · autoguardado, telemetría y color del carro'; } } catch (err) { /* sin DOM */ } }
  snap() { return snapshot(this.A, { getQuality: this.hooks.getQuality }); }
  save(force) { const s = this.snap(); const j = JSON.stringify({ ...s, wear: undefined, fuel_L: s.fuel_L !== undefined ? Math.round(s.fuel_L * 2) / 2 : undefined, odo_m: s.odo_m !== undefined ? Math.round(s.odo_m / 50) * 50 : undefined }); if (!force && j === this._last) return false; this._last = j; const ok = saveState(s, this.store); try { if (this.core && this._coreListo) this.core.guardar('estado', { ...s, savedAt: new Date().toISOString() }); } catch (e) { /* core opcional */ } this._sync(s, force); return ok; }
  /** Envia el estado y el color a PostgreSQL (si la API esta activa). Nunca interrumpe el autoguardado local. */
  _sync(s, force) { const db = this.db; if (!db || !db.activa) return; try { db.guardarEstado(s, !!force); if (s.color && s.color !== this._dbColor) { this._dbColor = s.color; db.guardarColor(s.color); } } catch (e) { /* ignora */ } }
  /** Borra todo el estado y recarga la pagina con valores de fabrica. */
  reset() { try { this.store.removeItem(STATE_KEY); purgeLegacy(this.store); } catch (e) { /* ignora */ } try { location.reload(); } catch (e) { /* sin DOM */ } }
  /** El color solo se puede aplicar cuando el GLB ya cargo y existen los materiales de pintura. */
  _restoreColor(hex) {
    if (!hex || !this.hooks.setCarColor) return; let n = 0;
    const t = setInterval(() => { n++; const ok = this.A.carpaintMaterials && this.A.carpaintMaterials.length > 0; if (ok) { clearInterval(t); try { this.hooks.setCarColor(hex); } catch (e) { /* ignora */ } } else if (n > 120) clearInterval(t); }, 500);
  }
  _badge() {
    try {
      const b = document.querySelector('.brand-badge'); if (b) b.textContent = `UPV · ITI · DÍA 7 · v${APP_VERSION}`;
      document.title = `Carro desde Cero (Día 7 · v${APP_VERSION}) — Camaro 1LS 2017`;
      const f = document.getElementById('app-version'); if (f) f.textContent = `v${APP_VERSION} · ${APP_BUILD}`;
    } catch (e) { /* sin DOM */ }
  }
  _toast(msg, ms = 6000) {
    try {
      const d = document.createElement('output'); d.textContent = msg; d.setAttribute('role', 'status');
      d.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:99999;background:rgba(13,17,23,.94);color:#fff;border:1px solid #f4a228;border-radius:8px;padding:9px 16px;font:12px Inter,Arial,sans-serif;max-width:80vw;text-align:center;box-shadow:0 4px 18px rgba(0,0,0,.5);transition:opacity .6s';
      document.body.appendChild(d); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, ms);
    } catch (e) { /* sin DOM */ }
  }
}
