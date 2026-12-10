/**
 * camara_cine.mjs — v7.6.2 «Modo exhibicion» (attract mode al estilo Forza Motorsport / Gran Turismo).
 *
 * Si nadie toca el simulador durante 30 s, la camara empieza a recorrer el Camaro con tomas cinematograficas:
 *  - planos de 5-7 s con movimiento lento (dolly, paneo, grua) y curva de velocidad suave (ease in-out),
 *  - corte con fundido a negro entre tomas (como las repeticiones de los juegos de autos),
 *  - franjas negras de cine (2.39:1), titulo del auto abajo a la izquierda y aviso para volver,
 *  - se ocultan los menus; cualquier tecla, clic, toque o rueda del raton regresa todo como estaba.
 * Costo: CERO geometria nueva, cero luces. Solo mueve la camara y un par de <div> con CSS.
 * No se activa en conduccion, en el juego de bloques ni con la pestaña oculta.
 */
const ESPERA_S = 30;      // segundos sin actividad antes de empezar
const FUNDIDO_S = 0.45;   // fundido a negro entre tomas

// Tomas: [desde camara], [hasta camara], [mira desde], [mira hasta], duracion, fov. Auto en el origen, frente hacia +z.
const TOMAS = [
  { n: 'Tres cuartos frontal bajo', c0: [2.6, 0.35, 3.6], c1: [3.4, 0.45, 2.4], t0: [0, 0.55, 0.6], t1: [0, 0.6, 0], d: 7, fov: 38 },
  { n: 'Barrido lateral',           c0: [3.1, 0.75, 2.6], c1: [3.1, 0.75, -2.6], t0: [0, 0.6, 1.4], t1: [0, 0.6, -1.4], d: 7, fov: 42 },
  { n: 'Detalle rin delantero',     c0: [1.9, 0.38, 2.1], c1: [1.75, 0.42, 1.05], t0: [0.85, 0.36, 1.45], t1: [0.85, 0.36, 1.45], d: 5.5, fov: 30 },
  { n: 'Trasera baja',              c0: [-1.2, 0.3, -4.6], c1: [1.3, 0.35, -4.4], t0: [0, 0.55, -1.6], t1: [0, 0.6, -1.5], d: 6.5, fov: 36 },
  { n: 'Grua cenital',              c0: [0.2, 3.7, 3.2], c1: [-0.2, 3.7, -3.2], t0: [0, 0.4, 1.0], t1: [0, 0.4, -1.0], d: 7, fov: 50 },
  { n: 'Frente de cerca',           c0: [0.0, 0.55, 4.2], c1: [0.0, 0.7, 3.1], t0: [0, 0.6, 2.0], t1: [0, 0.65, 2.0], d: 5.5, fov: 34 },
  { n: 'Orbita tres cuartos trasero', orbita: { r: 4.3, y: 1.15, a0: -2.4, a1: -0.9 }, t0: [0, 0.6, 0], t1: [0, 0.6, 0], d: 7.5, fov: 40 },
  { n: 'Perfil a ras de piso',      c0: [-3.6, 0.22, 1.4], c1: [-3.6, 0.22, -1.4], t0: [0, 0.45, 0.4], t1: [0, 0.45, -0.4], d: 6.5, fov: 40 },
];

const suave = (x) => x * x * (3 - 2 * x);   // ease in-out
const mez = (a, b, k) => a + (b - a) * k;

export class CamaraCine {
  constructor(A) {
    this.A = A; this.activo = false; this.quieto = 0; this.i = -1; this.t = 0; this.guardado = null; this.orden = [];
    this._css(); this._dom();
    const despierta = () => this.actividad();
    ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, despierta, { passive: true, capture: true }));
  }

  /** Cualquier gesto del usuario: reinicia la cuenta y, si estaba la exhibicion, la cierra. */
  actividad() { this.quieto = 0; if (this.activo) this.salir(); }

  _bloqueado() {
    const A = this.A;
    return (A.drive && A.drive.active) || document.hidden || document.body.classList.contains('jb-on') || A.isAnimating || !A.camera;
  }

  /** Se llama cada cuadro desde el bucle (despues de controls.update). */
  update(dt) {
    if (!this.activo) {
      if (this._bloqueado()) { this.quieto = 0; return; }
      this.quieto += dt; if (this.quieto >= ESPERA_S) this.entrar();
      return;
    }
    if (this._bloqueado()) { this.salir(); return; }
    const A = this.A; A.renderer && A.renderer.poke && A.renderer.poke(400);   // el renderizador no debe "dormirse" mientras corre la toma
    this.t += dt;
    let s = this._toma();
    if (this.t >= s.d) { this._siguiente(); s = this._toma(); }
    const k = suave(Math.min(1, this.t / s.d));
    const cam = A.camera, tg = A.controls.target;
    if (s.orbita) { const o = s.orbita, a = mez(o.a0, o.a1, k); cam.position.set(Math.sin(a) * o.r, o.y, Math.cos(a) * o.r); }
    else cam.position.set(mez(s.c0[0], s.c1[0], k), mez(s.c0[1], s.c1[1], k), mez(s.c0[2], s.c1[2], k));
    tg.set(mez(s.t0[0], s.t1[0], k), mez(s.t0[1], s.t1[1], k), mez(s.t0[2], s.t1[2], k));
    cam.lookAt(tg);
    // fundido: oscurece al final de cada toma y aclara al inicio de la siguiente
    const f = Math.max(0, 1 - this.t / FUNDIDO_S, 1 - (s.d - this.t) / FUNDIDO_S);
    this.negro.style.opacity = String(Math.min(1, f));
  }

  _toma() { return TOMAS[this.orden[this.i]]; }
  _siguiente() {
    this.i++; if (this.i >= this.orden.length) { this._barajar(); this.i = 0; }
    this.t = 0; const s = this._toma(); const cam = this.A.camera;
    if (cam.fov !== undefined) { cam.fov = s.fov; cam.updateProjectionMatrix && cam.updateProjectionMatrix(); }
    this.etiqueta.textContent = s.n;
  }
  _barajar() { this.orden = TOMAS.map((_, j) => j); for (let j = this.orden.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1)); [this.orden[j], this.orden[r]] = [this.orden[r], this.orden[j]]; } }

  entrar() {
    const A = this.A, cam = A.camera, tg = A.controls.target;
    this.guardado = { p: cam.position.clone(), t: tg.clone(), fov: cam.fov, en: A.controls.enabled };
    A.controls.enabled = false; this.activo = true; this._barajar(); this.i = -1; this._siguiente();
    document.body.classList.add('cine-on');
  }

  salir() {
    const A = this.A, g = this.guardado; this.activo = false; this.quieto = 0;
    document.body.classList.remove('cine-on'); this.negro.style.opacity = '0';
    if (g) {
      A.camera.position.copy(g.p); A.controls.target.copy(g.t); A.controls.enabled = g.en !== false;
      if (g.fov !== undefined) { A.camera.fov = g.fov; A.camera.updateProjectionMatrix && A.camera.updateProjectionMatrix(); }
      A.camera.lookAt(g.t);
    }
    A.renderer && A.renderer.poke && A.renderer.poke(600);
  }

  _dom() {
    const d = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; document.body.appendChild(e); return e; };
    d('cine-barra cine-arriba'); d('cine-barra cine-abajo');
    this.negro = d('cine-negro');
    const tit = d('cine-titulo', '<div class="cine-marca">CHEVROLET</div><div class="cine-modelo">CAMARO 1LS · 2017</div><div class="cine-toma"></div>');
    this.etiqueta = tit.querySelector('.cine-toma');
    d('cine-aviso', 'Toca la pantalla o mueve el ratón para volver');
  }

  _css() {
    const s = document.createElement('style');
    s.textContent = `
.cine-barra,.cine-negro,.cine-titulo,.cine-aviso{position:fixed;left:0;right:0;pointer-events:none;z-index:9000;opacity:0;transition:opacity .8s ease}
.cine-barra{height:11vh;background:#000;transition:transform .9s cubic-bezier(.2,.7,.2,1),opacity .4s}
.cine-arriba{top:0;transform:translateY(-100%)}.cine-abajo{bottom:0;transform:translateY(100%)}
.cine-negro{top:0;bottom:0;background:#000;transition:none}
.cine-titulo{left:5vw;right:auto;bottom:14vh;color:#fff;font-family:Inter,system-ui,sans-serif;text-shadow:0 2px 12px rgba(0,0,0,.6)}
.cine-marca{font-size:13px;letter-spacing:.5em;color:#f4a228;font-weight:700}
.cine-modelo{font-size:clamp(22px,3.4vw,44px);font-weight:800;letter-spacing:.06em;line-height:1.1}
.cine-toma{font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#aab6c6;margin-top:6px}
.cine-aviso{bottom:3.5vh;text-align:center;color:#cfd6df;font:500 12px Inter,system-ui,sans-serif;letter-spacing:.08em;animation:cine-late 2.4s ease-in-out infinite}
@keyframes cine-late{50%{opacity:.35}}
body.cine-on .cine-barra{opacity:1;transform:none}
body.cine-on .cine-titulo{opacity:1;transition-delay:.6s}
body.cine-on .cine-aviso{opacity:1}
body.cine-on .ui-layer,body.cine-on #ui-ojo,body.cine-on #telemetria,body.cine-on #ps-panel,body.cine-on .drv-panel{opacity:0 !important;pointer-events:none !important;transition:opacity .6s}
@media (prefers-reduced-motion: reduce){.cine-barra{transition:none}.cine-aviso{animation:none}}`;
    document.head.appendChild(s);
  }
}
