/**
 * cuentas.mjs — Cuentas de usuario (usuario + contraseña), roles y tabla de puntajes del juego.
 *
 * Donde se guarda:
 *  · PostgreSQL en el navegador (camaro_db.mjs, tablas `usuario` y `partida_juego`) cuando la base esta activa.
 *  · localStorage SIEMPRE, como respaldo: asi el registro, el inicio de sesion y los puntajes funcionan tambien en equipos
 *    ligeros (donde la base queda "en espera") o sin red a la CDN de PGlite. Cada escritura va a los dos lugares.
 * Contraseñas: NUNCA se guardan en texto. Se guarda una sal aleatoria de 16 bytes y el hash PBKDF2-SHA256 (100,000
 * iteraciones, Web Crypto). Roles: la PRIMERA cuenta creada en el dispositivo es "admin" (el docente); las demas son "alumno".
 * El administrador puede ver todas las cuentas y todos los puntajes; un alumno solo ve los suyos y la tabla general.
 *
 * Limite declarado: no hay servidor (restriccion del curso). Los datos viven en el navegador del dispositivo donde se
 * jugo; el administrador ve lo que se registro en ESE dispositivo. La validacion ocurre en el navegador, asi que protege
 * contra el uso casual (un compañero que entra a otra cuenta), no contra alguien que abra las herramientas de desarrollo.
 */
import { registrarCuentas, avisarCambioAlumno, sesionPlataforma } from './identidad.mjs';
const K_USUARIOS = 'cdc_usuarios_v1', K_PARTIDAS = 'cdc_partidas_v1', K_SESION = 'cdc_sesion_usuario_v1';
const ITER = 100000;
/** v7.8.2: límite de espera para la base del navegador. En equipos lentos (o sin tarjeta gráfica) PGlite llegó a tardar
 *  más de 15 s por consulta y registrar o entrar dejaba la pantalla colgada. Ahora, si no responde a tiempo, se sigue con la
 *  copia local (que SIEMPRE se escribe) y la base se pone al día cuando pueda. */
export const LIMITE_BD_MS = 2500;
// Si la base ya no respondió una vez, durante 60 s no se le vuelve a esperar (registrar hace 4 consultas: sin esto eran 4 × 2.5 s).
let lentaHasta = 0;
const aTiempo = (p, ms = LIMITE_BD_MS) => {
  if (Date.now() < lentaHasta) { Promise.resolve(p).catch(() => {}); return Promise.reject(new Error('la base está lenta: se usa la copia local')); }
  return Promise.race([Promise.resolve(p), new Promise((_, no) => setTimeout(() => { lentaHasta = Date.now() + 60000; no(new Error('la base no respondió a tiempo')); }, ms))]);
};
export const _reiniciarLentitud = () => { lentaHasta = 0; };   // solo para pruebas

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
function nuevoId() {
  try { if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* */ }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); });
}
export async function hashContrasena(contrasena, salHex) {
  const C = globalThis.crypto && globalThis.crypto.subtle; if (!C) throw new Error('Web Crypto no disponible');
  const base = await C.importKey('raw', new TextEncoder().encode(String(contrasena)), 'PBKDF2', false, ['deriveBits']);
  const bits = await C.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salHex), iterations: ITER }, base, 256);
  return hex(bits);
}
const nuevaSal = () => { const a = new Uint8Array(16); globalThis.crypto.getRandomValues(a); return hex(a); };
const igual = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
export const validarUsuario = (u) => /^[a-zA-Z0-9_.-]{3,24}$/.test(String(u || ''));
export const validarContrasena = (c) => String(c || '').length >= 6 && String(c).length <= 72;
const limpiarNombre = (n) => String(n || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);

export class Cuentas {
  /** opciones: { db: BDPostgres|null, store: localStorage-like } */
  constructor(o = {}) {
    this.db = o.db || null; this.store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    this.usuario = this._leer(K_SESION, null);
    registrarCuentas(this);   // v7.8.2: identidad.mjs sabe qué cuenta local tiene la sesión abierta
    // v7.8.2: si al abrir la página ya había una sesión guardada, los módulos creados ANTES que las cuentas (taller) deben
    // cambiarse a las claves de ese alumno; sin este aviso seguían con las de «invitado» y su avance no aparecía al recargar.
    if (this.usuario && typeof setTimeout !== 'undefined') setTimeout(() => avisarCambioAlumno(), 0);
  }
  _leer(k, def) { try { const v = this.store && this.store.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  _escribir(k, v) { try { this.store && this.store.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  get sql() { return !!(this.db && this.db.activa); }
  /** La base es opcional: si esta "en espera", iniciar sesion es un gesto del usuario y se intenta activarla. */
  async _bd() { try { if (this.db && !this.db.activa && this.db.activar) await aTiempo(this.db.activar()); } catch (e) { /* modo local */ } return this.sql; }

  async _buscar(usuario) {
    const u = String(usuario).toLowerCase();
    if (await this._bd()) { try { const r = await aTiempo(this.db.buscarUsuario(u)); if (r) return r; } catch (e) { /* respaldo local */ } }
    return this._leer(K_USUARIOS, []).find((x) => x.usuario === u) || null;
  }
  async _total() {
    const loc = this._leer(K_USUARIOS, []).length;
    if (this.sql) { try { return Math.max(loc, await aTiempo(this.db.contarUsuarios())); } catch (e) { /* solo local */ } }
    return loc;
  }

  /** Crea una cuenta. La primera del dispositivo es administrador. */
  async registrar(usuario, contrasena) {
    if (!validarUsuario(usuario)) return { ok: false, error: 'El usuario debe tener de 3 a 24 letras, numeros, punto, guion o guion bajo.' };
    if (!validarContrasena(contrasena)) return { ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' };
    const u = String(usuario).toLowerCase();
    if (await this._buscar(u)) return { ok: false, error: 'Ese usuario ya existe. Elige otro o inicia sesion.' };
    // v7.8.2: en modo integrado el ROL lo da el servidor (sesión de la plataforma STEAM), no la regla «primera cuenta = administrador»
    const ses = sesionPlataforma(), rolServidor = ses ? (ses.rol === 'docente' || ses.rol === 'admin' ? 'admin' : 'alumno') : null;
    const sal = nuevaSal(), hash = await hashContrasena(contrasena, sal), rol = rolServidor || ((await this._total()) === 0 ? 'admin' : 'alumno');
    const rec = { id: nuevoId(), usuario: u, hash, sal, rol, creado: new Date().toISOString(), ultimo_acceso: new Date().toISOString() };
    const lista = this._leer(K_USUARIOS, []); lista.push(rec); this._escribir(K_USUARIOS, lista);
    if (this.sql) { try { await aTiempo(this.db.crearUsuario(rec)); } catch (e) { /* queda en localStorage; la base lo recibe cuando responda */ } }
    this._iniciar(rec); return { ok: true, usuario: this.usuario };
  }
  async entrar(usuario, contrasena) {
    const rec = await this._buscar(usuario || '');
    if (!rec) return { ok: false, error: 'Usuario o contraseña incorrectos.' };
    const h = await hashContrasena(contrasena || '', rec.sal);
    if (!igual(h, rec.hash)) return { ok: false, error: 'Usuario o contraseña incorrectos.' };
    if (this.sql) { try { await aTiempo(this.db.tocarAcceso(rec.id)); } catch (e) { /* */ } }
    this._iniciar(rec); return { ok: true, usuario: this.usuario };
  }
  _iniciar(rec) { this.usuario = { id: rec.id, usuario: rec.usuario, rol: rec.rol }; this._escribir(K_SESION, this.usuario); avisarCambioAlumno(); }
  salir() { this.usuario = null; try { this.store && this.store.removeItem(K_SESION); } catch (e) { /* */ } avisarCambioAlumno(); }
  /** v7.8.2: en modo integrado manda el rol del servidor; fuera de la plataforma, el rol de la cuenta local. */
  get esAdmin() { const ses = sesionPlataforma(); if (ses) return ses.rol === 'docente' || ses.rol === 'admin'; return !!(this.usuario && this.usuario.rol === 'admin'); }

  /** Guarda el resultado de una partida (con o sin sesion: el invitado juega igual). */
  async guardarPartida(p) {
    const rec = { id: nuevoId(), usuario_id: this.usuario ? this.usuario.id : null, usuario: this.usuario ? this.usuario.usuario : null, nombre: limpiarNombre(p.nombre) || (this.usuario ? this.usuario.usuario : 'Invitado'),
      puntaje: Math.max(0, Math.round(+p.puntaje || 0)), aciertos: p.aciertos | 0, preguntas: p.preguntas | 0, pasos: p.pasos | 0, duracion_s: Math.max(0, Math.round(+p.duracion_s || 0)), jugada: new Date().toISOString() };
    const lista = this._leer(K_PARTIDAS, []); lista.push(rec); while (lista.length > 500) lista.shift(); this._escribir(K_PARTIDAS, lista);
    let enBD = false; if (await this._bd()) { try { await aTiempo(this.db.guardarPartidaJuego(rec)); enBD = true; } catch (e) { /* queda local */ } }
    return { ok: true, partida: rec, enBD };
  }
  /** Mejores puntajes (todos los jugadores) para la tabla general. */
  async mejores(n = 10) {
    let filas = []; if (this.sql) { try { filas = await aTiempo(this.db.leerPartidasJuego(null, n)) || []; } catch (e) { filas = []; } }
    const m = new Map(); for (const x of [...filas, ...this._leer(K_PARTIDAS, [])]) if (x && !m.has(x.id)) m.set(x.id, x);
    return [...m.values()].sort((a, b) => b.puntaje - a.puntaje || a.duracion_s - b.duracion_s).slice(0, n);
  }
  /** Solo administrador: todas las cuentas (sin hash ni sal) y todas las partidas. */
  async panelAdmin() {
    if (!this.esAdmin) return { ok: false, error: 'Solo el administrador puede ver esta informacion.' };
    let usuarios = null, partidas = null;
    if (await this._bd()) { try { usuarios = await aTiempo(this.db.leerUsuarios()); partidas = await aTiempo(this.db.leerPartidasJuego(null, 1000)); } catch (e) { usuarios = partidas = null; } }
    // union de PostgreSQL y localStorage (una cuenta creada cuando la base estaba en espera solo existe en localStorage)
    const porId = (a, b) => { const m = new Map(); for (const x of [...(a || []), ...(b || [])]) if (x && !m.has(x.id)) m.set(x.id, x); return [...m.values()]; };
    usuarios = porId(usuarios, this._leer(K_USUARIOS, [])).map(({ hash, sal, ...r }) => r).sort((a, b) => String(a.creado).localeCompare(String(b.creado)));
    partidas = porId(partidas, this._leer(K_PARTIDAS, [])).sort((a, b) => String(b.jugada).localeCompare(String(a.jugada)));
    return { ok: true, usuarios, partidas, fuente: this.sql ? 'PostgreSQL (navegador)' : 'localStorage' };
  }
}
