/* global B3 */
/**
 * taller_juego.mjs — Modo jugable "Construye tu Camaro" (interfaz y 3D).
 *
 * Une la lógica de la guía (guia_steam.mjs y guia_carro.mjs) con el simulador. Dos modos:
 *  · «motor»: desarma el motor LTG (36 piezas) y deja las piezas por montar como "fantasmas";
 *  · «carro»: el Camaro completo (12 pasos): cada paso desmonta lo necesario, la pieza que toca brilla en amarillo y las demás del paso se ven como fantasmas;
 *  · 4 herramientas 3D (llave, destornillador, martillo de goma, medidor/torquímetro) que se ARRASTRAN con BABYLON.PointerDragBehavior
 *    desde la bandeja (pegada a la cámara) hasta la pieza que brilla; alternativa sin arrastre: elegir la herramienta y hacer clic en la pieza;
 *  · panel "Construir" (paso, S/T/E/A/M, tareas, pistas), bitácora, telemetría y guardado (módulos logbook.js, telemetry.js y save.js).
 */
import { claveAlumno, identidad, migrarClaveGeneral, alCambiarAlumno } from './identidad.mjs';
import { HERRAMIENTAS, Juego } from './guia_steam.mjs';
import { PASOS_CARRO, TOTAL_TAREAS_CARRO, MontajeCarro } from './guia_carro.mjs';
import { Bitacora } from './js/modules/logbook.js';
import { Telemetria } from './js/modules/telemetry.js';
import { Guardado } from './js/modules/save.js';
import { G, notify } from './camaro_parts_common.mjs';
import { IDS_BANDEJA, materialesHerramienta, geometriaHerramienta } from './herramientas_3d.mjs';
import { leerBinario } from './b3/archivos.mjs';
import { LTG_PARTS } from './camaro_engine_ltg.mjs';

const $ = (id) => document.getElementById(id);
const BJS = () => globalThis.BABYLON;
const SEL_ZONA_MIN = 38;     // radio mínimo (px) de la zona de soltado

// Retroalimentación sonora minima del juego (acierto/error) con WebAudio puro: dos tonos generados por
// codigo, SIN archivos de audio (cero peso extra, cero impacto en el tiempo de carga). Un solo
// AudioContext reutilizado; arranca con el primer gesto del alumno (clic/arrastre de una herramienta o
// pieza), igual que exige la politica de autoplay del navegador (como ya hace camaro_audio.mjs con el
// estereo). Si WebAudio no esta disponible, no truena: el juego sigue igual, solo sin sonido.
let _sfxCtx = null;
function _sfx(acierto) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = _sfxCtx || (_sfxCtx = new AC()); if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t0 = ctx.currentTime, g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.connect(ctx.destination);
    const o = ctx.createOscillator(); o.type = 'sine'; o.connect(g);
    if (acierto) { o.frequency.setValueAtTime(660, t0); o.frequency.setValueAtTime(880, t0 + 0.08); g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22); o.start(t0); o.stop(t0 + 0.23); }
    else { o.frequency.setValueAtTime(190, t0); g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17); o.start(t0); o.stop(t0 + 0.18); }
  } catch (e) { /* sin audio: no interrumpe el juego */ }
}
/** Mitad de la diagonal (X/Y, vista de cámara) del cajón de una geometría: tamaño del aro que debe rodearla. */
function _radioGeo(geo) {
  const pos = geo && geo.attributes && geo.attributes.position; if (!pos || !pos.array || !pos.array.length) return 0.1;
  const a = pos.array; let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < a.length; i += 3) { const x = a[i], y = a[i + 1]; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  return Math.hypot(maxX - minX, maxY - minY) * 0.5;
}

export class TallerJuego {
  /** A: AppState · o: { db, store } */
  constructor(A, o = {}) {
    this.A = A; this.db = o.db || null; this.store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    this.activo = false; this.herrSel = null; this.herramientas = {}; this.tray = null; this._t = 0; this._tVis = 0; this._pulso = 0; this._marcada = null; this._adjuntas = false; this._ultimo = { x: 0, y: 0 }; this._piezaArrastre = null; this._resaltadas = new Set();
    // v7.8.2: bitácora, telemetría y guardados SEPARADOS por alumno, proyecto e intento (antes eran claves generales del equipo)
    this._migrarClavesGenerales();
    this.bitacora = new Bitacora({ store: this.store, db: this.db, clave: claveAlumno('camaro_bitacora_v1') });
    this.telemetria = new Telemetria({ A, db: this.db, store: this.store, clave: claveAlumno('camaro_telemetria_v1') });
    alCambiarAlumno(() => this._cambiarAlumno());
    this.guardado = null; this.juego = null; this.modo = 'motor'; this.juegos = {}; this.guardados = {}; this._marcas = new Map(); this.mc = null;
    this._inicios = { motor: {}, carro: {} };   // v7.8.2: estado al empezar cada paso, para «⬅ Paso anterior»
  }

  // ------------------------------------------------------------------ montaje (una vez, tras cargar el modelo)
  montar() {
    const A = this.A, P3 = A.parts3d; if (!P3 || !P3.S.engine) { console.warn('[juego] el motor 3D no está disponible'); return this; }
    this.E = P3.S.engine; this.asm = this.asmMotor = this.E.asm;
    this.juego = new Juego({ asm: this.asm, instalar: (id) => this._instalar(id), leerMotor: () => this._leerMotor(), onEvento: (e) => this._evento(e) });
    this.guardado = new Guardado({ clave: claveAlumno('camaro_guia_motor_v1'), obtenerEstado: () => this._estado(), aplicarEstado: (e) => this._aplicar(e), store: this.store, db: this.db, extra: () => ({ bitacora: this.bitacora.entradas.length, resumen: this.juego.resumen() }) });
    this.juegos.motor = this.juego; this.guardados.motor = this.guardado;
    this.matMarcador = new B3.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.7, depthWrite: false, depthTest: false });
    this.matFantasma = new B3.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.2, depthWrite: false });
    this._prepararCarro();
    this.listo = this._construirBandeja(); this._ui(); this.guardado.montarLista($('juego-puntos')); this.bitacora.montar($('bitacora-lista')); this.telemetria.montar($('telemetria')).escucharErrores(window);
    this._listeners(); this._refrescar();
    if (this.guardados.motor.data.auto || (this.guardados.carro && this.guardados.carro.data.auto)) this._msg('Hay una partida guardada. Pulsa «Continuar» para seguir donde te quedaste.', 'info');
    window.TallerJuego = this; return this;
  }

  // ------------------------------------------------------------------ modo «Camaro completo»
  /** Crea (una vez) la lógica del Camaro completo y su propio guardado; el motor ya armado es el punto de partida. */
  _prepararCarro() {
    if (this.juegos.carro) return; const P3 = this.A.parts3d;
    try { this.mc = new MontajeCarro(P3); } catch (e) { console.warn('[juego] el modo Camaro completo no está disponible', e); return; }
    const pend = () => { const j = this.juegos.carro, p = j && j.pasoActual(); return new Set(p ? p.tareas.slice(j.tarea).map((t) => t.pieza) : []); };
    this.juegos.carro = new Juego({ pasos: PASOS_CARRO, total: TOTAL_TAREAS_CARRO, asm: this.mc, instalar: (id) => this._instalarCarro(id, pend()), leerMotor: () => this._leerMotor(), onEvento: (e) => this._evento(e, 'carro') });
    this.guardados.carro = new Guardado({ clave: claveAlumno('camaro_juego_carro_v1'), obtenerEstado: () => this._estado(), aplicarEstado: (e) => this._aplicar(e), store: this.store, db: this.db, extra: () => ({ modo: 'carro', resumen: this.juegos.carro.resumen() }) });
  }
  _instalarCarro(id, pendientes) { const r = this.mc.instalarClave(id, pendientes); if (r.ok) this._despuesDeAccion(); return r; }
  _cambiarModo(modo) {
    if (modo === 'carro' && !this.juegos.carro) modo = 'motor';
    this._soltarArrastrePieza();
    this.modo = modo; this.juego = this.juegos[modo]; this.guardado = this.guardados[modo]; this.asm = modo === 'carro' ? this.mc : this.asmMotor;
    this.guardado.montarLista($('juego-puntos'));
  }
  /** Prepara el paso i del Camaro: retira lo necesario (con animación), pone la cámara y muestra el objetivo. */
  _prepararPasoCarro(i) {
    const p = PASOS_CARRO[i]; if (!p) return;
    try { this.mc.prepararPaso(p); } catch (e) { console.warn('[juego] no se pudo preparar el paso', p.n, e); this._msg('No se pudo preparar el paso ' + p.n + ': ' + e.message, 'error'); }
    this._camaraPaso(p); this._despuesDeAccion();
  }
  _camaraPaso(p) { try { this.A.parts3d.cameraPreset(p.camara); } catch (e) { /* vista opcional */ } }
  _idCarro(u) {
    if (!u) return null; if (u.system === 'engine') return 'engine:block';
    const m = u.system === 'wheels' && /^(FL|FR|RL|RR)_(.+)$/.exec(u.partId || ''); const id = m ? `wheels:${m[1]}:${m[2]}` : `${u.system}:${u.partId}`; return this.mc.byId[id] ? id : null;
  }

  // ------------------------------------------------------------------ 3D: bandeja de herramientas
  /** Lee assets/models/herramientas/herramienta_<id>.glb (Babylon LoadFile -> GLTFLoader de b3). Devuelve { geometry, materials } o null. */
  async _cargarGLBHerramienta(id) {
    try {
      const ruta = { llave: './assets/models/tool_wrench.glb', destornillador: './assets/models/tool_screwdriver.glb' }[id] || `./assets/models/herramientas/herramienta_${id}.glb`;   // llave y destornillador usan los .glb con el nombre del curso
      const buf = await leerBinario(ruta); const gltf = await new B3.GLTFLoader().parse(buf, ruta.replace(/[^/]*$/, '')); let m = null;
      const partes = []; gltf.scene.traverse((o) => { if (o.isMesh && o.geometry) partes.push(o); }); if (!partes.length) return null;
      const items = partes.flatMap((o) => (Array.isArray(o.material) ? o.material : [o.material]).map((x) => { const c = x.clone(); c.depthTest = false; c.depthWrite = false; c.envMapIntensity = 1; return { g: o.geometry, m: c }; }).slice(0, 1));   // una malla por material -> se unen en una sola con grupos
      const r = G.mergeMats(items); return { geometry: r.geometry, materials: r.materials, origen: 'glb' };
    } catch (e) { console.warn('[juego] no se pudo leer el .glb de la herramienta ' + id + '; se usa la forma generada por código', e); return null; }
  }
  async _construirBandeja() {
    const M = materialesHerramienta(); this.tray = new B3.Group(); this.tray.name = 'BandejaHerramientas'; this.tray.visible = false; this.origenHerramientas = {};
    // Los .glb de las herramientas (llave, destornillador) se piden TODOS a la vez (Promise.all) en vez de uno
    // por uno con "await" dentro del for: son peticiones de red independientes entre si, asi que pedirlas en
    // paralelo tarda lo que tarda la mas lenta, no la suma de todas. El resultado final (mismas mallas, mismo
    // orden, mismas posiciones) es idéntico; solo cambia cuánto se tarda en tenerlas listas.
    const resultados = await Promise.all(IDS_BANDEJA.map((id) => id !== 'mano' ? this._cargarGLBHerramienta(id) : Promise.resolve(null)));
    for (const [i, id] of IDS_BANDEJA.entries()) {
      const r = resultados[i] || { ...geometriaHerramienta(id, M), origen: 'codigo' }; this.origenHerramientas[id] = r.origen;
      const mesh = new B3.Mesh(r.geometry, r.materials); mesh.name = 'herramienta_' + id; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.renderOrder = 160;   // grupo de dibujo 2: encima del fondo de la bandeja

      mesh.userData.herramienta = id; const home = new B3.Vector3(-0.30 + i * 0.20, -0.255, -1.0); mesh.position.copy(home); mesh.rotation.set(0.3, -0.22, 0.2); this.tray.add(mesh);   // casi de frente: se reconoce la forma
      this.herramientas[id] = { id, mesh, home, bn: null, beh: null, escala: 1, i, radio: _radioGeo(r.geometry) };
    }
    const fm = new B3.MeshBasicMaterial({ color: 0x3b4352, transparent: true, opacity: 0.72, depthTest: false, depthWrite: false });   // fondo de la bandeja: contraste para ver las herramientas
    this.fondo = new B3.Mesh(new B3.PlaneGeometry(1, 1), fm); this.fondo.name = 'FondoBandeja'; this.fondo.renderOrder = 59; this.fondo.frustumCulled = false; this.fondo.castShadow = false; this.fondo.receiveShadow = false; this.tray.add(this.fondo);
    // Aro que señala CUÁL herramienta toca (en vez de solo texto): pulsa alrededor de la tarea actual, incluida "mano" cuando la tarea es a mano limpia.
    const matAnillo = new B3.MeshBasicMaterial({ color: 0x33f0ff, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, blending: B3.AdditiveBlending });
    this.anillo = new B3.Mesh(new B3.TorusGeometry(1, 0.11, 10, 30), matAnillo); this.anillo.name = 'AroHerramienta'; this.anillo.renderOrder = 161; this.anillo.frustumCulled = false; this.anillo.castShadow = false; this.anillo.receiveShadow = false; this.anillo.visible = false; this.tray.add(this.anillo);
    this.A.scene.add(this.tray); this._layout(true); return this;
  }
  /** Engancha BABYLON.PointerDragBehavior a cada herramienta (el nodo de Babylon existe tras el primer cuadro dibujado). */
  _adjuntarBabylon() {
    if (this._adjuntas) return true; const B = BJS(), R = this.A.renderer, sc = R.scene; if (!B || !sc) return false;
    const todas = Object.values(this.herramientas); if (!todas.every((h) => h.mesh._bn)) return false;
    try { sc.attachControl(true, true, false); } catch (e) { try { sc.attachControl(); } catch (e2) { return false; } }
    sc.preventDefaultOnPointerDown = false; sc.preventDefaultOnPointerUp = false; sc.skipPointerMovePicking = true;
    sc.pointerDownPredicate = (m) => m.metadata === 'herramienta' || m.metadata === 'piezaObjetivo';
    for (const h of todas) {
      const bn = h.bn = h.mesh._bn; bn.isPickable = true; bn.metadata = 'herramienta'; bn.cullingStrategy = B.AbstractMesh.CULLINGSTRATEGY_STANDARD;
      const beh = h.beh = new B.PointerDragBehavior({ dragPlaneNormal: new B.Vector3(0, 0, 1) }); beh.useObjectOrientationForDragging = false; beh.updateDragPlane = false; beh.detachCameraControls = false;
      beh.onDragStartObservable.add(() => { this.arrastrando = h; this.A.controls.enabled = false; bn.scaling.setAll(h.escala * 1.25); this._deseleccionar(); });
      beh.onDragEndObservable.add(() => { this._soltar(h); });
      bn.addBehavior(beh);
    }
    this._adjuntas = true; return true;
  }
  /** al presionar sobre una herramienta: bloquea la cámara y fija el plano de arrastre mirando a la cámara */
  _alPresionar(e) {
    this._down = { x: e.clientX, y: e.clientY, herr: null };   // cada pulsación reinicia el punto de partida (para distinguir clic de arrastre)
    if (!this.activo || !this.tray.visible || e.button !== 0) return; const hit = this._pickHerramienta(e); if (!hit) return;
    this.A.controls.enabled = false; this._bloqueoCam = true;
    const f = new B3.Vector3(0, 0, -1).applyQuaternion(this.A.camera.quaternion), h = this.herramientas[hit.object.userData.herramienta];
    if (h && h.beh) h.beh.options.dragPlaneNormal = new (BJS().Vector3)(f.x, f.y, f.z);
    this._down.herr = h;
  }
  _pickHerramienta(e) {
    const A = this.A, r = (A.renderer.domElement).getBoundingClientRect(); const ndc = new B3.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    A.camera.updateMatrixWorld(); this.tray.updateMatrixWorld(true); const ray = new B3.Raycaster(); ray.setFromCamera(ndc, A.camera);
    return ray.intersectObjects(Object.values(this.herramientas).map((h) => h.mesh), false)[0] || null;
  }
  /** Coloca la bandeja en el hueco libre del centro de la pantalla (entre los paneles laterales y sobre la barra inferior). */
  _layout(forzar = false) {
    const A = this.A, cam = A.camera, cv = A.renderer.domElement, r = cv.getBoundingClientRect(); if (!r.width) return;
    const rect = (sel) => { const e = document.querySelector(sel); return e && e.offsetParent !== null ? e.getBoundingClientRect() : null; };
    const pl = rect('aside[aria-label^="Panel de carrocer"]'), pr = rect('aside[aria-label^="Panel de instrumentos"]'), ft = rect('.ui-layer > footer');
    const L = pl ? pl.right + 8 : r.left + 8, R = pr ? pr.left - 8 : r.right - 8, F = ft ? ft.top - 12 : r.bottom - 12;
    const clave = [Math.round(L), Math.round(R), Math.round(F), Math.round(r.width), Math.round(r.height), cam.fov].join(','); if (!forzar && clave === this._claveLayout) return; this._claveLayout = clave;
    const n = Object.keys(this.herramientas).length || 5, ancho = Math.max(120, R - L), sep = Math.min(160, ancho / (n + 0.3)), largo = Math.min(140, sep * 0.84),   // todas caben entre los paneles
      tf = Math.tan((cam.fov * Math.PI) / 360), pxPorM = r.height / (2 * tf);   // px por metro a 1 m de la cámara
    const escala = largo / (0.2 * pxPorM), cx = (L + R) / 2, cy = F - Math.max(30, largo * 0.42);
    if (this.fondo) { const fx = ((cx - r.left) / r.width) * 2 - 1, fy = -(((cy - r.top) / r.height) * 2 - 1), d = 1.02; this.fondo.position.set(fx * tf * (r.width / r.height) * d, fy * tf * d, -d); this.fondo.scale.set(((sep * (n - 1) + largo * 1.15) / pxPorM) * d, (largo * 0.8 / pxPorM) * d, 1); }
    const ids = Object.keys(this.herramientas);
    ids.forEach((id) => {
      const h = this.herramientas[id], px = cx + (h.i - (ids.length - 1) / 2) * sep, nx = ((px - r.left) / r.width) * 2 - 1, ny = -(((cy - r.top) / r.height) * 2 - 1);
      h.home.set(nx * tf * (r.width / r.height), ny * tf, -1); h.escala = escala; h.mesh.scale.setScalar(escala); h.mesh.position.copy(h.home);
      if (h.bn && h !== this.arrastrando) { h.bn.position.set(h.home.x, h.home.y, h.home.z); h.bn.scaling.setAll(escala); }
    });
  }
  _alSoltarPuntero() { if (this._bloqueoCam) { this._bloqueoCam = false; if (!this.arrastrando) this.A.controls.enabled = true; } }

  // ------------------------------------------------------------------ soltar una herramienta sobre la escena
  _soltar(h) {
    this.A.controls.enabled = true; this.arrastrando = null; const bn = h.bn; bn.scaling.setAll(h.escala);
    const p = this._ultimo, objetivo = this.juego.objetivo(); let pieza = null;
    if (objetivo && this._dentroDeZona(objetivo.pieza, p.x, p.y)) pieza = objetivo.pieza; else { const hit = this._pickPieza(p.x, p.y); if (hit) pieza = hit; }
    this._devolver(h);
    if (!pieza) { this._msg('Suelta la herramienta sobre la pieza que brilla en amarillo.', 'info'); return; }
    const herr = h.id === 'mano' ? null : h.id; this._resolver(this.juego.usar(herr, pieza), herr || 'manos', pieza);
  }
  _devolver(h) { const bn = h.bn, B = BJS(); if (bn && B) { bn.position.set(h.home.x, h.home.y, h.home.z); } }

  // ------------------------------------------------------------------ "armar como Lego": tocar o arrastrar la PIEZA que brilla (no una herramienta)
  // La pieza objetivo ya se dibuja en su posicion correcta de montaje (marcada en amarillo, ver
  // _ponerMarca): no hace falta buscar "donde va", solo confirmarla. Pedido del equipo: "no es
  // intuitivo... que se señale y no se bugee para seleccionar piezas... solo es acomodar como
  // Lego". Se añaden DOS formas, ambas sin elegir herramienta (se aplica sola la correcta):
  //  1) un toque/clic directo sobre la pieza (ver _alClic) — la via mas simple;
  //  2) tomarla y soltarla (arrastre libre, no hace falta precision de a donde se suelta).
  // El modo con herramientas (arrastrar una herramienta hasta la pieza) se conserva intacto como
  // alternativa para quien quiera practicar con ellas; nada de esto lo toca.
  /** Revisa en cada cuadro si la pieza objetivo cambio y (des)engancha el arrastre a la nueva. */
  _actualizarArrastrePieza() {
    if (!BJS()) return;
    const j = this.juego, o = this.activo && j && !j.terminado && !j.esperaRespuesta ? j.objetivo() : null;
    const id = o && o.etapa === 'instalar' && this.asm.removed.has(o.pieza) ? o.pieza : null;
    if (this._piezaArrastre && this._piezaArrastre.id !== id) this._soltarArrastrePieza();
    if (id && !this._piezaArrastre) this._prepararArrastrePieza(id, o.herramienta);
  }
  /** Caja invisible "solida" del tamaño de la pieza, usada SOLO para detectar el puntero (clic y
   * arrastre). La geometria real de algunas piezas del motor es delgada o tiene huecos; un rayo
   * del mouse puede "atravesarla" y no registrar nada, o pegarle a una pieza vecina (reportado:
   * "se confunde el mouse... batallo teniendo que seleccionar la pieza para arrastrarla"). La
   * caja es un poco mas grande que la pieza (sin verse, visibility 0) asi que siempre gana el
   * pick dentro de un area generosa alrededor de la forma real. No toca el material ni la
   * posicion real de la pieza: solo sirve de "mango" para agarrarla. */
  _cajaSolida(id) {
    const B = BJS(); if (!B) return null;
    try {
      const ms = this._meshesDe(id); if (!ms || !ms.length) return null;
      const box = new B3.Box3(); ms.forEach((m) => { m.updateMatrixWorld(true); box.union(new B3.Box3().setFromObject(m)); }); if (box.isEmpty()) return null;
      const size = box.getSize(new B3.Vector3()), c = box.getCenter(new B3.Vector3()), margen = 1.22;
      const caja = B.MeshBuilder.CreateBox('cajaArrastre_' + id, { width: Math.max(0.04, size.x * margen), height: Math.max(0.04, size.y * margen), depth: Math.max(0.04, size.z * margen) }, this.A.renderer.scene);
      caja.position.set(c.x, c.y, c.z); caja.isPickable = true; caja.metadata = 'piezaObjetivo'; caja.visibility = 0; caja.isVisible = true;
      return caja;
    } catch (e) { return null; }   // si algo falla, _prepararArrastrePieza sigue con la malla real (sin caja)
  }
  /** Engancha BABYLON.PointerDragBehavior a una caja solida que envuelve la pieza (ver _cajaSolida); si no se pudo crear, usa la malla real de respaldo. */
  _prepararArrastrePieza(id, herramienta) {
    const B = BJS(); const ms = this._meshesDe(id); const mesh = ms && ms[0]; if (!B || !mesh || !mesh._bn) return;   // aun no esta dibujada este cuadro: se reintenta solo el siguiente
    const bn = mesh._bn; bn.isPickable = true; bn.metadata = 'piezaObjetivo';
    const caja = this._cajaSolida(id), nodo = caja || bn;
    const beh = new B.PointerDragBehavior({ dragPlaneNormal: new B.Vector3(0, 0, 1) });
    beh.useObjectOrientationForDragging = false; beh.updateDragPlane = false; beh.detachCameraControls = false;
    beh.onDragStartObservable.add(() => { this.A.controls.enabled = false; this._deseleccionar(); });
    if (caja) beh.onDragObservable.add(() => { bn.position.copyFrom(caja.position); });   // la pieza real sigue visualmente a la caja invisible mientras se arrastra
    beh.onDragEndObservable.add(() => { this._soltarPiezaArrastrada(id, herramienta); });
    nodo.addBehavior(beh);
    this._piezaArrastre = { id, mesh, bn, beh, caja, nodo };
  }
  /** Soltar la pieza (cualquier posición: no hace falta puntería, ya estaba en su lugar) la instala directamente, con la herramienta correcta aplicada sola. */
  _soltarPiezaArrastrada(id, herramienta) {
    this.A.controls.enabled = true; this._soltarArrastrePieza();
    this._resolver(this.juego.usar(herramienta, id), herramienta || 'manos', id);
  }
  /** Desengancha el comportamiento de arrastre (cambio de objetivo, salir del modo, etc.), quita la caja solida y regresa la malla a su sitio marcado. */
  _soltarArrastrePieza() {
    if (!this._piezaArrastre) return; const { bn, beh, mesh, caja, nodo } = this._piezaArrastre;
    try { if (nodo && beh) { nodo.removeBehavior(beh); beh.detach && beh.detach(); } } catch (e) { /* ignora */ }
    if (bn && mesh) bn.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
    if (caja) { try { caja.dispose(); } catch (e) { /* ignora */ } }
    this._piezaArrastre = null;
  }
  _pickPieza(cx, cy) {
    const P3 = this.A.parts3d; if (!P3) return null; const hit = P3._pick({ clientX: cx, clientY: cy }); if (!hit || !hit.object.userData) return null;
    if (this.modo === 'carro') return this._idCarro(hit.object.userData); return hit.object.userData.system === 'engine' ? hit.object.userData.partId || null : null;
  }
  _zonaPieza(id) {
    const ms = this._meshesDe(id); if (!ms || !ms.length) return null; const box = new B3.Box3(); ms.forEach((m) => { m.updateMatrixWorld(true); box.union(new B3.Box3().setFromObject(m)); }); if (box.isEmpty()) return null;
    const c = box.getCenter(new B3.Vector3()), R = Math.max(0.03, box.getSize(new B3.Vector3()).length() / 2), cam = this.A.camera; cam.updateMatrixWorld();
    const rect = this.A.renderer.domElement.getBoundingClientRect(); const toPx = (v) => { const q = v.clone().project(cam); return { x: rect.left + (q.x * 0.5 + 0.5) * rect.width, y: rect.top + (-q.y * 0.5 + 0.5) * rect.height, z: q.z }; };
    const a = toPx(c); const right = new B3.Vector3(1, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar(R), b = toPx(c.clone().add(right)); const r = Math.max(SEL_ZONA_MIN, Math.hypot(b.x - a.x, b.y - a.y));
    return { x: a.x, y: a.y, r, delante: a.z < 1 };
  }
  _dentroDeZona(id, x, y) { const z = this._zonaPieza(id); return !!z && z.delante && Math.hypot(x - z.x, y - z.y) <= z.r; }

  // ------------------------------------------------------------------ clic (sin arrastrar): herramienta elegida en el panel o manos
  _alClic(e) {
    if (!this.activo || (this._down && Math.hypot(e.clientX - this._down.x, e.clientY - this._down.y) > 6)) return;
    if (this._pickHerramienta(e)) return;   // clic sobre una herramienta de la bandeja: la elige
    const t = this.juego.tareaActual(); if (!t || this.juego.esperaRespuesta) return;
    const o = this.juego.objetivo();
    // Prioridad: si el clic cae dentro de la ZONA (circulo tolerante) de la pieza objetivo, se
    // toma esa pieza directamente. Antes se probaba primero el rayo exacto sobre la geometria y,
    // si "pegaba" en una pieza vecina o solapada (geometria delgada/compleja del motor), esa
    // pieza equivocada ganaba y nunca se revisaba la zona - de ahi el reporte de "se confunde el
    // mouse y selecciona otra pieza". La zona es mas fiable que el rayo exacto para la pieza que
    // ya se sabe que toca.
    const pieza = (o && this._dentroDeZona(o.pieza, e.clientX, e.clientY)) ? o.pieza : (this._pickPieza(e.clientX, e.clientY) || (this._dentroDeZona(t.pieza, e.clientX, e.clientY) ? t.pieza : null)); if (!pieza) return;
    e.stopPropagation(); e.preventDefault();
    // Toque directo sobre la pieza que brilla (sin elegir herramienta): se instala con la
    // correcta aplicada sola. Es la via principal ahora; las herramientas siguen disponibles abajo.
    if (o && o.etapa === 'instalar' && pieza === o.pieza) { this._resolver(this.juego.usar(o.herramienta, pieza), o.herramienta || 'manos', pieza); return; }
    const sel = this.herrSel; this._resolver(this.juego.usar(sel === 'manos' ? null : sel, pieza), sel || 'manos', pieza);
  }

  // ------------------------------------------------------------------ resultado de una acción
  _resolver(r, herr, pieza) {
    this._msg(r.mensaje, r.ok ? 'ok' : 'error'); _sfx(r.ok);   // tono de acierto/error: retroalimentacion inmediata en cada accion
    if (r.pideRespuesta) this._pedirMedida(r); else if (r.tipo === 'instalada' || r.tipo === 'arranque') this._despuesDeAccion();
    this._refrescar(); this.guardado.guardarAuto();
  }
  _despuesDeAccion() { try { this.A.parts3d && this.A.parts3d._changed(); } catch (e) { /* el panel Taller es opcional */ } }
  async _pedirMedida(r) {
    const j = this.juego, nombre = (id) => (this.asm.byId[id] ? this.asm.byId[id].name : id);
    if (r.pideRespuesta === 'cilindrada') {
      const v = await this._dialogoNumero({ titulo: 'Calcula la cilindrada', texto: `Con el medidor: diámetro ${r.datos.bore_mm} mm, carrera ${r.datos.stroke_mm} mm, ${r.datos.cilindros} cilindros. Cilindrada = N · π/4 · D² · L. ¿Cuántos cm³ son?`, min: 500, max: 4000, step: 1, valor: 1500, unidad: 'cm³' });
      if (v !== null) this._resolver(j.responderCilindrada(v), 'medidor', 'block'); else this._refrescar();
    } else if (r.pideRespuesta === 'gap') {
      const v = await this._dialogoNumero({ titulo: 'Huelgo de la bujía', texto: 'Con la galga del medidor ajusta el huelgo entre electrodos. El manual indica 0.75 – 0.90 mm.', min: 0.4, max: 1.2, step: 0.01, valor: 0.5, unidad: 'mm', dec: 2 });
      if (v !== null) this._resolver(j.ajustarGap(v), 'medidor', 'spark_plugs'); else this._refrescar();
    } else if (r.pideRespuesta === 'torque') {
      const t = j.tareaActual(), e = r.espec;
      const v = await this._dialogoNumero({ titulo: 'Apriete con el medidor', texto: `${nombre(t.pieza)}: sujetador ${t.sujetador}. Torque objetivo ≈ ${e.Nm} N·m (${e.formula}; 65 % de la carga de prueba, clase ${e.grado}).${e.referencia ? ' Valor de referencia general.' : ''} Valor didáctico: en un coche real manda el manual de servicio GM.`, min: 0, max: Math.round(e.Nm * 2.4), step: 0.5, valor: Math.round(e.Nm * 0.4), unidad: 'N·m', dec: 1 });
      if (v !== null) this._resolver(j.aplicarTorque(v), 'medidor', t.pieza); else this._refrescar();
    }
  }
  _dialogoNumero(o) {
    return new Promise((res) => {
      const dlg = $('dlg-juego'), doc = document; dlg.textContent = ''; const f = doc.createElement('form'); f.method = 'dialog'; const h = doc.createElement('h3'); h.textContent = o.titulo; const p = doc.createElement('p'); p.textContent = o.texto;
      const lb = doc.createElement('label'); lb.textContent = 'Valor (' + o.unidad + ') '; const rg = doc.createElement('input'); rg.type = 'range'; rg.min = o.min; rg.max = o.max; rg.step = o.step; rg.value = o.valor; rg.setAttribute('aria-label', o.titulo);
      const n = doc.createElement('input'); n.type = 'number'; n.min = o.min; n.max = o.max; n.step = 'any'; n.value = o.valor; n.setAttribute('aria-label', o.titulo + ' (' + o.unidad + ')');   // step=any: el alumno puede escribir 62.6 sin que el formulario lo rechace
      rg.addEventListener('input', () => { n.value = rg.value; }); n.addEventListener('input', () => { rg.value = n.value; });
      lb.append(rg, n); const bs = doc.createElement('menu'); const ok = doc.createElement('button'); ok.type = 'submit'; ok.value = 'ok'; ok.className = 'btn btn-primary'; ok.textContent = 'Aplicar'; const no = doc.createElement('button'); no.type = 'submit'; no.value = 'cancelar'; no.className = 'btn'; no.textContent = 'Cancelar'; bs.append(ok, no);
      f.append(h, p, lb, bs); dlg.appendChild(f); dlg.addEventListener('close', function fin() { dlg.removeEventListener('close', fin); res(dlg.returnValue === 'ok' ? parseFloat(n.value) : null); }); try { dlg.showModal(); } catch (e) { res(parseFloat(window.prompt(o.titulo + ' (' + o.unidad + ')', o.valor))); }
    });
  }
  _dialogoPregunta() {
    const p = this.juego.pasoActual().pregunta, dlg = $('dlg-juego'), doc = document; dlg.textContent = '';
    const f = doc.createElement('form'); f.method = 'dialog'; const fs = doc.createElement('fieldset'), lg = doc.createElement('legend'); lg.textContent = 'Comprueba lo que aprendiste: ' + p.texto; fs.appendChild(lg);
    p.opciones.forEach((t, i) => { const l = doc.createElement('label'), r = doc.createElement('input'); r.type = 'radio'; r.name = 'op'; r.value = i; if (i === 0) r.checked = true; l.append(r, ' ' + t); fs.appendChild(l); });
    const b = doc.createElement('button'); b.type = 'submit'; b.value = 'ok'; b.className = 'btn btn-primary'; b.textContent = 'Responder'; f.append(fs, b); dlg.appendChild(f);
    dlg.addEventListener('close', () => { const i = +(f.querySelector('input[name=op]:checked') || { value: 0 }).value; const r = this.juego.responder(i); this._msg(r.mensaje, r.ok ? 'ok' : 'info'); this._refrescar(); this.guardado.guardarAuto(); if (this.juego.terminado) this._final(); }, { once: true });
    try { dlg.showModal(); } catch (e) { const r = this.juego.responder(0); this._msg(r.mensaje, 'info'); this._refrescar(); }
  }
  _final() {
    const r = this.juego.resumen(), dlg = $('dlg-juego'), doc = document; dlg.textContent = ''; const f = doc.createElement('form'); f.method = 'dialog'; const h = doc.createElement('h3'); h.textContent = (this.modo === 'carro' ? '🏁 ¡Camaro armado! · ' : '🏁 ¡Motor armado! · ') + r.nota;
    const dl = doc.createElement('dl'); const fila = (k, v) => { const dt = doc.createElement('dt'), dd = doc.createElement('dd'); dt.textContent = k; dd.textContent = v; dl.append(dt, dd); };
    fila('Puntaje', `${r.puntos} / ${r.maximo} (${r.porcentaje} %)`); fila('Tiempo', Math.floor(r.segundos / 60) + ' min ' + (r.segundos % 60) + ' s'); fila('Errores', r.errores); fila('Pistas', r.pistas); fila('Herramientas', `llave ${r.usos.llave}, destornillador ${r.usos.destornillador}, martillo ${r.usos.martillo}, medidor ${r.usos.medidor}`); fila('Torques correctos', r.torquesCorrectos);
    const b1 = doc.createElement('button'); b1.type = 'button'; b1.className = 'btn'; b1.textContent = 'Exportar bitácora (.md)'; b1.addEventListener('click', () => this.bitacora.exportarMarkdown());
    const b2 = doc.createElement('button'); b2.type = 'submit'; b2.className = 'btn btn-primary'; b2.textContent = 'Cerrar'; f.append(h, dl, b1, b2); dlg.appendChild(f); try { dlg.showModal(); } catch (e) { /* sin dialog */ }
  }

  // ------------------------------------------------------------------ puente con el motor 3D
  _instalar(id) {
    const P3 = this.A.parts3d, r = this.asmMotor.install(id); if (!r.ok) return r;
    this.asmMotor.removed.add(id); try { P3.act('engine', id, true); } catch (e) { this.asmMotor.removed.delete(id); this.E.syncVisibility(); return { ok: false, reason: 'error al instalar la pieza 3D' }; }   // act() -> toggleMesh -> install + animación
    return { ok: !this.asmMotor.removed.has(id) };
  }
  _leerMotor() {
    const v = this.A.vehicle; if (!v) return null; const E = v.engine; try { E.running = true; E.omega = Math.max(E.omega || 0, 95); } catch (e) { /* sin motor */ } return { rpm: E.rpm ? E.rpm() : 0, oilPressure_kPa: E.oilPressure_kPa };
  }
  _estado() { return { modo: this.modo, juego: this.juego.serializar(), activo: this.activo, calidad: this.A.renderer && this.A.renderer.getAdaptiveScale ? this.A.renderer.getAdaptiveScale() : 1 }; }
  _aplicar(e) {
    if (!e || !e.juego) return; const modo = e.modo === 'carro' && this.juegos.carro ? 'carro' : 'motor';
    if (this.activo && this.modo !== modo) this.salir(); if (!this.activo) this.entrar(false, modo);
    this.juego.restaurar(e.juego, () => { if (this.modo === 'carro') { const p = this.juego.pasoActual(); if (p) { try { this.mc.reponerPendientes(p, this.juego.tarea, this.juego.etapa); } catch (err) { console.warn(err); } this._camaraPaso(p); } } else this.E.syncVisibility(); this._despuesDeAccion(); }); this._marcas.forEach((_, id) => this._quitarMarca(id)); this._refrescar();
  }
  _evento(e, de) {
    if (de && de !== this.modo) return; const nombre = (id) => (this.asm.byId[id] ? this.asm.byId[id].name : id); const x = this.bitacora.desdeEvento(e, nombre); if (x) this.bitacora.registrar(x);
    if (e.tipo === 'herramienta') this.telemetria.herramienta(e.herramienta, true); else if (e.tipo === 'herramienta_mal') this.telemetria.herramienta(e.herramienta, false); else if (e.tipo === 'instalada' && e.herramienta == null) { /* manos se cuenta aparte */ } else if (e.tipo === 'pista') this.telemetria.pista();
    if (e.tipo === 'paso_cerrado') { try { if (this.A.plataforma) this.A.plataforma.alPasoGuia(e.paso, this.modo); } catch (err) { /* opcional */ } }
    if (e.tipo === 'paso_cerrado') { const n = e.paso; this.guardado.punto('Paso ' + n + ' completado'); try { this.db && this.db.guardarProgreso({ paso: this.modo === 'carro' ? 100 + n : n, completado: true, intentos: this.juego.errores, pistas: this.juego.pistas, puntos: this.juego.puntos }); } catch (err) { /* opcional */ } }
    if (this.modo === 'carro' && e.tipo === 'paso_cerrado') {   // el evento llega ANTES de avanzar el contador: e.paso es el paso que se cierra
      try { this.mc.completarPaso(PASOS_CARRO[e.paso - 1]); } catch (err) { console.warn('[juego] no se pudo reponer lo retirado', err); }
      if (PASOS_CARRO[e.paso]) { setTimeout(() => { if (this.activo && this.modo === 'carro') this._prepararPasoCarro(e.paso); }, 700); } this._despuesDeAccion();
    }
    if (e.tipo === 'paso_completo' && this.juego.esperaRespuesta) setTimeout(() => this._dialogoPregunta(), 600);
    if (e.tipo === 'fin') setTimeout(() => this._final(), 400);
  }

  /** v7.8.2: las claves generales de versiones anteriores pasan al alumno actual (una vez; nunca pisan datos ya separados). */
  _migrarClavesGenerales() {
    const st = this.store; if (!st) return;
    migrarClaveGeneral(st, 'camaro_guia_motor_v1', claveAlumno('camaro_guia_motor_v1'));
    migrarClaveGeneral(st, 'camaro_juego_v1', claveAlumno('camaro_guia_motor_v1'), (o) => !!o && o.tipo === 'camaro-guardado');   // solo si es de la guía (no las estrellas de las misiones)
    migrarClaveGeneral(st, 'camaro_juego_carro_v1', claveAlumno('camaro_juego_carro_v1'));
    migrarClaveGeneral(st, 'camaro_bitacora_v1', claveAlumno('camaro_bitacora_v1'));
    migrarClaveGeneral(st, 'camaro_telemetria_v1', claveAlumno('camaro_telemetria_v1'));
  }
  /** Al iniciar o cerrar sesión: cada módulo cambia a las claves del nuevo alumno (si la guía estaba abierta, se cierra antes). */
  _cambiarAlumno() {
    try { if (this.activo) this.salir(); } catch (e) { /* */ }
    this._migrarClavesGenerales();
    this.bitacora.cambiarClave(claveAlumno('camaro_bitacora_v1')); this.telemetria.cambiarClave(claveAlumno('camaro_telemetria_v1'));
    if (this.guardados.motor) this.guardados.motor.cambiarClave(claveAlumno('camaro_guia_motor_v1'));
    if (this.guardados.carro) this.guardados.carro.cambiarClave(claveAlumno('camaro_juego_carro_v1'));
    this._inicios = { motor: {}, carro: {} }; this._refrescar();
  }
  // ------------------------------------------------------------------ entrar / salir del modo
  entrar(restaurar = true, modo = 'motor') {
    if (!this.E) return;
    if (!this.activo && this.A.plataforma && !this.A.plataforma.puede('E')) { this.A.plataforma.avisar('E'); return; }   // Ruta STEAM: E se abre al completar M y S if (this.activo && this.modo !== modo) this.salir(); if (this.activo) return;
    if (!this.tray) { this.listo.then(() => this.entrar(restaurar, modo)); return; }
    this._cambiarModo(modo); this.activo = true; const A = this.A, P3 = A.parts3d;
    if (this.modo === 'carro') {
      this.E.ghost = false; this.asmMotor.removed.clear(); this.E.syncVisibility(); try { this.mc.instalarTodo(); } catch (e) { console.warn(e); }
      this.tray.visible = true; this._layout(true); try { P3.setBodyVisible(true); } catch (e) { /* carrocería opcional */ }
      if (restaurar && this.guardado.data.auto) { this.guardado.cargarAuto(); } else { this._inicios.carro = {}; this.juego.reiniciar(false); this.juego._ev({ tipo: 'reinicio' }); this._prepararPasoCarro(0); }
      this._msg('Camaro completo: toca (o arrastra) la pieza que brilla en amarillo para colocarla — ya está puesta donde va. Las piezas azules son las que faltan de este paso.', 'info');
    } else {
      this.E.ghost = true; this.asmMotor.removed = new Set(LTG_PARTS.map((p) => p.id)); this.asm = this.asmMotor; this.E.syncVisibility(); this.tray.visible = true; this._layout(true);
      try { P3.setBodyVisible(true); P3.cameraPreset('bay'); } catch (e) { /* vista del motor opcional */ }
      if (restaurar && this.guardado.data.auto) { this.guardado.cargarAuto(); } else { this._inicios.motor = {}; this.juego.reiniciar(false); this.juego._ev({ tipo: 'reinicio' }); }
      this._msg('Toca (o arrastra) la pieza que brilla en amarillo para colocarla — ya está puesta donde va. Las herramientas de abajo son opcionales, para practicar con ellas.', 'info');
    }
    document.body.classList.add('modo-juego'); this._refrescar(); this._visTick = 0;
  }
  salir() {
    if (!this.activo) return; this.activo = false; this.tray.visible = false; this._desmarcar(); this._limpiarMarcas(); this._soltarArrastrePieza();
    if (this.modo === 'carro') { try { this.mc.instalarTodo(); } catch (e) { console.warn(e); } try { this.A.parts3d.setBodyVisible(true); } catch (e) { /* ignora */ } }
    else { this.E.ghost = false; this.asmMotor.removed.clear(); this.E.syncVisibility(); this._mostrarTodas(); }
    this._despuesDeAccion(); document.body.classList.remove('modo-juego'); this.herrSel = null; this._refrescar();
  }
  /** Libera lo que el modo jugable creó (comportamientos de arrastre, temporizadores, mallas y materiales de la bandeja). */
  dispose() {
    try { this.salir(); } catch (e) { /* ya cerrado */ }
    for (const h of Object.values(this.herramientas)) { try { if (h.bn && h.beh) { h.bn.removeBehavior(h.beh); h.beh.detach && h.beh.detach(); } h.mesh.geometry && h.mesh.geometry.dispose && h.mesh.geometry.dispose(); } catch (e) { /* ignora */ } }
    try { this.guardado && this.guardado.detener(); this.telemetria && this.telemetria.detener(); if (this.tray && this.tray.parent) this.tray.parent.remove(this.tray); } catch (e) { /* ignora */ }
    this._adjuntas = false; this.herramientas = {};
  }
  /** v7.8.2: el paso donde quedaría «⬅ Paso anterior» (o -1 si no hay a dónde regresar). */
  _pasoAnteriorDestino() {
    const j = this.juego; if (!this.activo || !j) return -1;
    const k = (j.terminado ? j.pasos.length : j.paso) - 1;
    return k >= 0 && this._inicios[this.modo] && this._inicios[this.modo][k] ? k : -1;
  }
  /** v7.8.2: regresa al inicio del paso anterior (piezas, puntos y tareas como estaban al empezarlo). */
  pasoAnterior() {
    const k = this._pasoAnteriorDestino(); if (k < 0) return false;
    const e = this._inicios[this.modo][k];
    try { this._desmarcar(); this._limpiarMarcas(); this._soltarArrastrePieza(); } catch (err) { /* sin marcas */ }
    this._aplicar(JSON.parse(JSON.stringify(e)));
    const p = this.juego.pasoActual(); this._msg(`⬅ Regresaste al paso ${k + 1}${p ? ': ' + p.titulo : ''}. Vuelve a colocar sus piezas.`, 'info');
    this._refrescar(); return true;
  }
  reiniciar() {
    this._inicios[this.modo] = {};
    this.juego.reiniciar();
    if (this.modo === 'carro') { this._limpiarMarcas(); try { this.mc.instalarTodo(); } catch (e) { console.warn(e); } this._prepararPasoCarro(0); }
    else { this.asmMotor.removed = new Set(LTG_PARTS.map((p) => p.id)); this.E.syncVisibility(); }
    this.guardado.guardarAuto(true); this._refrescar();
  }

  // ------------------------------------------------------------------ marcador y visibilidad de piezas por montar
  _meshesDe(id) {
    if (this.modo !== 'carro') return (this.E.meshById[id] || []);
    const d = this.mc && this.mc.byId[id]; if (!d) return []; const P3 = this.A.parts3d;
    if (d.sys === 'engine') return this.E.meshById.block || [];
    if (d.sys === 'wheels') return P3.reg.meshesOf(`${d.corner}_${d.local}`);
    const sy = P3.S[d.sys]; return (sy && sy.meshById && sy.meshById[d.local]) || P3.reg.meshesOf(d.local);
  }
  /** Carro: pieza que toca = su color real con un tinte amarillo suave que pulsa (ver _matResaltado);
   * el resto de las que faltan en el paso = fantasma azul. */
  _ponerMarca(id, tipo) {
    const A = this.A, r = A.explosionRatio || 0; const ms = this._meshesDe(id); const syss = Object.values(this.A.parts3d.S);
    ms.forEach((m) => {
      const u = m.userData; syss.forEach((sy) => { if (sy && Array.isArray(sy.anims) && sy.anims.length) sy.anims = sy.anims.filter((a) => a.m !== m); });   // sin deslizamientos pendientes
      m.visible = true; if (!u.noBase && u.basePos) m.position.set(u.basePos.x + (u.explodeVector ? u.explodeVector.x * r : 0), u.basePos.y + (u.explodeVector ? u.explodeVector.y * r : 0), u.basePos.z + (u.explodeVector ? u.explodeVector.z * r : 0));
      if (tipo === 'obj') { m.material = this._matResaltado(m); m.renderOrder = 0; } else { m.material = this.matFantasma; m.renderOrder = 2; }
    });
    this._marcas.set(id, tipo);
  }
  _quitarMarca(id) {
    const retirada = this.mc && this.mc._retirada(id);
    this._meshesDe(id).forEach((m) => { const u = m.userData; if (u._matResaltado) this._resaltadas.delete(u._matResaltado); if (u.originalMaterial) m.material = u.originalMaterial; m.renderOrder = 0; if (retirada) m.visible = false; else m.visible = true; });
    this._marcas.delete(id);
  }
  /** Material "resaltado" de la pieza objetivo: un CLON del material original de la pieza (se ve
   * su color/textura real, no un color solido) con un tinte amarillo suave que respira/pulsa
   * (ver _actualizarResaltado). Pedido del equipo: "no quiero todo amarillo el motor, quiero que
   * se vea el color de la pieza, a lo mejor un poquito amarillo, para ver como se va armando".
   * Se cachea por malla (en userData) para no clonar el material cada vez que se vuelve a marcar. */
  _matResaltado(m) {
    const u = m.userData; if (u._matResaltado) { this._resaltadas.add(u._matResaltado); return u._matResaltado; }
    const base = u.originalMaterial || m.material;
    const c = base && base.clone ? base.clone() : new B3.MeshStandardMaterial();
    c.transparent = false; c.depthWrite = true; c.depthTest = true; c.opacity = 1;
    c._colorBase = c.color ? c.color.clone() : new B3.Color(0xffffff);
    if (!c.emissive) c.emissive = new B3.Color(0, 0, 0);
    c._emisivoBase = c.emissive.clone();
    u._matResaltado = c; this._resaltadas.add(c); return c;
  }
  /** Hace "respirar" el tinte amarillo de todas las piezas resaltadas en este instante (llamado cada cuadro). */
  _actualizarResaltado() {
    if (!this._resaltadas.size) return;
    const t = 0.14 + 0.12 * (0.5 + 0.5 * Math.sin(this._pulso)), am = this._colorResalte || (this._colorResalte = new B3.Color(0xffd23f));
    this._resaltadas.forEach((c) => { if (c.color) c.color.copy(c._colorBase).lerp(am, t); if (c.emissive) c.emissive.copy(c._emisivoBase).lerp(am, t * 0.55); });
  }
  _limpiarMarcas() { [...this._marcas.keys()].forEach((id) => this._quitarMarca(id)); }
  _sincronizarMarcadorCarro() {
    const j = this.juego, p = j.pasoActual(), o = this.activo ? j.objetivo() : null, deseado = new Map();
    if (this.activo && p) p.tareas.slice(j.tarea).forEach((t) => { if (this.mc._retirada(t.pieza)) deseado.set(t.pieza, 'fan'); });
    if (o && this.mc._retirada(o.pieza)) deseado.set(o.pieza, 'obj');
    [...this._marcas.entries()].forEach(([id, tipo]) => { if (deseado.get(id) !== tipo) this._quitarMarca(id); });
    deseado.forEach((tipo, id) => { if (this._marcas.get(id) !== tipo) this._ponerMarca(id, tipo); });
  }
  _desmarcar() { if (this._marcada) { this._meshesDe(this._marcada).forEach((m) => { const u = m.userData; if (this.asm.removed.has(this._marcada) && u._matResaltado && m.material === u._matResaltado) { m.material = this.E._ghostMat; this._resaltadas.delete(u._matResaltado); } m.renderOrder = 0; }); this._marcada = null; } }
  _mostrarTodas() { LTG_PARTS.forEach((p) => this._meshesDe(p.id).forEach((m) => { m.visible = true; })); }
  _sincronizarMarcador() {
    if (this.modo === 'carro') { this._sincronizarMarcadorCarro(); return; }
    const o = this.activo ? this.juego.objetivo() : null; const id = o && this.asm.removed.has(o.pieza) ? o.pieza : (o && o.etapa !== 'instalar' && o.etapa !== 'medir_bloque' ? o.pieza : (o ? o.pieza : null));
    if (this._marcada && this._marcada !== id) this._desmarcar();
    for (const p of LTG_PARTS) { const rem = this.asm.removed.has(p.id), esObj = p.id === id; this._meshesDe(p.id).forEach((m) => { if (rem) { m.visible = esObj; if (esObj && m.userData.ghost) { m.material = this._matResaltado(m); m.renderOrder = 0; } } else if (!m.visible) m.visible = true; }); }
    if (id && !this.asm.removed.has(id)) { this._meshesDe(id).forEach((m) => { m.visible = true; }); }     // etapa de torque: la pieza ya está puesta
    this._marcada = id && this.asm.removed.has(id) ? id : null;
  }

  // ------------------------------------------------------------------ por cuadro
  update(dt) {
    if (!this.activo || !this.tray) return; const A = this.A, cam = A.camera;
    cam.updateMatrixWorld(); this.tray.position.copy(cam.position); this.tray.quaternion.copy(cam.quaternion); this.tray.scale.setScalar(1);
    this._tLay = (this._tLay || 0) + dt; if (this._tLay > 0.4) { this._tLay = 0; this._layout(); }
    if (!this._adjuntas) this._adjuntarBabylon();
    this._tVis += dt; if (this._tVis > 0.2) { this._tVis = 0; this._sincronizarMarcador(); this._actualizarArrastrePieza(); }
    this._pulso += dt * 4; this._actualizarResaltado();
    for (const h of Object.values(this.herramientas)) { if (h.bn && h !== this.arrastrando) { h.mesh.rotation.y = -0.22 + (this.herrSel === h.id ? 0.35 * Math.sin(this._pulso * 0.7) : 0); } }
    this._marcarHerramienta();
  }
  /** Aro que pulsa alrededor de la herramienta que pide la tarea actual (incluida "mano" si es a mano limpia); se oculta si ya la tienes en la mano. */
  _marcarHerramienta() {
    if (!this.anillo) return;
    const j = this.juego, o = j && !j.terminado && !j.esperaRespuesta ? j.objetivo() : null;
    const id = o ? (o.herramienta || 'mano') : null, h = id && this.herramientas[id];
    if (!h || h === this.arrastrando) { this.anillo.visible = false; return; }
    const onda = Math.sin(this._pulso * 1.5);
    this.anillo.visible = true; this.anillo.position.copy(h.home);
    this.anillo.scale.setScalar(Math.max(0.03, h.radio * 1.4) * h.escala * (1 + 0.09 * onda));
    this.anillo.material.opacity = 0.55 + 0.35 * onda;
  }

  // ------------------------------------------------------------------ interfaz (panel «Construir»)
  _msg(txt, tipo = 'info') { const e = $('juego-msg'); if (e) { e.textContent = txt; e.className = 'juego-msg ' + tipo; } try { notify(txt, tipo === 'error' ? 'warn' : tipo === 'ok' ? 'ok' : 'info'); } catch (e2) { /* sin notificador */ } }
  /** Pantalla de bienvenida STEAM (una sola vez por navegador). Devuelve true si el alumno decide empezar. */
  /** Pantalla de bienvenida STEAM con la elección de juego. Devuelve 'motor', 'carro' u 'ok' (empezar), o null si el alumno la cierra.
   *  forzar: se muestra siempre (botón «Jugar»); si no, solo la primera vez en ese navegador. */
  _bienvenida(forzar = false) {
    const dlg = $('dlg-bienvenida'); let vista = false; try { vista = !!this.store && this.store.getItem('camaro_bienvenida_vista') === '1'; } catch (e) { /* sin almacenamiento */ }
    if (!dlg || (vista && !forzar)) return Promise.resolve('ok');
    return new Promise((res) => {
      dlg.addEventListener('close', () => { const v = dlg.returnValue; const ok = !!v && v !== 'cancelar'; if (ok) { try { this.store.setItem('camaro_bienvenida_vista', '1'); } catch (e) { /* ignora */ } } res(ok ? v : null); }, { once: true });
      try { dlg.returnValue = ''; dlg.showModal(); } catch (e) { res('ok'); }
    });
  }

  /** modo con el autoguardado más reciente ('motor' | 'carro' | null) */
  _modoGuardado() {
    const t = (g) => (g && g.data.auto ? Date.parse(g.data.auto.t) || 1 : 0), a = t(this.guardados.motor), b = t(this.guardados.carro);
    return !a && !b ? null : b > a ? 'carro' : 'motor';
  }
  _deseleccionar() { this.herrSel = null; document.querySelectorAll('[data-herr]').forEach((b) => b.setAttribute('aria-pressed', 'false')); }
  _ui() {
    document.querySelectorAll('[data-herr]').forEach((b) => b.addEventListener('click', () => { const id = b.getAttribute('data-herr'); this.herrSel = this.herrSel === id ? null : id; document.querySelectorAll('[data-herr]').forEach((x) => x.setAttribute('aria-pressed', String(x.getAttribute('data-herr') === this.herrSel))); this._msg(this.herrSel ? 'Herramienta elegida: ' + (HERRAMIENTAS[this.herrSel] ? HERRAMIENTAS[this.herrSel].nombre : 'manos') + '. Haz clic en la pieza que brilla.' : 'Sin herramienta: arrastra una desde la bandeja 3D o elige una aquí.', 'info'); }));
    const on = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', fn); };
    on('btn-jugar', async () => { if (this.A.juegoBloques) { if (this.A.juegoBloques.activo) this.A.juegoBloques.salir(); else this.A.juegoBloques.entrar(); return; }   // «Jugar» = armar desde cero por bloques (la guia con herramientas sigue en Taller 3D)
      const t = document.querySelector('button[data-tab="tab-construir"]'); if (t) t.click(); if (this.activo) return; const v = await this._bienvenida(true); if (v === 'motor' || v === 'carro') { const g = this.guardados[v]; this.entrar(!!(g && g.data.auto && !(this.juegos[v] && this.juegos[v].terminado)), v); } else if (v) { const b = $('juego-iniciar-carro'); if (b && !b.hidden) b.focus(); } });
    on('juego-iniciar', async () => { if (this.activo) { this.salir(); return; } const v = await this._bienvenida(); if (v) this.entrar(false, v === 'carro' ? 'carro' : 'motor'); });
    on('juego-iniciar-carro', async () => { if (this.activo) return; const v = await this._bienvenida(); if (v) this.entrar(false, v === 'motor' ? 'motor' : 'carro'); });
    on('juego-aplicar', () => {   // ruta por teclado (sin arrastrar): herramienta elegida + pieza que toca
      if (!this.activo) { this._msg('Pulsa «Empezar» primero.', 'info'); return; } const o = this.juego.objetivo(); if (!o) return;
      if (!this.herrSel) { this._msg('Elige primero una herramienta (o «Manos») y vuelve a pulsar «Usar en la pieza».', 'info'); return; }
      this._resolver(this.juego.usar(this.herrSel === 'manos' ? null : this.herrSel, o.pieza), this.herrSel, o.pieza);
    });
    on('juego-continuar', () => { if (!this.activo) this.entrar(true, this._modoGuardado() || 'motor'); else this.guardado.cargarAuto(); });
    on('juego-anterior', () => { if (!this.pasoAnterior()) this._msg('Todavía no hay un paso anterior al que regresar.', 'info'); });
    on('juego-reiniciar', () => { if (!this.activo) this.entrar(false, this.modo); else this.reiniciar(); });
    on('juego-pista', () => { if (!this.activo) return; const p = this.juego.pista(); if (p) this._msg('💡 ' + p.texto + ` (−${-p.costo} pts)`, 'info'); this._refrescar(); });
    on('juego-enfocar', () => this._enfocar());
    on('juego-arrancar', () => { if (!this.activo) return; const o = this.juego.objetivo(), id = o ? o.pieza : 'block'; this._resolver(this.juego.usar('medidor', id), 'medidor', id); });
    on('juego-punto', () => { const p = this.guardado.punto('Punto manual ' + new Date().toLocaleTimeString('es-MX')); this._msg('Punto de control guardado: ' + p.nombre, 'ok'); });
    on('juego-exportar', () => { this.guardado.exportar(); });
    const inp = $('juego-importar'); if (inp) inp.addEventListener('change', async () => { const f = inp.files && inp.files[0]; if (!f) return; const r = await this.guardado.importar(f); this._msg(r.mensaje, r.ok ? 'ok' : 'error'); inp.value = ''; if (r.ok) this._refrescar(); });
    on('bitacora-md', () => this.bitacora.exportarMarkdown()); on('bitacora-json', () => this.bitacora.exportarJSON()); on('bitacora-limpiar', () => this.bitacora.limpiar());
    on('telemetria-alternar', () => { const a = $('telemetria'); a.hidden = !a.hidden; $('telemetria-alternar').setAttribute('aria-expanded', String(!a.hidden)); });
  }
  _listeners() {
    const cont = $('canvas-container'); cont.addEventListener('pointerdown', (e) => this._alPresionar(e), true);
    window.addEventListener('pointermove', (e) => { this._ultimo.x = e.clientX; this._ultimo.y = e.clientY; }, true); window.addEventListener('pointerup', (e) => { this._ultimo.x = e.clientX; this._ultimo.y = e.clientY; this._alSoltarPuntero(); }, true);
    cont.addEventListener('click', (e) => this._alClic(e), true);
    window.addEventListener('pagehide', () => { try { this.guardado.guardarAuto(true); } catch (e) { /* ignora */ } });
    window.addEventListener('keydown', (e) => { if (!this.activo || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return; if (e.key === 'h' || e.key === 'H') $('juego-pista').click(); });
  }
  _enfocar() {
    const o = this.juego.objetivo(); if (!o) return; const z = this._zonaPieza(o.pieza); const ms = this._meshesDe(o.pieza); if (!ms.length) return;
    const box = new B3.Box3(); ms.forEach((m) => { m.updateMatrixWorld(true); box.union(new B3.Box3().setFromObject(m)); }); const c = box.getCenter(new B3.Vector3()), R = Math.max(0.1, box.getSize(new B3.Vector3()).length());
    const ctl = this.A.controls, cam = this.A.camera; const dir = cam.position.clone().sub(ctl.target).normalize(); ctl.target.copy(c); cam.position.copy(c).addScaledVector(dir, Math.max(0.9, R * 2.6)); ctl.update();
  }
  /** v7.7: ficha con FOTO de la pieza que toca (sale de la Escuela del Taller, escuela.js). Si no hay foto (piezas del carro), se oculta. */
  _fichaPieza(id) {
    const txt = $('juego-tarea-txt'); if (!txt) return; let f = $('juego-ficha');
    const d = id && typeof window.escuelaFicha === 'function' ? window.escuelaFicha(id) : null;
    if (!d) { if (f) f.hidden = true; return; }
    if (!f) {
      f = document.createElement('figure'); f.id = 'juego-ficha'; f.className = 'juego-ficha';
      f.innerHTML = '<img alt="" width="96" height="96" loading="lazy"><figcaption><b></b><span></span><em></em><button type="button" class="btn btn-sm">📒 Ver en la libreta</button></figcaption>';
      f.querySelector('button').addEventListener('click', () => { const k = f.dataset.pieza; if (window.abrirLibreta) window.abrirLibreta(k); });
      txt.after(f);
    }
    f.hidden = false; if (f.dataset.pieza === id) return; f.dataset.pieza = id;
    const img = f.querySelector('img'); img.src = d.foto; img.alt = d.nombre;
    f.querySelector('b').textContent = d.nombre; f.querySelector('span').textContent = d.que; f.querySelector('em').textContent = `Para instalarla: ${d.herr} · paso ${d.paso} del armado`;
  }
  _refrescar() {
    const j = this.juego; if (!j) return;
    if (this.activo && !j.terminado && j.tarea === 0 && j.etapa === 0 && !j.esperaRespuesta && this._inicios[this.modo] && !this._inicios[this.modo][j.paso]) {
      try { this._inicios[this.modo][j.paso] = JSON.parse(JSON.stringify(this._estado())); } catch (err) { /* sin estado */ }
    }
    const ant = $('juego-anterior'); if (ant) { ant.hidden = !this.activo; ant.disabled = this._pasoAnteriorDestino() < 0; } const set = (id, t) => { const e = $(id); if (e) e.textContent = t; }; const pr = j.progreso();
    const barra = $('juego-barra'); if (barra) { barra.max = j.total; barra.value = pr.hechas; }
    set('juego-progreso', `Tareas ${pr.hechas} / ${pr.total} · puntos ${j.puntos}`);
    const ini = $('juego-iniciar'); if (ini) { ini.textContent = this.activo ? 'Salir de la guía' : 'Armar el motor'; ini.hidden = false; }
    const inc = $('juego-iniciar-carro'); if (inc) inc.hidden = this.activo || !this.guardados.carro;
    const cont = $('juego-continuar'); if (cont) cont.hidden = this.activo || !this._modoGuardado();
    const p = j.pasoActual() || j.pasos[j.pasos.length - 1];
    set('juego-titulo', j.terminado ? '🏁 Guía completada' : `Paso ${p.n} de ${j.pasos.length}: ${p.titulo}`); set('juego-objetivo', j.terminado ? (this.modo === 'carro' ? 'Armaste el Camaro completo y arrancó. Revisa tu bitácora y exporta tu progreso.' : 'Armaste el motor LTG completo. Revisa tu bitácora y exporta tu progreso.') : p.objetivo);
    const dl = $('juego-steam'); if (dl) { dl.textContent = ''; const N = { S: 'S · Ciencia', T: 'T · Tecnología', E: 'E · Ingeniería', A: 'A · Arte y diseño', M: 'M · Matemáticas' }; for (const k of ['S', 'T', 'E', 'A', 'M']) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = N[k]; dd.textContent = p.STEAM[k]; dl.append(dt, dd); } }
    const nombre = (id) => (this.asm.byId[id] ? this.asm.byId[id].name : id); const t = j.tareaActual(), et = j.etapaActual();
    const ET = { instalar: 'Instalar', torque: 'Apretar con el medidor', gap: 'Ajustar el huelgo', medir_bloque: 'Medir el bloque', verificar: 'Medir con el medidor', arrancar: 'Arrancar y medir' };
    set('juego-tarea-txt', j.terminado ? '—' : t ? `${ET[et] || et}: ${nombre(t.pieza)} — herramienta: ${et === 'instalar' ? (t.herramienta ? HERRAMIENTAS[t.herramienta].nombre : 'manos (clic)') : HERRAMIENTAS.medidor.nombre}` : '—');
    this._fichaPieza(!j.terminado && t ? t.pieza : null);
    const ol = $('juego-lista-tareas'); if (ol) { ol.textContent = ''; p.tareas.forEach((x, i) => { const li = document.createElement('li'); const done = j.pasoActual() !== p ? true : i < j.tarea; li.textContent = nombre(x.pieza) + (x.etapas.length > 1 ? ' (' + x.etapas.map((e) => ET[e] || e).join(' → ') + ')' : ''); if (done) li.className = 'hecha'; else if (i === j.tarea) li.className = 'actual'; ol.appendChild(li); }); }
    const arr = $('juego-arrancar'); if (arr) { arr.hidden = !(this.activo && et === 'arrancar'); arr.textContent = this.modo === 'carro' ? '⚙️ Arrancar el Camaro' : '⚙️ Arrancar motor'; }
  }
}
