/**
 * juego_bloques.mjs — «Arma tu Camaro desde cero» (v7.4: 42 pasos con explicacion, preguntas, puntaje y cuentas).
 *
 * El auto empieza VACIO. El alumno lo arma en 42 pasos (pasos_bloques.mjs), en el orden de una planta armadora.
 * En cada paso:
 *   1. La camara se ACERCA a donde va la pieza y una tarjeta explica QUE ES y un dato de ciencia/ingenieria.
 *   2. La pieza flota con una mano 👇; una linea punteada lleva al circulo verde. Se arrastra (con iman) o se toca una vez.
 *   3. Aparece una pregunta de 3 opciones. Acertar SUMA puntos; fallar NO resta: se explica la respuesta y se sigue.
 * No se puede perder. Al final: puntaje, aciertos, tiempo y el NOMBRE que el jugador quiera para la tabla de puntajes.
 *
 * Guardado: el avance se guarda en localStorage en cada paso (se puede continuar despues). Las cuentas (usuario y
 * contraseña con hash PBKDF2) y los puntajes van a PostgreSQL en el navegador cuando esta activo, y siempre a localStorage
 * como respaldo (cuentas.mjs). La primera cuenta del dispositivo es la del administrador (docente), que puede ver todo.
 *
 * Seguridad del diseño: el juego SOLO cambia la visibilidad y la posicion de dibujo de piezas existentes; no toca la
 * fisica ni los grafos de dependencias. Al salir, todo queda exactamente como estaba.
 */
/* global B3 */
import { PASOS, PUNTOS, PUNTAJE_MAXIMO, pasoDe } from './pasos_bloques.mjs';
import { Cuentas } from './cuentas.mjs';

const K_PROGRESO = 'cdc_bloques_progreso_v2';
const V = () => new B3.Vector3();
const facilOut = (t) => 1 - Math.pow(1 - t, 3);
const rebote = (t) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const html = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (f) => { try { return new Date(f).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return String(f || ''); } };
const tiempo = (s) => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`;
/** baraja las opciones de forma estable por paso (la correcta no siempre queda arriba) */
function orden(n, semilla) { const a = [...Array(n).keys()]; let x = semilla * 9301 + 49297; for (let i = n - 1; i > 0; i--) { x = (x * 9301 + 49297) % 233280; const j = Math.floor((x / 233280) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export class JuegoBloques {
  /** A: AppState · hooks: { applyExplosion(r), cuentas? } */
  constructor(A, hooks = {}) {
    this.A = A; this.h = hooks; this.activo = false; this.bloques = []; this.idx = 0; this._t = 0; this._pagados = new Set();
    this.cuentas = hooks.cuentas || new Cuentas({ db: A.db || null });
    this._W = V(); this._ray = new B3.Raycaster(); this._ndc = new B3.Vector2(); this._tmp = V(); this._tmp2 = V();
    this._ui();
  }

  // ------------------------------------------------------------------ interfaz
  _ui() {
    if (typeof document === 'undefined') return;
    const css = document.createElement('style');
    css.textContent = `
#jb-capa{position:fixed;inset:0;pointer-events:none;z-index:40;display:none}
#jb-capa.on{display:block}
#jb-capa svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
#jb-linea{stroke:#f4a228;stroke-width:3;stroke-dasharray:10 8;fill:none;animation:jbDash .8s linear infinite;filter:drop-shadow(0 0 4px rgba(0,0,0,.8))}
@keyframes jbDash{to{stroke-dashoffset:-18}}
.jb-marca{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:6px;white-space:nowrap}
.jb-aro{width:64px;height:64px;border-radius:50%;border:3px dashed #2ea043;box-shadow:0 0 0 4px rgba(46,160,67,.25),0 0 18px rgba(46,160,67,.6);animation:jbPulso 1.1s ease-in-out infinite}
.jb-aro.cerca{border-style:solid;background:rgba(46,160,67,.25)}
.jb-pieza .jb-aro{border-color:#f4a228;box-shadow:0 0 0 4px rgba(244,162,40,.25),0 0 18px rgba(244,162,40,.7)}
@keyframes jbPulso{0%,100%{transform:scale(.9)}50%{transform:scale(1.12)}}
.jb-etq{background:rgba(10,13,18,.92);color:#f0f6fc;border:1px solid rgba(240,246,252,.18);border-radius:8px;padding:4px 10px;font:600 12px Inter,system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.5)}
.jb-pieza .jb-etq{border-color:#f4a228}
.jb-mano{font-size:26px;animation:jbMano 1s ease-in-out infinite;filter:drop-shadow(0 2px 3px rgba(0,0,0,.8))}
@keyframes jbMano{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
#jb-panel{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:45;width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;background:rgba(13,17,23,.95);border:1px solid rgba(244,162,40,.45);border-radius:14px;padding:12px 14px;color:#f0f6fc;font:13px/1.45 Inter,system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.65);display:none}
#jb-panel.on{display:block}
#jb-panel.ancho{width:min(900px,calc(100vw - 24px))}
#jb-panel h3{margin:0 0 2px;font-size:15px;color:#f4a228}
#jb-panel h4{margin:8px 0 4px;font-size:13px;color:#f0f6fc}
#jb-panel .jb-sub{color:#8b949e;font-size:12px;margin-bottom:6px}
#jb-panel .jb-cab{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:#8b949e}
#jb-panel .jb-cab b{color:#f4a228;font-size:14px}
#jb-panel .jb-barra{height:8px;border-radius:4px;background:rgba(255,255,255,.08);overflow:hidden;margin:6px 0 8px}
#jb-panel .jb-barra i{display:block;height:100%;width:0;background:#f4a228;transition:width .4s}
#jb-panel .jb-que{font-size:13px;color:#f0f6fc;margin:4px 0}
#jb-panel .jb-dato{background:rgba(56,139,253,.12);border-left:3px solid #388bfd;padding:6px 8px;border-radius:4px;font-size:12px;color:#c9d1d9;margin:6px 0}
#jb-panel .jb-bot{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
#jb-panel button{flex:1;min-width:110px;padding:8px 10px;border-radius:8px;border:1px solid rgba(240,246,252,.18);background:rgba(22,27,34,.9);color:#f0f6fc;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}
#jb-panel button:hover{border-color:#f4a228}
#jb-panel button:focus-visible,#jb-panel input:focus-visible{outline:2px solid #388bfd;outline-offset:2px}
#jb-panel button.prim{background:#f4a228;color:#000;border-color:#f4a228}
#jb-panel .jb-ops{display:flex;flex-direction:column;gap:6px;margin-top:6px}
#jb-panel .jb-ops button{text-align:left;font-weight:500}
#jb-panel .jb-ops button.bien{background:rgba(46,160,67,.25);border-color:#2ea043}
#jb-panel .jb-ops button.mal{background:rgba(218,54,51,.18);border-color:#da3633}
#jb-panel .jb-msg{min-height:18px;font-size:12px;color:#7ee787;margin-top:4px}
#jb-panel .jb-msg.aviso{color:#ffb347}
#jb-panel label{display:block;font-size:12px;color:#8b949e;margin-top:6px}
#jb-panel input{width:100%;box-sizing:border-box;margin-top:3px;padding:8px;border-radius:8px;border:1px solid rgba(240,246,252,.18);background:#0d1117;color:#f0f6fc;font:13px Inter,system-ui,sans-serif}
#jb-panel table{width:100%;border-collapse:collapse;font-size:11px;margin-top:4px}
#jb-panel th,#jb-panel td{border-bottom:1px solid rgba(240,246,252,.1);padding:4px 5px;text-align:left}
#jb-panel th{color:#8b949e;font-weight:600}
#jb-panel .jb-pill{display:inline-block;padding:1px 7px;border-radius:10px;background:rgba(244,162,40,.18);color:#f4a228;font-size:11px}
@media (max-width:700px){#jb-panel{top:auto;bottom:8px;max-height:58vh}}
body.jb-on .ui-layer,body.jb-on #drv-panel,body.jb-on .drv-hud,body.jb-on .drv-top{display:none!important}`;
    document.head.appendChild(css);
    const capa = this.capa = document.createElement('div'); capa.id = 'jb-capa';
    capa.innerHTML = '<svg><path id="jb-linea" d=""/></svg>' +
      '<div class="jb-marca jb-destino" id="jb-destino"><div class="jb-aro"></div><div class="jb-etq">AQUÍ VA</div></div>' +
      '<div class="jb-marca jb-pieza" id="jb-pieza"><div class="jb-mano">👇</div><div class="jb-aro"></div><div class="jb-etq" id="jb-pieza-etq">Arrástrame o tócame</div></div>';
    document.body.appendChild(capa);
    const p = this.panel = document.createElement('div'); p.id = 'jb-panel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-live', 'polite');
    document.body.appendChild(p);
    this.$linea = capa.querySelector('#jb-linea'); this.$dest = capa.querySelector('#jb-destino'); this.$pieza = capa.querySelector('#jb-pieza');
    this.$aroDest = this.$dest.querySelector('.jb-aro'); this.$piezaEtq = capa.querySelector('#jb-pieza-etq');
    window.addEventListener('keydown', (e) => {
      if (!this.activo || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape') { this.salir(); return; }
      if (this.estado === 'flotando' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); this._volar(true); return; }
      if (this.estado === 'flotando' && (e.key === 'ArrowLeft' || e.key === 'Backspace')) { e.preventDefault(); this._anterior(); return; }
      if (this.estado === 'pregunta' && /^[1-3]$/.test(e.key)) { const b = this.panel.querySelectorAll('.jb-ops button')[+e.key - 1]; if (b) b.click(); return; }
      if (this.estado === 'respondida' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this._accion('siguiente'); }
    });
  }

  _panel(h, ancho = false) {
    this.panel.innerHTML = h; this.panel.classList.toggle('ancho', !!ancho);
    this.panel.querySelectorAll('[data-acc]').forEach((b) => b.addEventListener('click', () => this._accion(b.dataset.acc, b)));
    this.panel.querySelectorAll('form').forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); this._accion(f.dataset.acc, f); }));
  }
  _msg(t, aviso = false) { const e = this.panel.querySelector('.jb-msg'); if (e) { e.textContent = t; e.classList.toggle('aviso', aviso); } }
  async _accion(a, el) {
    try {
      if (a === 'salir') return this.salir();
      if (a === 'empezar') return this._empezar(false);
      if (a === 'continuar') return this._empezar(true);
      if (a === 'colocar') return this._volar(true);
      if (a === 'anterior') return this._anterior();
      if (a === 'siguiente') { if (this.estado === 'respondida') { this.estado = 'pausa'; this._t = 1; } return; }
      if (a === 'otra') { this._borrarProgreso(); this.salir(); return this.entrar(); }
      if (a === 'cuenta') return this._pantallaCuenta();
      if (a === 'inicio') return this._pantallaInicio();
      if (a === 'cerrar-sesion') { this.cuentas.salir(); return this._pantallaInicio(); }
      if (a === 'admin') return this._pantallaAdmin();
      if (a === 'entrar' || a === 'registrar') {
        const f = el.closest ? el.closest('form') || el : el, u = f.querySelector('[name=usuario]').value.trim(), c = f.querySelector('[name=contrasena]').value;
        const accion = a === 'registrar' || (f.dataset && f.dataset.modo === 'registrar') ? 'registrar' : 'entrar';
        this._msg('Un momento…');
        const r = accion === 'registrar' ? await this.cuentas.registrar(u, c) : await this.cuentas.entrar(u, c);
        if (!r.ok) { this._msg(r.error, true); return; }
        return this._pantallaInicio(accion === 'registrar' && r.usuario.rol === 'admin' ? 'Cuenta creada. Por ser la primera cuenta de este equipo, eres el ADMINISTRADOR: puedes ver las cuentas y los puntajes de todos.' : `¡Hola, ${r.usuario.usuario}!`);
      }
      if (a === 'guardar-nombre') return this._guardarResultado(el);
      if (a && a.startsWith('resp-')) return this._responder(+a.slice(5), el);
    } catch (e) { this._msg('Algo fallo: ' + (e && e.message || e), true); }
  }

  // ------------------------------------------------------------------ pantallas
  _cabeceraCuenta() {
    const u = this.cuentas.usuario;
    return u ? `<div class="jb-cab"><span>Jugando como <b>${html(u.usuario)}</b> ${u.rol === 'admin' ? '<span class="jb-pill">administrador</span>' : ''}</span><span>${this.cuentas.sql ? 'Guardado en PostgreSQL + navegador' : 'Guardado en este navegador'}</span></div>`
      : '<div class="jb-cab"><span>Jugando como <b>invitado</b></span><span>Inicia sesión para guardar tus puntajes con tu usuario</span></div>';
  }
  _pantallaInicio(aviso = '') {
    this.estado = 'intro'; this.capa.classList.remove('on');
    const prog = this._leerProgreso(), u = this.cuentas.usuario, n = this.bloques.length;
    const puedeContinuar = prog && prog.idx > 0 && prog.idx < n;
    this._panel(`<h3>🛠️ Arma tu Camaro desde cero</h3>${this._cabeceraCuenta()}
      <div class="jb-sub">El taller está vacío. Vas a armar el Chevrolet Camaro 2017 en <b>${n} pasos</b>, como en una planta armadora: primero el chasis y al final las luces.</div>
      <div class="jb-dato">En cada paso la cámara se acerca a la pieza y te explica <b>qué es</b> y <b>para qué sirve</b>. Arrástrala hasta el <b>círculo verde</b> (o tócala una vez) y luego responde una pregunta. <b>No se puede perder:</b> si aciertas sumas puntos (+${PUNTOS.acierto}), si no, te explicamos la respuesta y sigues. Colocar la pieza tú mismo da +${PUNTOS.colocarTu}. Máximo: ${PUNTAJE_MAXIMO} puntos.</div>
      ${aviso ? `<div class="jb-msg">${html(aviso)}</div>` : '<div class="jb-msg"></div>'}
      <div class="jb-bot">${puedeContinuar ? `<button data-acc="continuar" class="prim">Continuar (paso ${prog.idx + 1} de ${n} · ${prog.puntos} pts)</button><button data-acc="empezar">Empezar de nuevo</button>` : '<button data-acc="empezar" class="prim">¡Empezar!</button>'}</div>
      <div class="jb-bot">${u ? `${u.rol === 'admin' ? '<button data-acc="admin">Ver cuentas y puntajes (admin)</button>' : ''}<button data-acc="cerrar-sesion">Cerrar sesión</button>` : '<button data-acc="cuenta">Iniciar sesión / crear cuenta</button>'}<button data-acc="salir">Salir</button></div>`);
  }
  _pantallaCuenta() {
    this.estado = 'cuenta';
    this._panel(`<h3>👤 Tu cuenta</h3>
      <div class="jb-sub">Con una cuenta tus puntajes quedan guardados con tu usuario. La contraseña no se guarda tal cual: solo una huella cifrada (hash). <b>La primera cuenta que se crea en este equipo es la del administrador</b> (por ejemplo, el profesor).</div>
      <form data-acc="entrar" data-modo="entrar" autocomplete="on">
        <label>Usuario <input name="usuario" autocomplete="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_.\\-]{3,24}"></label>
        <label>Contraseña <input name="contrasena" type="password" autocomplete="current-password" required minlength="6" maxlength="72"></label>
        <div class="jb-msg"></div>
        <div class="jb-bot"><button type="submit" class="prim">Iniciar sesión</button><button type="button" data-acc="registrar">Crear cuenta nueva</button></div>
      </form>
      <div class="jb-bot"><button data-acc="inicio">Volver (jugar como invitado)</button></div>`);
    const i = this.panel.querySelector('input'); if (i) setTimeout(() => i.focus(), 50);
  }
  async _pantallaAdmin() {
    this.estado = 'admin'; this._panel('<h3>Panel del administrador</h3><div class="jb-msg">Cargando…</div>', true);
    const r = await this.cuentas.panelAdmin();
    if (!r.ok) { this._panel(`<h3>Panel del administrador</h3><div class="jb-msg aviso">${html(r.error)}</div><div class="jb-bot"><button data-acc="inicio">Volver</button></div>`); return; }
    const filasU = r.usuarios.map((u) => `<tr><td>${html(u.usuario)}</td><td>${html(u.rol)}</td><td>${fecha(u.creado)}</td><td>${u.ultimo_acceso ? fecha(u.ultimo_acceso) : '—'}</td></tr>`).join('');
    const filasP = r.partidas.slice(0, 200).map((p) => `<tr><td>${html(p.nombre)}</td><td>${html(p.usuario || 'invitado')}</td><td><b>${p.puntaje}</b></td><td>${p.aciertos}/${p.preguntas}</td><td>${tiempo(p.duracion_s || 0)}</td><td>${fecha(p.jugada)}</td></tr>`).join('');
    this._panel(`<h3>Panel del administrador</h3><div class="jb-sub">Fuente: ${html(r.fuente)} · ${r.usuarios.length} cuentas · ${r.partidas.length} partidas. Se muestran los datos guardados en este equipo.</div>
      <h4>Cuentas</h4><table><thead><tr><th>Usuario</th><th>Rol</th><th>Creada</th><th>Último acceso</th></tr></thead><tbody>${filasU || '<tr><td colspan="4">Sin cuentas</td></tr>'}</tbody></table>
      <h4>Partidas</h4><table><thead><tr><th>Nombre elegido</th><th>Cuenta</th><th>Puntaje</th><th>Aciertos</th><th>Tiempo</th><th>Fecha</th></tr></thead><tbody>${filasP || '<tr><td colspan="6">Sin partidas</td></tr>'}</tbody></table>
      <div class="jb-bot"><button data-acc="inicio" class="prim">Volver</button></div>`, true);
  }
  _pintarPaso() {
    const b = this.bloques[this.idx]; if (!b) return; const I = b.info, n = this.bloques.length;
    this._panel(`<div class="jb-cab"><span>Paso <b>${this.idx + 1}</b> de ${n}</span><span>Puntos: <b>${this.puntos}</b></span></div>
      <div class="jb-barra"><i style="width:${Math.round(100 * this.idx / n)}%"></i></div>
      <h3>${html(I.nombre)}</h3>
      <div class="jb-que"><b>¿Qué es?</b> ${html(I.que)}</div>
      <div class="jb-dato">💡 ${html(I.dato)}</div>
      <div class="jb-sub"><b>Arrastra la pieza naranja hasta el círculo verde</b>, o tócala una vez y se coloca sola.</div>
      <div class="jb-msg"></div>
      ${this._pagados.has(this.idx) ? '<div class="jb-sub">🔁 Repaso: este paso ya sumó sus puntos.</div>' : ''}
      <div class="jb-bot">${this.idx > 0 ? '<button data-acc="anterior" title="Atajo: flecha izquierda">⬅ Paso anterior</button>' : ''}<button data-acc="colocar">Colocar por mí (Espacio)</button><button data-acc="salir">Guardar y salir</button></div>`);
  }
  /** v7.8.2: regresa al paso anterior. Quita la pieza de ese paso para volver a colocarla; no se suman puntos dos veces. */
  _anterior() {
    if (this.estado !== 'flotando' || this.idx <= 0) return;
    const b = this.bloques[this.idx]; this._W.set(0, 0, 0); this._aplicar(b);
    for (const r of b.piezas) { r.m.position.copy(r.base); r.last = null; r.m.visible = false; }
    this._arr = null; this.A.controls.enabled = true;
    this.idx--; this._guardarProgreso(this.idx); this._siguiente();
  }
  _pregunta() {
    const b = this.bloques[this.idx], q = b.info.pregunta, ord = orden(q.opciones.length, this.idx + 7);
    this.estado = 'pregunta'; this._ord = ord;
    this._panel(`<div class="jb-cab"><span>Paso <b>${this.idx + 1}</b> de ${this.bloques.length}</span><span>Puntos: <b>${this.puntos}</b></span></div>
      <h3>❓ ${html(q.texto)}</h3><div class="jb-sub">Si aciertas: +${PUNTOS.acierto} puntos. Si no, no pasa nada: te explicamos y sigues.</div>
      <div class="jb-ops">${ord.map((k, i) => `<button data-acc="resp-${k}">${i + 1}. ${html(q.opciones[k])}</button>`).join('')}</div>
      <div class="jb-msg"></div>`);
  }
  _responder(k, el) {
    if (this.estado !== 'pregunta') return; const b = this.bloques[this.idx], q = b.info.pregunta, bien = k === q.correcta;
    const repaso = this._pagados.has(this.idx); this.estado = 'respondida';
    if (!repaso) { this.respondidas++; if (bien) { this.aciertos++; this.puntos += PUNTOS.acierto; } this._pagados.add(this.idx); }
    this.panel.querySelectorAll('.jb-ops button').forEach((x) => { x.disabled = true; const kk = +x.dataset.acc.slice(5); if (kk === q.correcta) x.classList.add('bien'); else if (x === el) x.classList.add('mal'); });
    const box = document.createElement('div'); box.className = 'jb-dato';
    box.innerHTML = (bien ? `<b>¡Correcto!${repaso ? '' : ` +${PUNTOS.acierto} puntos.`}</b> ` : '<b>No pasa nada.</b> La respuesta es la marcada en verde. ') + html(q.explicacion);
    this.panel.appendChild(box);
    const bot = document.createElement('div'); bot.className = 'jb-bot'; bot.innerHTML = `<button data-acc="siguiente" class="prim">${this.idx + 1 < this.bloques.length ? 'Siguiente pieza (Enter)' : 'Ver mi resultado'}</button>`;
    bot.querySelector('button').addEventListener('click', () => this._accion('siguiente')); this.panel.appendChild(bot);
    const cab = this.panel.querySelector('.jb-cab b:last-child'); if (cab) cab.textContent = this.puntos;
    this._sonido(!bien ? 'suave' : 'bien'); this._guardarProgreso(this.idx + 1);
    this._plat('pregunta', { paso_id: b.info.id, pregunta: q, correcta: bien, respuesta: k, repaso });
  }

  // ------------------------------------------------------------------ entrar / salir
  entrar() {
    const A = this.A; if (this.activo || !A.meshes || !A.meshes.length) return;
    if (A.plataforma && !A.plataforma.puede('T')) { A.plataforma.avisar('T'); return; }   // Ruta STEAM: la fase T se abre al completar M, S y E
    try { if (A.taller && A.taller.activo) A.taller.salir(); } catch (e) { /* sigue */ }
    try { if (A.drive && A.drive.active) A.drive.setMode('studio'); } catch (e) { /* sigue */ }
    try { if (A.isAnimating) A.isAnimating = false; if ((A.explosionRatio || 0) > 0 && this.h.applyExplosion) this.h.applyExplosion(0); } catch (e) { /* sigue */ }
    if (!this.cuentas.db && A.db) this.cuentas.db = A.db;
    const P3 = A.parts3d; this._cullPrev = P3 ? P3.cullBay : undefined; if (P3) { P3.cullBay = false; P3._cullT = 1; }   // motor y vano visibles durante el juego
    this._prepararBloques();
    if (!this.bloques.length) return;
    this._pagados = new Set();
    this.activo = true; this._guardado = false; this._resultado = null; this.idx = 0; this.puntos = 0; this.aciertos = 0; this.respondidas = 0; this.ayudas = 0; this.propias = 0; this.tPrevio = 0;
    for (const b of this.bloques) for (const r of b.piezas) r.m.visible = false;   // ¡el auto empieza vacio!
    document.body.classList.add('jb-on'); this.panel.classList.add('on');
    this._camPrev = { p: A.camera.position.clone(), t: A.controls.target.clone() };
    this._encuadrar(V().set(0, 0.6, 0), 6.2, 1.2);
    this._pantallaInicio();
    this._instalarPuntero();
  }

  salir() {
    if (!this.activo) return; const A = this.A;
    if (this.estado !== 'fin' && this.estado !== 'intro' && this.estado !== 'cuenta' && this.estado !== 'admin') this._guardarProgreso(this.estado === 'respondida' || this.estado === 'pausa' ? this.idx + 1 : this.idx);
    this.activo = false; this.estado = null;
    for (const b of this.bloques) for (const r of b.piezas) { r.m.position.copy(r.base); r.m.visible = r.vis; }
    const P3 = A.parts3d; if (P3 && this._cullPrev !== undefined) { P3.cullBay = this._cullPrev; P3._cullT = 1; }
    document.body.classList.remove('jb-on'); this.panel.classList.remove('on'); this.capa.classList.remove('on');
    if (this._arr) { this._arr = null; A.controls.enabled = true; }
    if (this._camPrev) { this._tween = { p0: A.camera.position.clone(), t0: A.controls.target.clone(), p1: this._camPrev.p, t1: this._camPrev.t, t: 0, d: 0.8 }; }
    this.bloques = []; if (A.renderer.poke) A.renderer.poke(1200);
  }

  _empezar(continuar) {
    if (this.estado !== 'intro') return;
    const prog = continuar ? this._leerProgreso() : null;
    if (prog && prog.idx > 0 && prog.idx < this.bloques.length) {
      this.idx = prog.idx; this.puntos = prog.puntos | 0; this.aciertos = prog.aciertos | 0; this.respondidas = prog.respondidas | 0; this.ayudas = prog.ayudas | 0; this.propias = prog.propias | 0; this.tPrevio = prog.segundos || 0;
      for (let i = 0; i < this.idx; i++) for (const r of this.bloques[i].piezas) { r.m.visible = r.vis; r.m.position.copy(r.base); }
      this._pagados = new Set(Array.from({ length: this.idx }, (_, i) => i));
    } else { this._pagados = new Set(); this._borrarProgreso(); this.idx = 0; this.puntos = 0; this.aciertos = 0; this.respondidas = 0; this.ayudas = 0; this.propias = 0; this.tPrevio = 0; }
    this.t0 = performance.now(); this._siguiente();
  }
  /** avisa a la capa de plataforma (telemetria estandar y Ruta STEAM); si no existe, no hace nada */
  _plat(tipo, d) { try { if (this.A.plataforma) this.A.plataforma.alJuego(tipo, d); } catch (e) { /* la plataforma es opcional */ } }
  _segundos() { return this.tPrevio + (this.t0 ? (performance.now() - this.t0) / 1000 : 0); }

  // ------------------------------------------------------------------ progreso en localStorage
  _leerProgreso() { try { const v = localStorage.getItem(K_PROGRESO); const p = v ? JSON.parse(v) : null; return p && p.total === this.bloques.length ? p : null; } catch (e) { return null; } }
  _guardarProgreso(idx) {
    try { localStorage.setItem(K_PROGRESO, JSON.stringify({ idx, total: this.bloques.length, puntos: this.puntos, aciertos: this.aciertos, respondidas: this.respondidas, ayudas: this.ayudas, propias: this.propias, segundos: Math.round(this._segundos()), usuario: this.cuentas.usuario ? this.cuentas.usuario.usuario : null, guardado: new Date().toISOString() })); } catch (e) { /* almacenamiento bloqueado: se juega igual */ }
  }
  _borrarProgreso() { try { localStorage.removeItem(K_PROGRESO); } catch (e) { /* */ } }

  // ------------------------------------------------------------------ bloques (42 pasos)
  _prepararBloques() {
    const A = this.A, mapa = new Map(), c = V();
    for (const m of A.meshes) {
      if (!m || !m.isMesh || m.visible === false || !m.parent) continue;
      const g = m.geometry; if (!g || !g.attributes || !g.attributes.position) continue;
      if (!g.boundingSphere && g.computeBoundingSphere) g.computeBoundingSphere();
      m.updateWorldMatrix(true, false);
      const bs = g.boundingSphere; c.copy(bs ? bs.center : V()).applyMatrix4(m.matrixWorld);
      const id = pasoDe(m.userData || {}, m.name, c); if (!mapa.has(id)) mapa.set(id, { id, piezas: [], min: V().set(1e9, 1e9, 1e9), max: V().set(-1e9, -1e9, -1e9) });
      const b = mapa.get(id);
      b.piezas.push({ m, base: m.position.clone(), last: null, vis: m.visible });
      if (!g.boundingBox && g.computeBoundingBox) g.computeBoundingBox(); const bb = g.boundingBox;   // caja real de la pieza (8 esquinas en el mundo)
      if (bb) { for (let i = 0; i < 8; i++) { this._tmp.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m.matrixWorld); b.min.min(this._tmp); b.max.max(this._tmp); } }
      else { b.min.min(c); b.max.max(c); }
    }
    this.bloques = PASOS.filter((p) => mapa.has(p.id)).map((p) => {
      const b = mapa.get(p.id); b.info = p; b.centro = V().addVectors(b.min, b.max).multiplyScalar(0.5); b.radio = Math.max(0.2, this._tmp.subVectors(b.max, b.min).length() * 0.5); return b;
    });
  }

  _siguiente() {
    const A = this.A, b = this.bloques[this.idx];
    if (!b) { this._fin(); return; }
    for (const r of b.piezas) r.m.visible = r.vis;
    // donde flota: hacia la camara (siempre a la vista), un poco arriba y a un lado; mas cerca cuanto mas chica es la pieza
    const cam = A.camera.position, dir = V().subVectors(cam, b.centro); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(1, 0, 1); dir.normalize();
    const lado = V().set(-dir.z, 0, dir.x).multiplyScalar((b.centro.x * dir.z - b.centro.z * dir.x > 0 ? 1 : -1) * Math.min(0.6, 0.15 + b.radio * 0.25));
    b.espera = V().copy(dir).multiplyScalar(0.55 + b.radio * 0.9).add(lado).add(V().set(0, 0.2 + b.radio * 0.35, 0));
    this._W.copy(b.espera); this.estado = 'flotando'; this._t = 0;
    const medio = V().copy(b.centro).addScaledVector(b.espera, 0.5);
    // la camara se ACERCA a la pieza: distancia proporcional a su tamaño (piezas chicas = acercamiento grande)
    this._encuadrar(medio, Math.min(9, Math.max(1.7, b.radio * 2.6 + b.espera.length() * 0.5 + 0.8)), 1.0);
    this._pintarPaso(); this.capa.classList.add('on'); this._aplicar(b);
  }

  /** La pieza vuela sola a su sitio (clic o "Colocar por mi"). */
  _volar(ayuda) {
    if (this.estado !== 'flotando' && this.estado !== 'arrastrando') return;
    this._conAyuda = !!ayuda; this.estado = 'volando'; this._t = 0; this._W0 = this._W.clone(); this._arr = null; this.A.controls.enabled = true;
    this.capa.classList.remove('on');
  }

  _colocado() {
    const b = this.bloques[this.idx]; this._W.set(0, 0, 0); this._aplicar(b);
    for (const r of b.piezas) { r.m.position.copy(r.base); r.last = null; }
    const repaso = this._pagados.has(this.idx);   // v7.8.2: al regresar a un paso ya hecho no se vuelve a sumar
    if (!repaso) { if (this._conAyuda) { this.ayudas++; this.puntos += PUNTOS.colocarAyuda; } else { this.propias++; this.puntos += PUNTOS.colocarTu; } }
    this._plat('colocado', { paso_id: b.info.id, pieza: b.info.nombre, ayuda: !!this._conAyuda, puntos: this._conAyuda ? PUNTOS.colocarAyuda : PUNTOS.colocarTu, n: this.idx + 1, puntaje: this.puntos });
    this._sonido('pieza'); this._pregunta();
  }

  _fin() {
    this.estado = 'fin'; this.capa.classList.remove('on'); this._borrarProgreso();
    const seg = Math.round(this._segundos()), n = this.bloques.length; this._resultado = { puntaje: this.puntos, aciertos: this.aciertos, preguntas: this.respondidas, pasos: n, duracion_s: seg, propias: this.propias, ayudas: this.ayudas };
    this._plat('fin', this._resultado);
    const pct = this.puntos / PUNTAJE_MAXIMO, estrellas = pct >= 0.85 ? 3 : pct >= 0.6 ? 2 : 1, u = this.cuentas.usuario;
    this._encuadrar(V().set(0, 0.7, 0), 6.6, 1.4); this._sonido('fin');
    this._panel(`<h3>🏁 ¡Armaste tu Camaro!</h3>${this._cabeceraCuenta()}
      <div class="jb-cab"><span>${'⭐'.repeat(estrellas)}${'☆'.repeat(3 - estrellas)}</span><span>Puntaje: <b>${this.puntos}</b> de ${PUNTAJE_MAXIMO}</span></div>
      <div class="jb-sub">${n} pasos en ${tiempo(seg)} · ${this.aciertos} de ${this.respondidas} preguntas correctas · ${this.propias} piezas colocadas por ti${this.ayudas ? `, ${this.ayudas} con ayuda` : ''}.</div>
      <form data-acc="guardar-nombre"><label>Escribe el nombre que quieras para tu puntaje <input name="nombre" maxlength="30" required value="${html(u ? u.usuario : '')}" placeholder="Ej. El Rayo"></label>
      <div class="jb-msg"></div><div class="jb-bot"><button type="submit" class="prim">Guardar mi puntaje</button></div></form>
      <div class="jb-dato">Así se arma en una planta real: primero la estructura, luego lo que la mueve (tren motriz, motor, frenos y ruedas), después lo de adentro y al final lo que lo cubre y lo hace visible.</div>
      <div class="jb-bot"><button data-acc="otra">Jugar otra vez</button>${u && u.rol === 'admin' ? '<button data-acc="admin">Ver cuentas y puntajes</button>' : ''}<button data-acc="salir">Salir y explorar el auto</button></div>`);
    const i = this.panel.querySelector('input[name=nombre]'); if (i) setTimeout(() => i.focus(), 60);
  }
  async _guardarResultado(f) {
    if (!this._resultado || this._guardado) return; const nombre = (f.querySelector('[name=nombre]').value || '').trim(); if (!nombre) { this._msg('Escribe un nombre.', true); return; }
    this._guardado = true; this._msg('Guardando…');
    const r = await this.cuentas.guardarPartida({ ...this._resultado, nombre }); const top = await this.cuentas.mejores(10);
    const filas = top.map((p, i) => `<tr${p.id === r.partida.id ? ' style="background:rgba(244,162,40,.15)"' : ''}><td>${i + 1}</td><td>${html(p.nombre)}</td><td><b>${p.puntaje}</b></td><td>${p.aciertos}/${p.preguntas}</td><td>${tiempo(p.duracion_s || 0)}</td></tr>`).join('');
    f.outerHTML = `<div class="jb-msg">¡Listo! Puntaje guardado como “${html(r.partida.nombre)}” ${r.enBD ? 'en PostgreSQL y en este navegador' : 'en este navegador'}.</div>
      <h4>🏆 Mejores puntajes</h4><table><thead><tr><th>#</th><th>Nombre</th><th>Puntaje</th><th>Aciertos</th><th>Tiempo</th></tr></thead><tbody>${filas}</tbody></table>`;
  }

  // ------------------------------------------------------------------ desplazamiento de un bloque completo (en coordenadas de mundo)
  _aplicar(b) {
    const W = this._W, cache = new Map(), p = this._tmp2;
    for (const r of b.piezas) {
      const m = r.m, par = m.parent; if (!par) continue;
      if (r.last && !m.position.equals(r.last)) r.base.copy(m.position);   // otro sistema movio la pieza: esa es su nueva posicion base
      let L = cache.get(par);
      if (!L) {
        par.updateWorldMatrix(true, false); const inv = new B3.Matrix4().copy(par.matrixWorld).invert();
        const z = V().set(0, 0, 0).applyMatrix4(inv);
        L = { x: V().set(1, 0, 0).applyMatrix4(inv).sub(z), y: V().set(0, 1, 0).applyMatrix4(inv).sub(z), z: V().set(0, 0, 1).applyMatrix4(inv).sub(z) }; cache.set(par, L);
      }
      p.copy(r.base).addScaledVector(L.x, W.x).addScaledVector(L.y, W.y).addScaledVector(L.z, W.z);
      m.position.copy(p); if (!r.last) r.last = V(); r.last.copy(p);
    }
  }

  // ------------------------------------------------------------------ camara
  _encuadrar(objetivo, dist, d) {
    const A = this.A, dir = V().subVectors(A.camera.position, A.controls.target); if (dir.lengthSq() < 1e-6) dir.set(0.6, 0.3, 0.7); dir.normalize();
    if (dir.y < 0.18) { dir.y = 0.18; dir.normalize(); }
    const t1 = objetivo.clone(); t1.y += dist * 0.07;   // el panel de arriba ocupa espacio: el auto se encuadra un poco mas abajo
    this._tween = { p0: A.camera.position.clone(), t0: A.controls.target.clone(), p1: V().copy(t1).addScaledVector(dir, dist), t1, t: 0, d };
  }

  // ------------------------------------------------------------------ puntero (arrastrar / tocar)
  _instalarPuntero() {
    if (this._punteroListo) return; this._punteroListo = true;
    const cont = document.getElementById('canvas-container') || this.A.renderer.domElement, opt = { capture: true };
    cont.addEventListener('pointerdown', (e) => this._down(e), opt);
    window.addEventListener('pointermove', (e) => this._move(e), opt);
    window.addEventListener('pointerup', (e) => this._up(e), opt);
    cont.addEventListener('click', (e) => { if (this.activo && performance.now() < (this._tragarClic || 0)) { e.stopImmediatePropagation(); e.preventDefault(); } }, opt);
    cont.addEventListener('dblclick', (e) => { if (this.activo) { e.stopImmediatePropagation(); e.preventDefault(); } }, opt);
  }
  _pantalla(v, out) {
    const A = this.A, r = A.renderer.domElement.getBoundingClientRect(); this._tmp.copy(v).project(A.camera);
    out.x = r.left + (this._tmp.x * 0.5 + 0.5) * r.width; out.y = r.top + (-this._tmp.y * 0.5 + 0.5) * r.height; out.z = this._tmp.z; return out;
  }
  _centroActual(b, out) { return out.copy(b.centro).add(this._W); }
  _radioPantalla(b) {
    const A = this.A, c = this._centroActual(b, V()), s0 = this._pantalla(c, { x: 0, y: 0 }), up = V().setFromMatrixColumn(A.camera.matrixWorld, 1);
    const s1 = this._pantalla(c.addScaledVector(up, b.radio), { x: 0, y: 0 }); return Math.hypot(s1.x - s0.x, s1.y - s0.y);
  }
  _down(e) {
    if (!this.activo || (this.estado !== 'flotando') || e.button !== 0) return;
    const b = this.bloques[this.idx]; if (!b) return;
    const c = this._pantalla(this._centroActual(b, V()), { x: 0, y: 0 }), rp = Math.max(70, Math.min(260, this._radioPantalla(b) * 0.9));
    if (Math.hypot(e.clientX - c.x, e.clientY - c.y) > rp) return;   // no tocaste la pieza: la camara sigue funcionando normal
    e.stopImmediatePropagation(); e.preventDefault();
    this.A.controls.enabled = false; this.estado = 'arrastrando';
    const pc = this._rayoAPlano(e, this._centroActual(b, V())), d0 = this._pantalla(b.centro, { x: 0, y: 0 });
    this._arr = { x: e.clientX, y: e.clientY, movio: false, agarre: pc ? V().subVectors(this._centroActual(b, V()), pc) : V(), plano: this._centroActual(b, V()), dist0: Math.max(40, Math.hypot(e.clientX - d0.x, e.clientY - d0.y)) };
    try { e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (er) { /* */ }
  }
  _rayoAPlano(e, punto) {
    const A = this.A, r = A.renderer.domElement.getBoundingClientRect(); this._ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this._ray.setFromCamera(this._ndc, A.camera); const O = this._ray.ray.origin, D = this._ray.ray.direction;
    const n = V().setFromMatrixColumn(A.camera.matrixWorld, 2);
    const den = D.dot(n); if (Math.abs(den) < 1e-5) return null; const t = V().subVectors(punto, O).dot(n) / den; if (t <= 0) return null;
    return V().copy(O).addScaledVector(D, t);
  }
  _move(e) {
    if (!this.activo || !this._arr || this.estado !== 'arrastrando') return;
    e.stopImmediatePropagation(); const a = this._arr; if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 6) a.movio = true; if (!a.movio) return;
    const b = this.bloques[this.idx], p1 = this._rayoAPlano(e, a.plano), p2 = this._rayoAPlano(e, b.centro); if (!p1 || !p2) return;
    // Mientras mas te acercas (en pantalla) al circulo verde, mas "baja" la pieza hacia la profundidad real de su lugar.
    const d = this._pantalla(b.centro, { x: 0, y: 0 }), s = Math.min(1, Math.max(0, 1 - Math.hypot(e.clientX - d.x, e.clientY - d.y) / a.dist0));
    const nuevo = V().copy(p1).add(a.agarre).lerp(V().copy(p2).addScaledVector(a.agarre, 1 - s), s);
    this._W.subVectors(nuevo, b.centro);
    const imanta = this._umbral(b) * 2.2, dw = this._W.length(); if (dw < imanta) this._W.multiplyScalar(0.55 + 0.45 * dw / imanta);   // iman
    this._aplicar(b); if (this.A.renderer.poke) this.A.renderer.poke(400);
  }
  _up(e) {
    if (!this.activo || !this._arr) return; const a = this._arr; this._arr = null; this.A.controls.enabled = true; this._tragarClic = performance.now() + 350;
    e.stopImmediatePropagation();
    if (!a.movio) { this._volar(false); return; }                       // un toque: vuela sola (cuenta como tuya)
    const b = this.bloques[this.idx];
    if (this._cerca(b)) this._volar(false);                             // soltaste cerca: se acomoda
    else { this.estado = 'flotando'; b.espera = this._W.clone(); this._t = 0; this._msg('Casi: acércala más al círculo verde (o toca la pieza para que vuele sola).', true); }
  }
  _umbral(b) { return Math.max(0.3, b.radio * 0.28); }
  _cerca(b) {
    if (this._W.length() < this._umbral(b) * 1.6) return true;
    const a = this._pantalla(this._centroActual(b, V()), { x: 0, y: 0 }), d = this._pantalla(b.centro, { x: 0, y: 0 });
    return Math.hypot(a.x - d.x, a.y - d.y) < Math.max(55, Math.min(140, this._radioPantalla(b) * 0.45));
  }

  // ------------------------------------------------------------------ sonido
  _sonido(tipo) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const ctx = this._ac || (this._ac = new AC()); if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const t0 = ctx.currentTime, notas = tipo === 'fin' ? [523, 659, 784, 1047] : tipo === 'bien' ? [660, 880] : tipo === 'suave' ? [392] : [440, 660];
      notas.forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = i ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + i * 0.09); g.gain.exponentialRampToValueAtTime(0.1, t0 + i * 0.09 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.09 + 0.18); o.connect(g); g.connect(ctx.destination); o.start(t0 + i * 0.09); o.stop(t0 + i * 0.09 + 0.2); });
    } catch (e) { /* sin audio */ }
  }

  // ------------------------------------------------------------------ cuadro
  update(dt) {
    const A = this.A;
    if (this._tween) {   // movimiento suave de camara (tambien al salir)
      const T = this._tween; T.t = Math.min(1, T.t + dt / T.d); const k = facilOut(T.t);
      A.camera.position.lerpVectors(T.p0, T.p1, k); A.controls.target.lerpVectors(T.t0, T.t1, k); if (T.t >= 1) this._tween = null;
    }
    if (!this.activo) return;
    const desde = this.estado === 'intro' || this.estado === 'cuenta' || this.estado === 'admin' ? this.idx : this.idx + 1;
    for (let i = desde; i < this.bloques.length; i++) for (const r of this.bloques[i].piezas) if (r.m.visible) r.m.visible = false;   // lo que falta sigue oculto
    const b = this.bloques[this.idx]; if (!b || !['flotando', 'arrastrando', 'volando', 'pausa'].includes(this.estado)) return;
    this._t += dt;
    if (this.estado === 'flotando') { this._W.copy(b.espera); this._W.y += Math.sin(this._t * 2.6) * Math.min(0.06, b.radio * 0.1); this._aplicar(b); }
    else if (this.estado === 'arrastrando') this._aplicar(b);
    else if (this.estado === 'volando') {
      const k = Math.min(1, this._t / 0.55); this._W.copy(this._W0).multiplyScalar(1 - rebote(k)); this._aplicar(b);
      if (k >= 1) this._colocado();
    } else if (this.estado === 'pausa') { this.idx++; this._siguiente(); return; }
    this._marcas(b);
  }

  _marcas(b) {
    if (!this.capa.classList.contains('on')) return;
    const dst = this._pantalla(b.centro, { x: 0, y: 0, z: 0 }), pc = this._pantalla(this._centroActual(b, V()), { x: 0, y: 0, z: 0 });
    const vis = (s) => s.z < 1;
    this.$dest.style.display = vis(dst) ? '' : 'none'; this.$pieza.style.display = vis(pc) && this.estado !== 'volando' ? '' : 'none';
    this.$dest.style.left = dst.x + 'px'; this.$dest.style.top = dst.y + 'px';
    this.$pieza.style.left = pc.x + 'px'; this.$pieza.style.top = (pc.y - 18) + 'px';
    const cerca = this.estado === 'arrastrando' && this._cerca(b); this.$aroDest.classList.toggle('cerca', cerca);
    const txt = this.estado === 'arrastrando' ? (cerca ? '¡Suéltala!' : 'Llévala al círculo verde') : 'Arrástrame o tócame'; if (this.$piezaEtq.textContent !== txt) this.$piezaEtq.textContent = txt;
    const mx = (dst.x + pc.x) / 2, my = Math.min(dst.y, pc.y) - 60;
    this.$linea.setAttribute('d', vis(dst) && vis(pc) ? `M${pc.x},${pc.y} Q${mx},${my} ${dst.x},${dst.y}` : '');
  }
}
