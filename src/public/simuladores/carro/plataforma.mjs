/**
 * plataforma.mjs — Capa de integracion con la plataforma (v7.5.0). No toca la fisica ni el aspecto del auto.
 *
 *  1. RUTA STEAM: 5 fases desbloqueables en orden (S -> T -> E -> A -> M, el orden de la palabra STEAM). El avance se guarda en `avance_rutas`
 *     (localStorage, PostgreSQL del navegador si esta activo y el guardado del Core si la pagina lo trae).
 *       M  compuerta de calculo (Ackermann, relacion de engranes, frenado)   -> abre S
 *       S  laboratorio del ciclo Otto con preguntas                         -> abre E
 *       E  ensamblaje por pasos (guia del taller)                           -> abre T
 *       T  juego de bloques «Arma tu Camaro desde cero» (42 pasos)          -> abre A
 *       A  diseno: color de carroceria y ENTREGA (archivo JSON)
 *  2. TELEMETRIA ESTANDAR: matematicas_intento, ciencia_intento, objeto_colocado, programa_ejecutado (con proyecto_id).
 *  3. MODO PROFESOR: ?alumno=ID abre el avance de ese alumno en SOLO LECTURA (o se carga su archivo de entrega).
 *  4. MEDIDOR DE FPS (10 s) con el nombre de la tarjeta grafica, para medir en equipos reales.
 *  5. FISICA EXTENDIDA en vivo (modelo termico, suspension por esquina, aerodinamica, aquaplaning): se calcula en paralelo
 *     con la telemetria del auto y se MUESTRA; todavia no modifica la conduccion (las pruebas de fisica no cambian).
 *  Con ?libre en la URL las fases no bloquean nada (para demostraciones y pruebas automaticas).
 *
 *  v7.8.2 (guardado, integración y aprendizaje):
 *   - Identidad: sesión de la plataforma STEAM (roles del servidor) o cuenta local (identidad.mjs).
 *   - Telemetría, bitácora y guardados SEPARADOS por alumno, proyecto e intento; la bandeja general vieja se reparte.
 *   - Las colas de eventos y de avance solo se vacían cuando la base CONFIRMA la escritura.
 *   - Entrega: solo con los eventos del alumno, con el estado completo del carro (estado_carro.mjs), versión y fecha;
 *     si la plataforma ofrece STEAM.entregar() se envía al servidor y se guarda el ACUSE de recepción.
 *   - Indicador claro: «solo en este equipo» / «sincronizado».
 *   - Orden de la Ruta configurable (?orden=, ?secuencia=libre o la sesión). Fase A pide justificar el color.
 *   - «Terminada» y «demostrada» por separado; intentos, ayudas y errores numéricos guardados aparte.
 *   - Cuaderno de ingeniería (conocimiento.mjs): hipótesis, decisiones defendidas, explicaciones, lecciones y revisión docente.
 */
import { Telemetria, PROYECTO_ID, clasificarPregunta } from './telemetria_std.mjs';
import { FasesSteam, ORDEN, NOMBRES, CONFIG, CLAVE, problemasM, problemasS, evaluar, eficienciaOtto } from './fases_steam.mjs';
import { parametroAlumno, soloLectura, resumenAlumno } from './modo_profesor.mjs';
import { ModeloTermicoMotor, FrenoDisco, LlantaTermica, Suspension, aerodinamica, factorAquaplaning } from './camaro_physics_ext.mjs';
import { conectarCore, EVENTO_SYNC } from './guardado_core.mjs';
import { repartirBandejaGeneral } from './telemetria_std.mjs';
import { configOrden } from './fases_steam.mjs';
import { identidad, claveAlumno, sesionPlataforma, modoIntegrado, puedeRevisar, alCambiarAlumno } from './identidad.mjs';
import { capturar as capturarEstado, restaurar as restaurarEstado, validarEstado } from './estado_carro.mjs';
import { Cuaderno, RETOS, TIPOS } from './conocimiento.mjs';
import { OBJETIVOS } from './evidencias.mjs';

const html = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const leer = (st, k, d) => { try { const v = st && st.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const K_FPS = 'cdc_fps_v1', K_USUARIOS = 'cdc_usuarios_v1', K_PARTIDAS = 'cdc_partidas_v1', K_TEL = 'cdc_telemetria_std_v1', K_ENTREGAS = 'cdc_entregas_v1', K_CONOC = 'cdc_conocimiento_v1';
const AYUDA = { M: 'Resuelve los cálculos del carro que ya armaste.', S: 'Laboratorio del ciclo Otto.', E: 'Ensamblaje por pasos en el taller.', T: 'Juego de bloques de 42 pasos.', A: 'Elige el color y entrega.' };

export class Plataforma {
  /** A: AppState · o: { store, search, cuentas } (o.* solo para pruebas) */
  constructor(A, o = {}) {
    this.A = A; const search = o.search !== undefined ? o.search : (typeof location !== 'undefined' ? location.search : '');
    this.alumnoProfesor = parametroAlumno(search); this.profesor = this.alumnoProfesor !== null; this.libre = /[?&]libre\b/.test(search);
    const base = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    this.base = base; this.store = this.profesor && base ? soloLectura(base) : base;
    this.cuentas = o.cuentas || (A.juegoBloques && A.juegoBloques.cuentas) || null;
    this.core = conectarCore(undefined, this.store);
    this.ordenCfg = configOrden(search, sesionPlataforma());
    const id = this._id();
    // v7.8.2: la bandeja general de versiones anteriores (eventos de varias cuentas mezclados) se reparte por alumno
    if (!this.profesor && this.store) { try { repartirBandejaGeneral(this.store, K_TEL, (a) => claveAlumno(K_TEL, { ...id, alumno: a, intento: '1' })); } catch (e) { /* */ } }
    this.tel = new Telemetria({ almacen: this.store, clave: claveAlumno(K_TEL, id), ctx: { alumno_id: this.alumno(), sesion_id: (A.db && A.db.sesion) || 'sin-sesion' }, alEmitir: (e) => this._alEmitir(e) });
    this.fases = new FasesSteam({ almacen: this.store, alumno: this.alumno(), telemetria: this.profesor ? null : this.tel, ...this.ordenCfg });
    this.cuaderno = new Cuaderno({ store: this.store, clave: claveAlumno(K_CONOC, id), autor: id.alumno, intento: id.intento, appVersion: (A.appVersion && A.appVersion.version) || '' });
    this.sync = { ...this.core.estado }; this.vista = 'ruta';
    try { if (typeof addEventListener === 'function') addEventListener(EVENTO_SYNC, (e) => { this.sync = e.detail || this.sync; this._pintarSync(); }); } catch (e) { /* sin DOM */ }
    alCambiarAlumno(() => { this._sincronizar(); this._pintar(); });
    this.sel = this.fases.faseActual() || ORDEN[ORDEN.length - 1]; this.color = null; this.pasosGuia = new Set(); this.entregaCargada = null;
    this.ext = { motor: new ModeloTermicoMotor(), frenos: [0, 1, 2, 3].map(() => new FrenoDisco()), llantas: [0, 1, 2, 3].map(() => new LlantaTermica()), susp: new Suspension(), t: 0, ult: null };
    this._ui();
  }
  /** Identidad actual (sesión de la plataforma, cuenta local o invitado). Si el panel tiene su propia referencia a cuentas, se respeta. */
  _id() { const id = identidad(); if (id.origen === 'invitado' && this.cuentas && this.cuentas.usuario) return { ...id, alumno: this.cuentas.usuario.usuario, rol: this.cuentas.usuario.rol === 'admin' ? 'admin' : 'alumno', origen: 'cuenta-local' }; return id; }
  alumno() { if (this.profesor) return this.alumnoProfesor; return this._id().alumno; }
  /** Si cambio la cuenta (inicio o cierre de sesion), se cargan las fases de ese alumno. */
  _sincronizar() {
    const a = this.alumno(); if (a === this.fases.alumno) return;
    const id = { ...this._id(), alumno: a };
    this.tel.cambiarClave(claveAlumno(K_TEL, id), { alumno_id: a });   // v7.8.2: cada alumno con su bandeja
    this.cuaderno.cambiarClave(claveAlumno(K_CONOC, id), a, id.intento);
    this.fases = new FasesSteam({ almacen: this.store, alumno: a, telemetria: this.profesor ? null : this.tel, ...this.ordenCfg }); this.pasosGuia = new Set(); this.sel = this.fases.faseActual() || this.fases.orden[this.fases.orden.length - 1];
  }
  // Los eventos y el avance van a PostgreSQL POR LOTES (cada 4 s, una consulta por lote): asi el juego nunca espera a la base.
  _alEmitir(e) { (this._colaEv || (this._colaEv = [])).push(e); if (this._colaEv.length > 600) this._colaEv.shift(); this._programar(); }
  _persistir(f) {
    const s = this.fases.s; try { this.core.guardar('avance_rutas:' + s.alumno, s); } catch (e) { /* */ }
    (this._colaAv || (this._colaAv = new Map())).set(s.alumno + '|' + f, { alumno: s.alumno, fase: f, datos: { ...s.fases[f] } }); this._programar();
  }
  /** Cuántos envíos esperan confirmación de la base. */
  pendientes() { return (this._colaEv ? this._colaEv.length : 0) + (this._colaAv ? this._colaAv.size : 0); }
  _programar() { if (this._tEnvio || typeof setTimeout === 'undefined') return; this._tEnvio = setTimeout(() => { this._tEnvio = null; this.vaciarCola(); }, 4000); }
  /** Envia lo pendiente a PostgreSQL (si esta activa). Si la base no esta lista, lo pendiente se conserva para el siguiente intento. */
  vaciarCola() { this._envio = (this._envio || Promise.resolve()).then(() => this._vaciar(), () => this._vaciar()); return this._envio; }   // de uno en uno: un envio espera al anterior
  async _vaciar() {
    const db = this.A.db; if (!db || !db.activa) return 0; let n = 0;
    try {
      // v7.8.2: antes los eventos y el avance se SACABAN de la cola antes de esperar a la base; si la escritura fallaba se perdían.
      // Ahora se envía una copia y solo se retira de la cola lo que la base confirmó.
      const ev = this._colaEv || [];
      if (ev.length && db.registrarEventos) {
        const lote = ev.slice(), ok = await db.registrarEventos(lote);
        if (ok === lote.length) { const enviados = new Set(lote); this._colaEv = (this._colaEv || []).filter((e) => !enviados.has(e)); n += ok; }
      }
      if (this._colaAv && db.guardarAvance) {
        for (const [k, a] of [...this._colaAv.entries()]) { const ok = await db.guardarAvance(a.alumno, a.fase, a.datos); if (ok && this._colaAv.get(k) === a) { this._colaAv.delete(k); n++; } }
      }
    } catch (e) { /* la base es opcional */ }
    return n;
  }

  // ------------------------------------------------------------------ compuertas (las llaman el taller y el juego)
  /** true si se puede entrar a la fase. En modo profesor nada se puede jugar (solo lectura). */
  puede(f) { this._sincronizar(); if (this.profesor) return false; return this.libre || this.fases.desbloqueada(f); }
  /** Abre el panel en la fase pendiente y explica por que esta bloqueado. */
  avisar(f) {
    const pend = this.fases.faseActual();
    this.abrir(pend || f, this.profesor ? 'Modo profesor: solo lectura. No se puede jugar con la cuenta de un alumno.' : `La fase ${f} (${NOMBRES[f]}) se abre al completar la fase ${pend} (${NOMBRES[pend]}).`);
  }

  // ------------------------------------------------------------------ eventos que llegan del simulador
  /** juego de bloques: tipo = 'colocado' | 'pregunta' | 'fin' */
  alJuego(tipo, d = {}) {
    if (this.profesor) return; this._sincronizar();
    try {
      if (tipo === 'colocado') { this.tel.emitir('objeto_colocado', { paso_id: d.paso_id, pieza: d.pieza, modo: d.ayuda ? 'con_ayuda' : 'solo', puntos: d.puntos | 0 }); if (this.puede('T')) { this.fases.registrar('T', { pasos: d.n | 0, puntaje: d.puntaje | 0 }); this._persistir('T'); } }
      else if (tipo === 'pregunta') {
        const q = d.pregunta || {}, ev = q.area === 'M' ? 'matematicas_intento' : q.area ? 'ciencia_intento' : clasificarPregunta(q);
        this.tel.emitir(ev, { modulo: 'T', pregunta_id: 'paso-' + d.paso_id, correcta: !!d.correcta, respuesta: d.respuesta | 0, objetivo: q.objetivo || 'OBJ-T2', habilidad: q.habilidad || 'explicar', clasificacion: q.area ? 'declarada' : 'inferida', repaso: !!d.repaso });
      } else if (tipo === 'fin') {
        this.tel.emitir('programa_ejecutado', { programa: 'armar_desde_cero', pasos_completados: d.pasos | 0, puntaje: d.puntaje | 0, duracion_s: d.duracion_s | 0, aciertos: d.aciertos | 0, preguntas: d.preguntas | 0, sin_ayuda: d.propias | 0, con_ayuda: d.ayudas | 0 });
        if (this.puede('T')) { this.fases.registrar('T', { pasos: d.pasos | 0, puntaje: d.puntaje | 0, aciertos: d.aciertos | 0, preguntas: d.preguntas | 0, propias: d.propias | 0, ayudasColocar: d.ayudas | 0, ayudas: d.ayudas | 0 }); this._persistir('T'); }
      }
    } catch (e) { console.warn('[plataforma] evento del juego', e); }
    this._pintar();
  }
  /** guia del taller: se cerro un paso */
  alPasoGuia(paso, modo = 'motor') {
    if (this.profesor) return; this._sincronizar(); this.pasosGuia.add(modo + ':' + paso);
    const j = this.A.taller && this.A.taller.juego, pistas = j ? j.pistas | 0 : 0, errores = j ? j.errores | 0 : 0;
    try { this.tel.emitir('programa_ejecutado', { programa: 'guia_' + modo, pasos_completados: this.pasosGuia.size, pistas, errores }); if (this.puede('E')) { this.fases.registrar('E', { pasos: Math.max(this.pasosGuia.size, this.fases.s.fases.E.mejor | 0), pistas, errores, ayudas: pistas }); this._persistir('E'); } } catch (e) { console.warn('[plataforma] paso de guia', e); }
    this._pintar();
  }
  alColor(hex) { this.color = hex; if (this.abierto && this.sel === 'A') this._pintar(); }

  // ------------------------------------------------------------------ fisica extendida en vivo (solo se muestra)
  update(dt, t) {
    if (!t || !(dt > 0) || dt > 0.25) return; const x = this.ext, v = Math.max(0, (t.speed_kmh || 0) / 3.6), m = t.massKg || 1500, ax = (t.ax_g || 0) * 9.80665, ay = (t.ay_g || 0) * 9.80665;
    const mot = x.motor.paso(dt, { potenciaMec_kW: Math.max(0, t.power_kW || 0), rpm: t.rpm || 800, velocidad_ms: v });
    const sus = x.susp.paso(Math.min(dt, 0.02), ax, ay);
    const parFreno = ax < 0 ? (m * -ax * 0.33) / 4 : 0, omega = v / 0.33, F = (m * Math.hypot(ax, ay)) / 4;
    const fr = x.frenos.map((f, i) => f.paso(dt, parFreno * (i < 2 ? 1.4 : 0.6), omega, v)), ll = x.llantas.map((l) => l.paso(dt, F, 0.03 * v + 0.2 * Math.abs(ay) / 9.8, v));
    const aero = aerodinamica(v, (t.slipAngle_deg ? (t.slipAngle_deg[2] + t.slipAngle_deg[3]) / 2 : 0), sus.cabeceo_deg);
    x.ult = { mot, sus, fr, ll, aero, aqua: factorAquaplaning(v, ll[0].presion_kPa, this.aguaMm || 0), v }; x.t += dt;
    if (this.abierto && x.t > 0.25) { x.t = 0; this._pintarFisica(); }
  }

  // ------------------------------------------------------------------ interfaz
  _ui() {
    if (typeof document === 'undefined') return;
    const css = document.createElement('style');
    css.textContent = `
#ps-boton{position:fixed;left:12px;top:64px;z-index:45;background:#16202e;color:#f4a228;border:1px solid #f4a228;border-radius:8px;padding:7px 12px;font:600 13px Inter,system-ui,sans-serif;cursor:pointer}
#ps-boton:hover{background:#1f2c40} body.jb-on #ps-boton{display:none}
#ps-boton.ps-en-cab{position:static;padding:6px 10px}
#ps-panel{position:fixed;left:12px;top:104px;z-index:46;width:min(430px,calc(100vw - 24px));max-height:calc(100vh - 120px);overflow:auto;background:rgba(16,22,32,.97);color:#e8edf4;border:1px solid #2c3a50;border-radius:10px;padding:12px 14px;font:13px/1.45 Inter,system-ui,sans-serif;display:none;box-shadow:0 10px 30px rgba(0,0,0,.5)}
#ps-panel.on{display:block} #ps-panel h3{margin:0 0 6px;font-size:16px;color:#f4a228} #ps-panel h4{margin:12px 0 6px;font-size:13px;color:#9fb3cc;text-transform:uppercase;letter-spacing:.04em}
#ps-panel .ps-fases{display:flex;gap:6px;margin:8px 0} #ps-panel .ps-f{flex:1;border:1px solid #2c3a50;border-radius:8px;background:#141c29;color:#e8edf4;padding:6px 2px;text-align:center;cursor:pointer;font:inherit}
#ps-panel .ps-f b{display:block;font-size:17px} #ps-panel .ps-f small{display:block;font-size:10px;color:#9fb3cc}
#ps-panel .ps-f.hecha{border-color:#3fb37f} #ps-panel .ps-f.hecha b{color:#3fb37f} #ps-panel .ps-f.cerrada{opacity:.45} #ps-panel .ps-f.sel{outline:2px solid #f4a228}
#ps-panel .ps-barra{height:6px;background:#22304a;border-radius:3px;overflow:hidden} #ps-panel .ps-barra i{display:block;height:100%;background:#3fb37f}
#ps-panel label{display:block;margin:8px 0 2px} #ps-panel input[type=number],#ps-panel input[type=text]{width:120px;background:#0e141d;color:#e8edf4;border:1px solid #33455f;border-radius:6px;padding:5px 7px;font:inherit}
#ps-panel select{max-width:100%;background:#0e141d;color:#e8edf4;border:1px solid #33455f;border-radius:6px;padding:5px 7px;font:inherit} #ps-panel textarea{box-sizing:border-box} #ps-panel input[type=range]{width:100%} #ps-panel button.ps-b{background:#22304a;color:#e8edf4;border:1px solid #33455f;border-radius:7px;padding:6px 11px;margin:6px 6px 0 0;cursor:pointer;font:inherit}
#ps-panel button.ps-b.prim{background:#f4a228;color:#141c29;border-color:#f4a228;font-weight:700} #ps-panel button.ps-b:disabled{opacity:.5;cursor:default}
#ps-panel .ps-msg{margin:8px 0;padding:7px 9px;border-radius:7px;background:#1b2740} #ps-panel .ps-msg.ok{background:#173a2c} #ps-panel .ps-msg.aviso{background:#4a2f12}
#ps-panel .ps-bien{color:#3fb37f} #ps-panel .ps-mal{color:#e9806a} #ps-panel table{border-collapse:collapse;width:100%} #ps-panel td,#ps-panel th{border-bottom:1px solid #22304a;padding:3px 5px;text-align:left}
#ps-panel .ps-nota{color:#9fb3cc;font-size:12px} #ps-panel .ps-x{float:right;background:none;border:0;color:#9fb3cc;font-size:18px;cursor:pointer}`;
    document.head.appendChild(css);
    const b = document.createElement('button'); b.id = 'ps-boton'; b.type = 'button'; b.textContent = this.profesor ? '👩‍🏫 Modo profesor' : '🧭 Ruta STEAM'; const fila = document.querySelector('.stats-badges'); if (fila) { b.className = 'btn ps-en-cab'; fila.insertBefore(b, document.getElementById('btn-jugar') || null); } else document.body.appendChild(b); if (!this.profesor) b.hidden = true;   // duplicaba al boton «Probar simulador»; solo queda visible en modo profesor
    const p = document.createElement('section'); p.id = 'ps-panel'; p.setAttribute('aria-label', 'Ruta STEAM'); document.body.appendChild(p);
    this.boton = b; this.panel = p; this.abierto = false; this.aviso = '';
    b.addEventListener('click', () => (this.abierto ? this.cerrar() : this.abrir()));
    p.addEventListener('click', (e) => { const t = e.target.closest ? e.target.closest('[data-ps]') : null; if (t) this._accion(t.dataset.ps, t); });
    p.addEventListener('submit', (e) => { e.preventDefault(); this._accion(e.target.dataset.ps, e.target); });
    p.addEventListener('input', (e) => { if (e.target.name === 'r') this._otto(+e.target.value); });
    p.addEventListener('change', (e) => { if (e.target.name === 'archivo') this._cargarEntrega(e.target.files && e.target.files[0]); });
    this._colocar(); window.addEventListener('resize', () => this._colocar());
    if (this.profesor) this.abrir();
  }
  /** El boton y el panel van justo debajo del encabezado de la pagina (su alto cambia con el tamaño de la ventana). */
  _colocar() {
    try { const h = document.querySelector('.top-header'), oculto = document.body.classList.contains('ui-oculta'), y = oculto ? 8 : Math.max(8, Math.round(h ? h.getBoundingClientRect().bottom : 56) + 8); if (!this.boton.classList.contains('ps-en-cab')) this.boton.style.top = y + 'px'; this.panel.style.top = (this.boton.classList.contains('ps-en-cab') ? y : y + 40) + 'px'; this.panel.style.maxHeight = `calc(100vh - ${y + 16}px)`; } catch (e) { /* queda la posicion por defecto */ }
  }
  abrir(f = null, aviso = '') { this._sincronizar(); if (f) this.sel = f; this.aviso = aviso; this.abierto = true; if (this.panel) { this._colocar(); this.panel.classList.add('on'); this._pintar(); } }
  cerrar() { this.abierto = false; if (this.panel) this.panel.classList.remove('on'); }

  _pintar() {
    if (!this.panel || !this.abierto) return; this._sincronizar();
    if (this.profesor) { this.panel.innerHTML = this._vistaProfesor(); return; }
    if (this.vista === 'cuaderno') { this.panel.innerHTML = this._vistaCuaderno(); return; }
    const est = this.fases.estado(), pct = Math.round(this.fases.progreso() * 100), dom = Math.round(this.fases.dominio() * 100), ord = this.fases.orden.join(' → ');
    const tarjetas = est.map((e) => `<button type="button" class="ps-f ${e.completada ? 'hecha' : e.desbloqueada || this.libre ? '' : 'cerrada'} ${e.fase === this.sel ? 'sel' : ''}" data-ps="fase-${e.fase}" title="${html(AYUDA[e.fase])}"><b>${e.completada ? '✓' : e.desbloqueada || this.libre ? e.fase : '🔒'}</b><small>${html(e.nombre)}</small></button>`).join('');
    this.panel.innerHTML = `<button class="ps-x" data-ps="cerrar" aria-label="Cerrar">×</button><h3>🧭 Ruta STEAM</h3>
      <div class="ps-nota">Alumno: <b>${html(this.alumno())}</b> (${html(this._origenTexto())}) · proyecto <code>${PROYECTO_ID}</code>${this.libre ? ' · <b>modo libre</b> (sin bloqueos)' : ''}</div>
      <div id="ps-sync" class="ps-msg">${this._textoSync()}</div>
      <div class="ps-fases">${tarjetas}</div><div class="ps-barra"><i style="width:${pct}%"></i></div>
      <div class="ps-nota">Actividades terminadas: <b>${pct} %</b> · habilidades demostradas: <b>${dom} %</b> · ${this.fases.secuencial ? 'orden ' + html(ord) : 'construcción libre: cualquier fase en cualquier orden'}</div>
      ${this.aviso ? `<div class="ps-msg aviso">${html(this.aviso)}</div>` : ''}<div id="ps-cuerpo">${this._cuerpo(this.sel)}</div>
      <h4>Mi trabajo</h4><button class="ps-b" data-ps="cuaderno">📓 Cuaderno de ingeniería (${this.cuaderno.entradas.length})</button><button class="ps-b" data-ps="entregar-servidor">📤 Entregar a la plataforma</button><button class="ps-b" data-ps="exportar">Descargar copia (JSON)</button>
      <div class="ps-nota">${this._textoEntrega()}</div>
      <h4>Herramientas</h4><button class="ps-b" data-ps="fps">Medir FPS (10 s)</button>
      <div id="ps-fps" class="ps-nota">${this._textoFps()}</div>
      <h4>Física extendida en vivo</h4><div id="ps-fis" class="ps-nota">Se calcula al conducir (modo conducción). Todavía no cambia el manejo.</div>`;
    if (this.sel === 'S') this._otto(9.5); this._pintarFisica();
  }
  _cuerpo(f) {
    const e = this.fases.s.fases[f], abierta = this.libre || this.fases.desbloqueada(f);
    const cab = `<h4>Fase ${f} · ${html(NOMBRES[f])} ${e.completada ? '<span class="ps-bien">· completada</span>' : ''}</h4>`;
    if (!abierta) { const pend = this.fases.faseActual(); return cab + `<div class="ps-msg">🔒 Esta fase se abre al completar la fase ${pend} (${html(NOMBRES[pend])}).</div>`; }
    if (f === 'M' || f === 'S') {
      const ps = f === 'M' ? problemasM() : problemasS(), min = Math.ceil(CONFIG[f].minimo * ps.length);
      const lab = f === 'S' ? `<div class="ps-msg"><b>Laboratorio del ciclo Otto.</b> Mueve la relación de compresión y observa la eficiencia ideal: η = 1 − r<sup>1−γ</sup> (γ = 1.4).
        <label>Relación de compresión r = <b id="ps-r">9.5</b><input type="range" name="r" min="6" max="14" step="0.1" value="9.5"></label><div id="ps-otto"></div></div>` : `<div class="ps-nota">Compuerta de cálculo: resuélvela antes de armar. Datos del Camaro: batalla 2.811 m, vía 1.588 m, 1.ª 4.56, final 3.27.</div>`;
      return cab + lab + `<form data-ps="evaluar-${f}">${ps.map((p, i) => `<label>${i + 1}. ${html(p.texto)}</label><input type="number" step="any" name="${p.id}" required> ${html(p.unidad)} <span data-res="${p.id}"></span>`).join('')}
        <div><button class="ps-b prim" type="submit">Revisar</button></div><div class="ps-nota">Se aceptan respuestas con 2 % de tolerancia. Para completar: ${min} de ${ps.length}. Intentos: ${e.intentos}.</div></form>`;
    }
    const dem = e.completada ? `<div class="ps-nota">${e.demostrada ? '✔ Habilidad demostrada' : '◻ Actividad terminada; la habilidad aún no queda demostrada'} · intentos ${e.intentos | 0} · ayudas ${e.ayudas | 0}${e.intentos > 1 ? ' (reintentar es parte del proceso, no cuenta en contra)' : ''}</div>` : '';
    if (f === 'E') return cab + `<div class="ps-msg">Ensamblaje por pasos en el taller: guía «Construir el motor». Pasos cerrados: <b>${Math.min(e.mejor | 0, 10)}</b> de ${CONFIG.E.pasos_requeridos} (la guía completa: culata, turbo, encendido y arranque incluidos). Se demuestra sin pistas y con 3 errores o menos.</div>${dem}<button class="ps-b prim" data-ps="ir-E">Ir al taller</button>`;
    if (f === 'T') { const g = e.desglose || {}; return cab + `<div class="ps-msg">Juego de bloques «Arma tu Camaro desde cero». Pasos colocados: <b>${e.mejor | 0}</b> de ${CONFIG.T.pasos_requeridos}.${g.pasos ? `<br>Colocadas sin ayuda: <b>${g.sin_ayuda | 0}</b> · con ayuda: ${g.con_ayuda | 0} · preguntas bien: <b>${g.aciertos | 0}</b> de ${g.preguntas | 0}` : ''}</div>
      <div class="ps-nota">Qué representa: colocar sin ayuda = ubicar cada sistema en el carro (Tecnología); responder = entender para qué sirve cada pieza. Se demuestra con ≥ ${Math.round(CONFIG.T.aciertos_dominio * 100)} % de preguntas bien y ≥ ${Math.round(CONFIG.T.sin_ayuda_dominio * 100)} % de piezas sin ayuda.</div>${dem}<button class="ps-b prim" data-ps="ir-T">Jugar</button>`; }
    const color = this.color || (this.A && this.A.currentColor) || null;
    return cab + `<div class="ps-msg">Diseño: elige el color de la carrocería en el panel «Carrocería» y entrega tu trabajo. Color actual: ${color ? `<b>${html(color)}</b> <span style="display:inline-block;width:14px;height:14px;border-radius:3px;vertical-align:middle;background:${html(color)}"></span>` : '<i>sin elegir</i>'}.</div>
      <label for="ps-just">¿Por qué elegiste ese color? Usa al menos un criterio (calor y luz, visibilidad, orden visual, gusto del cliente…). Mínimo ${CONFIG.A.justificacion_min} caracteres.</label>
      <textarea id="ps-just" name="justificacion" rows="3" style="width:100%;background:#0e141d;color:#e8edf4;border:1px solid #33455f;border-radius:6px;font:inherit">${html(e.justificacion || this._just || '')}</textarea>
      <button class="ps-b prim" data-ps="entregar" ${color ? '' : 'disabled'}>Entregar y cerrar la ruta</button>${e.completada ? '<div class="ps-msg ok">Fase A completada con tu justificación. Usa «Entregar a la plataforma» para enviar todo tu trabajo.</div>' : ''}`;
  }
  _otto(r) { const o = this.panel && this.panel.querySelector('#ps-otto'), l = this.panel && this.panel.querySelector('#ps-r'); if (l) l.textContent = r.toFixed(1); if (o) o.innerHTML = `Eficiencia ideal: <b>${(eficienciaOtto(r) * 100).toFixed(1)} %</b>. A mayor compresión, mayor eficiencia; el LTG usa 9.5 por el turbo.`; }

  _accion(a, el) {
    if (!a) return;
    if (a === 'cerrar') return this.cerrar();
    if (a.startsWith('fase-')) { this.sel = a.slice(5); this.aviso = ''; return this._pintar(); }
    if (a === 'evaluar-M' || a === 'evaluar-S') return this._evaluar(a.slice(-1), el);
    if (a === 'ir-E') { this.cerrar(); try { if (this.A.taller) this.A.taller.entrar(true, 'motor'); } catch (e) { console.warn(e); } return; }
    if (a === 'ir-T') { this.cerrar(); try { if (this.A.juegoBloques) this.A.juegoBloques.entrar(); } catch (e) { console.warn(e); } return; }
    if (a === 'entregar') return this._entregar();
    if (a === 'exportar') return this._descargar(this._entrega());
    if (a === 'entregar-servidor') return this.entregarServidor().then(() => this._pintar());
    if (a === 'cuaderno') { this.vista = 'cuaderno'; return this._pintar(); }
    if (a === 'ruta') { this.vista = 'ruta'; return this._pintar(); }
    if (a === 'cuaderno-agregar') return this._cuadernoAgregar(el);
    if (a === 'cuaderno-revisar') return this._cuadernoRevisar(el);
    if (a === 'cuaderno-concluir') return this._cuadernoConcluir(el);
    if (a === 'cuaderno-exportar') return this._descargar(this.cuaderno.exportar(false), `lecciones_${this.alumno()}_${PROYECTO_ID}.json`);
    if (a === 'abrir-config') return this._abrirConfiguracion();
    if (a === 'fps') return this.medirFps();
  }
  _evaluar(f, form) {
    const ps = f === 'M' ? problemasM() : problemasS(), resp = {}; for (const p of ps) resp[p.id] = form.querySelector(`[name="${p.id}"]`).value;
    const r = evaluar(ps, resp, (this.fases.s.fases[f].intentos | 0) + 1), ev = f === 'M' ? 'matematicas_intento' : 'ciencia_intento';
    // v7.8.2: además de correcto/incorrecto se guarda la respuesta numérica, la unidad, el esperado, el error y el objetivo
    for (const d of r.detalle) { try { this.tel.emitir(ev, { modulo: f, pregunta_id: d.id, correcta: d.correcta, respuesta: d.respuesta, respuesta_num: d.respuesta_num, unidad: d.unidad, esperado: d.esperado, error_rel: d.error_rel, objetivo: d.objetivo, habilidad: d.habilidad, intento: d.intento, clasificacion: 'declarada' }); } catch (e) { /* */ } const s = form.querySelector(`[data-res="${d.id}"]`); if (s) { s.textContent = d.correcta ? '✓ correcto' : '✗ revisa'; s.className = d.correcta ? 'ps-bien' : 'ps-mal'; } }
    const res = this.fases.registrar(f, r); this._persistir(f);
    const m = document.createElement('div'); m.className = 'ps-msg ' + (res.completada ? 'ok' : 'aviso');
    const sig = this.fases.orden[this.fases.orden.indexOf(f) + 1];
    m.textContent = res.completada ? `¡Fase ${f} completada!${sig ? ' Ya puedes seguir con la fase ' + sig + '.' : ''}` : `${r.correctas} de ${r.total} correctas. Revisa las marcadas y vuelve a intentar.`;
    for (const d of r.detalle) { const s2 = form.querySelector(`[data-res="${d.id}"]`); if (s2 && !d.correcta && d.error_rel !== null) s2.textContent += ` (te alejaste ${Math.abs(d.error_rel * 100).toFixed(0)} %)`; }
    form.appendChild(m); if (res.completada) setTimeout(() => { this.sel = this.fases.faseActual() || this.fases.orden[this.fases.orden.length - 1]; this.aviso = ''; this._pintar(); }, 1400);
  }
  _entrega() {
    const id = this._id(), a = this.alumno(), partidas = leer(this.base, K_PARTIDAS, []).filter((p) => (p.usuario || 'invitado') === a), version = (this.A.appVersion && this.A.appVersion.version) || '';
    const objetivos = OBJETIVOS.map((o) => ({ id: o.id, dimension: o.dimension, fase_terminada: !!(this.fases.s.fases[o.dimension] && this.fases.s.fases[o.dimension].completada), habilidad_demostrada: !!(this.fases.s.fases[o.dimension] && this.fases.s.fases[o.dimension].demostrada) }));
    return { tipo: 'entrega_carro_desde_cero', proyecto_id: PROYECTO_ID, alumno: a, intento: id.intento, origen_identidad: id.origen, fecha: new Date().toISOString(), version, color: this.color || this.A.currentColor || null,
      avance_rutas: this.fases.s, objetivos, partidas, fps: leer(this.base, K_FPS, []),
      // v7.8.2: antes eran los últimos 500 eventos de una bandeja COMPARTIDA (podían ser de otra cuenta)
      telemetria: this.tel.delAlumno(a).slice(-500),
      estado_carro: capturarEstado(this.base, { id: { ...id, alumno: a }, appVersion: version }),
      cuaderno: this.cuaderno.entradas };
  }
  /** v7.8.2: entrega al SERVIDOR con versión, fecha y acuse de recepción. Descargar un JSON por sí solo NO confirma una entrega. */
  async entregarServidor() {
    const obj = this._entrega(), g = globalThis, fn = (g.STEAM && typeof g.STEAM.entregar === 'function' && g.STEAM.entregar.bind(g.STEAM)) || (this.core && typeof this.core.entregar === 'function' && this.core.entregar.bind(this.core));
    const reg = { fecha: obj.fecha, version: obj.version, alumno: obj.alumno, intento: obj.intento, acuse: null, estado: 'sin-servidor', error: null };
    if (!fn) { reg.error = 'Este simulador está abierto fuera de la plataforma: no hay servidor que confirme la entrega. Descarga una copia y súbela a la plataforma.'; }
    else {
      try { const r = await fn(obj); const ac = r && (r.acuse || r.id || r.recibo); if (!ac) throw new Error('el servidor no devolvió acuse de recepción'); reg.acuse = String(ac); reg.estado = 'recibida'; reg.recibida = r.recibida || r.fecha || new Date().toISOString(); }
      catch (e) { reg.estado = 'error'; reg.error = String((e && e.message) || e); }
    }
    if (!this.profesor) { try { const k = claveAlumno(K_ENTREGAS, this._id()), l = leer(this.base, k, []); l.push(reg); while (l.length > 20) l.shift(); this.base.setItem(k, JSON.stringify(l)); } catch (e) { /* */ } }
    this.ultimaEntrega = reg; return reg;
  }
  _textoEntrega() {
    const l = leer(this.base, claveAlumno(K_ENTREGAS, this._id()), []), u = this.ultimaEntrega || l[l.length - 1];
    if (!u) return 'Aún no entregas. «Entregar a la plataforma» envía todo tu trabajo y guarda el acuse de recibo.';
    if (u.estado === 'recibida') return `✅ Entrega recibida por la plataforma · acuse <b>${html(u.acuse)}</b> · ${html(new Date(u.fecha).toLocaleString('es-MX'))} · versión ${html(u.version)}`;
    return `⚠️ Entrega NO confirmada (${html(u.error || u.estado)})`;
  }
  _origenTexto() { const o = this._id().origen; return o === 'plataforma' ? 'sesión de la plataforma STEAM' : o === 'cuenta-local' ? 'cuenta de este equipo' : 'sin iniciar sesión'; }
  _textoSync() {
    const s = this.sync || {}, p = this.pendientes();
    if (s.modo !== 'core') return `💾 <b>Guardado solo en este equipo.</b> Para continuar en otra computadora, abre el simulador desde la plataforma o descarga una copia.${p ? ` (${p} registro(s) esperando a la base local)` : ''}`;
    if (s.ultimo === 'sincronizado') return `☁️ <b>Sincronizado</b> con la plataforma${s.t ? ' · ' + new Date(s.t).toLocaleTimeString('es-MX') : ''}. Puedes continuar en otro equipo.`;
    if (s.ultimo === 'error') return `⚠️ <b>No se pudo sincronizar</b>: tu trabajo está guardado SOLO en este equipo. (${html(s.error || '')})`;
    return '⏳ Sincronizando con la plataforma… (mientras tanto está guardado en este equipo)';
  }
  _pintarSync() { const c = this.panel && this.panel.querySelector('#ps-sync'); if (c) c.innerHTML = this._textoSync(); }
  _descargar(obj, nombre = null) {
    try { const u = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' })), l = document.createElement('a'); l.href = u; l.download = nombre || `entrega_${obj.alumno}_${PROYECTO_ID}.json`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); } catch (e) { console.warn('[plataforma] no se pudo descargar', e); }
  }
  _entregar() {
    const color = this.color || this.A.currentColor, ta = this.panel && this.panel.querySelector('#ps-just'), justificacion = ta ? ta.value : ''; this._just = justificacion;
    const r = this.fases.registrar('A', { color, entregado: true, justificacion }); this._persistir('A');
    if (r.completada) { try { this.tel.emitir('programa_ejecutado', { programa: 'entrega_final', pasos_completados: 5, puntaje: Math.round(this.fases.progreso() * 100) }); } catch (e) { /* */ } }
    this.aviso = r.completada ? '' : (r.motivo || ''); this._pintar();
  }

  // ------------------------------------------------------------------ modo profesor (solo lectura)
  /** v7.8.2: en modo integrado la consulta docente la AUTORIZA el servidor (STEAM.consultarAlumno con la sesión del docente);
   *  ?alumno=ID ya no basta. Fuera de la plataforma se ve solo lo guardado en este equipo (límite declarado). */
  async consultarServidor() {
    const g = globalThis, s = sesionPlataforma();
    if (!s) return null;
    if (!puedeRevisar(identidad())) { this.errorConsulta = 'Tu sesión no tiene rol de docente: el servidor no autoriza esta consulta.'; return null; }
    const fn = g.STEAM && typeof g.STEAM.consultarAlumno === 'function' ? g.STEAM.consultarAlumno.bind(g.STEAM) : null;
    if (!fn) { this.errorConsulta = 'La plataforma no ofrece STEAM.consultarAlumno().'; return null; }
    try { const r = await fn(this.alumnoProfesor, PROYECTO_ID); if (r && r.tipo === 'entrega_carro_desde_cero') { this.entregaCargada = r; this.errorConsulta = null; this._pintar(); return r; } throw new Error('respuesta sin entrega'); }
    catch (e) { this.errorConsulta = String((e && e.message) || e); this._pintar(); return null; }
  }
  /** Abre en el simulador la configuración entregada (color y estado del vehículo) SIN guardar nada (solo lectura). */
  _abrirConfiguracion() {
    const ent = this.entregaCargada, est = ent && ent.estado_carro; if (!est || validarEstado(est).length) { this.aviso = 'La entrega no trae una configuración del carro válida.'; return this._pintar(); }
    const v = est.vehiculo || {}; const P = this.A.persist;
    try { if (P && P.hooks && v.color && P.hooks.setCarColor) P.hooks.setCarColor(v.color); } catch (e) { /* */ }
    try { if (this.A.vehicle) { if (Number.isFinite(v.fuel_L)) this.A.vehicle.fuel_L = v.fuel_L; if (Number.isFinite(v.odo_m)) this.A.vehicle.odometer_m = v.odo_m; } } catch (e) { /* */ }
    this.configAbierta = restaurarEstado(this.base, est, { soloLectura: true }).partes; this._pintar();
  }
  _vistaProfesor() {
    if (modoIntegrado() && !this.entregaCargada && !this._consultando) { this._consultando = true; this.consultarServidor().finally(() => { this._consultando = false; }); }
    const a = this.alumnoProfesor, ent = this.entregaCargada;
    const avance = ent ? ent.avance_rutas : leer(this.base, CLAVE + ':' + a, null);
    const r = ent ? { encontrado: true, alumno: ent.alumno, partidas: (ent.partidas || []).length, mejorPuntaje: (ent.partidas || []).reduce((m, p) => Math.max(m, +p.puntaje || 0), 0), ultimoPuntaje: (ent.partidas || []).length ? +ent.partidas[ent.partidas.length - 1].puntaje || 0 : 0, fases: avance && avance.fases }
      : resumenAlumno({ usuarios: leer(this.base, K_USUARIOS, []), partidas: leer(this.base, K_PARTIDAS, []), avance, alumno: a });
    const fases = (avance && avance.fases) || null;
    const filas = fases ? ORDEN.map((f) => `<tr><td>${f} · ${html(NOMBRES[f])}</td><td class="${fases[f] && fases[f].completada ? 'ps-bien' : ''}">${fases[f] && fases[f].completada ? 'completada' : 'pendiente'}</td><td>${fases[f] ? fases[f].intentos | 0 : 0}</td></tr>`).join('') : '';
    const fps = ent && ent.fps && ent.fps.length ? ent.fps[ent.fps.length - 1] : null;
    return `<button class="ps-x" data-ps="cerrar" aria-label="Cerrar">×</button><h3>👩‍🏫 Modo profesor · solo lectura</h3>
      <div class="ps-nota">Alumno consultado: <b>${html(ent ? ent.alumno : a)}</b>${ent ? ' (archivo de entrega)' : ''}. Nada de lo que se vea aquí se puede modificar.</div>
      ${r.encontrado || fases ? `<table><tr><th>Partidas</th><td>${r.partidas | 0}</td></tr><tr><th>Mejor puntaje</th><td>${r.mejorPuntaje | 0} de 6300</td></tr><tr><th>Último puntaje</th><td>${r.ultimoPuntaje | 0}</td></tr>${ent ? `<tr><th>Color entregado</th><td>${html(ent.color || '—')}</td></tr><tr><th>Eventos de telemetría</th><td>${(ent.telemetria || []).length}</td></tr>${fps ? `<tr><th>FPS medidos</th><td>${fps.promedio} (${html(fps.gpu)})</td></tr>` : ''}` : ''}</table>
      <h4>Ruta STEAM</h4>${fases ? `<table><tr><th>Fase</th><th>Estado</th><th>Intentos</th></tr>${filas}</table>` : '<div class="ps-msg">Sin avance registrado en la ruta.</div>'}`
        : `<div class="ps-msg aviso">El alumno «${html(a)}» no tiene datos en este navegador. Las cuentas viven en el navegador de cada equipo: pídele su archivo de entrega (botón «Descargar mi entrega») y cárgalo aquí.</div>`}
      ${this.errorConsulta ? `<div class="ps-msg aviso">Servidor: ${html(this.errorConsulta)}</div>` : ''}
      ${ent && ent.estado_carro ? `<button class="ps-b prim" data-ps="abrir-config">🚗 Abrir la configuración entregada</button>${this.configAbierta ? `<div class="ps-nota">Se aplicó el color y el estado del vehículo (solo lectura; no se guarda). Partes en la entrega: ${html(this.configAbierta.join(', '))}.</div>` : ''}` : ''}
      ${ent && Array.isArray(ent.cuaderno) && ent.cuaderno.length ? `<h4>Cuaderno de ingeniería (${ent.cuaderno.length})</h4>${ent.cuaderno.slice(-10).map((x) => `<div class="ps-msg"><b>${html(TIPOS[x.tipo] || x.tipo)}:</b> ${html(x.titulo)}<br>${html(x.texto)}${x.leccion ? `<br><i>Lección: ${html(x.leccion.texto)}</i>` : ''}</div>`).join('')}` : ''}
      <h4>Cargar archivo de entrega</h4><input type="file" name="archivo" accept="application/json,.json"><div class="ps-nota">${modoIntegrado() ? 'En la plataforma la entrega se consulta en el servidor; el archivo es solo un respaldo.' : 'Fuera de la plataforma: el archivo lo genera el alumno y se lee en este equipo; no se envía a ningún servidor.'}</div>`;
  }
  async _cargarEntrega(arch) {
    if (!arch) return;
    try { const o = JSON.parse(await arch.text()); if (o.proyecto_id !== PROYECTO_ID || o.tipo !== 'entrega_carro_desde_cero') throw new Error('no es una entrega de este proyecto'); this.entregaCargada = o; this._pintar(); }
    catch (e) { this.entregaCargada = null; this._pintar(); const m = document.createElement('div'); m.className = 'ps-msg aviso'; m.textContent = 'No se pudo leer el archivo: ' + (e.message || e); this.panel.appendChild(m); }
  }

  // ------------------------------------------------------------------ cuaderno de ingeniería (v7.8.2)
  _vistaCuaderno() {
    const C = this.cuaderno, rev = puedeRevisar(this._id()), q = this._busca || '';
    const lista = C.buscar(q).slice().reverse().slice(0, 30);
    const retos = RETOS.map((r) => `<option value="${r.id}">${html(r.pregunta)}</option>`).join('');
    const tarjeta = (x) => `<div class="ps-msg"><b>${html(TIPOS[x.tipo])}</b> · ${html(x.titulo)} <span class="ps-nota">· ${html(x.autor)} · v${html(x.app_version)} · ${html(new Date(x.creado).toLocaleDateString('es-MX'))}${x.origen ? ' · reutilizada de ' + html(x.origen.autor) : ''}</span><br>${html(x.texto)}
      ${x.opcion !== null && x.reto ? `<br>Opción elegida: <b>${html((RETOS.find((r) => r.id === x.reto) || { opciones: [] }).opciones[x.opcion] || x.opcion)}</b>` : ''}
      ${x.prueba ? `<br>Prueba: ${html(x.prueba.nombre)} = <b>${html(x.prueba.resultado)}</b> ${html(x.prueba.unidad)}` : ''}${x.configuracion && x.configuracion.color ? ` · color ${html(x.configuracion.color)}` : ''}
      ${x.revision ? `<br>👩‍🏫 <i>${html(x.revision.docente)}: ${html(x.revision.comentario)}</i>` : ''}${x.leccion ? `<br>💡 <b>Lección:</b> ${html(x.leccion.texto)}` : ''}
      ${rev && !x.revision ? `<form data-ps="cuaderno-revisar" data-id="${x.id}"><input type="text" name="comentario" placeholder="Comentario del docente" style="width:70%"> <button class="ps-b" type="submit">Revisar</button></form>` : ''}
      ${!x.leccion ? `<form data-ps="cuaderno-concluir" data-id="${x.id}"><input type="text" name="leccion" placeholder="¿Qué aprendiste? (lección)" style="width:70%"> <button class="ps-b" type="submit">Concluir</button></form>` : ''}</div>`;
    return `<button class="ps-x" data-ps="cerrar" aria-label="Cerrar">×</button><h3>📓 Cuaderno de ingeniería</h3>
      <div class="ps-nota">Escribe lo que piensas ANTES de probar (hipótesis), lo que decides y por qué, y lo que aprendiste. Cada entrada guarda la configuración actual del carro.</div>
      <button class="ps-b" data-ps="ruta">← Volver a la Ruta</button><button class="ps-b" data-ps="cuaderno-exportar">Exportar para reutilizar</button>
      <form data-ps="cuaderno-agregar">
        <label>Tipo <select name="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>Reto (para «Decisión») <select name="reto"><option value="">—</option>${retos}</select></label>
        <label>Opción elegida (1, 2 o 3) <input type="number" name="opcion" min="1" max="3"></label>
        <label>Título <input type="text" name="titulo" style="width:100%"></label>
        <label>Tu idea, decisión o explicación (con argumentos)</label><textarea name="texto" rows="3" style="width:100%;background:#0e141d;color:#e8edf4;border:1px solid #33455f;border-radius:6px;font:inherit"></textarea>
        <label>Prueba que lo respalda (opcional): <input type="text" name="prueba" placeholder="frenado a 100 km/h"> = <input type="number" step="any" name="resultado"> <input type="text" name="unidad" placeholder="m" style="width:50px"></label>
        <button class="ps-b prim" type="submit">Guardar en el cuaderno</button></form>
      <div class="ps-nota">Retos: ${RETOS.map((r) => `<b>${html(r.pregunta)}</b> (${r.opciones.map((o, i) => `${i + 1}. ${html(o)}`).join(' · ')}) — ${html(r.pista)}`).join('<br>')}</div>
      <h4>Entradas (${C.entradas.length})</h4>${lista.map(tarjeta).join('') || '<div class="ps-nota">Todavía no hay entradas.</div>'}`;
  }
  _cuadernoAgregar(f) {
    const v = (n) => (f.querySelector(`[name="${n}"]`) || {}).value || '', reto = v('reto') || null, op = v('opcion') ? (+v('opcion') - 1) : null;
    const tipo = v('tipo'), conf = (() => { try { return capturarEstado(this.base, { id: this._id() }).vehiculo; } catch (e) { return null; } })();
    const r = this.cuaderno.agregar({ tipo, titulo: v('titulo'), texto: v('texto'), reto, opcion: tipo === 'decision' ? op : null, configuracion: conf, prueba: v('prueba') ? { nombre: v('prueba'), resultado: v('resultado') === '' ? null : +v('resultado'), unidad: v('unidad') } : null });
    if (!r.ok) { this.aviso = r.error; const m = document.createElement('div'); m.className = 'ps-msg aviso'; m.textContent = r.error; f.appendChild(m); return; }
    try { this.tel.emitir('programa_ejecutado', { programa: 'cuaderno_' + tipo, pasos_completados: this.cuaderno.entradas.length, objetivo: reto ? 'OBJ-A2' : undefined }); } catch (e) { /* */ }
    if (tipo === 'decision' && reto) { try { const fa = this.fases.s.fases.A; fa.decisiones = (fa.decisiones | 0) + 1; this.fases._guardar(); } catch (e) { /* */ } }
    this._pintar();
  }
  _cuadernoRevisar(f) { if (!puedeRevisar(this._id())) return; const c = f.querySelector('[name="comentario"]').value; this.cuaderno.revisar(f.dataset.id, { docente: this.alumno(), comentario: c }); this._pintar(); }
  _cuadernoConcluir(f) { const r = this.cuaderno.concluir(f.dataset.id, f.querySelector('[name="leccion"]').value); if (!r.ok) { const m = document.createElement('div'); m.className = 'ps-msg aviso'; m.textContent = r.error; f.appendChild(m); return; } this._pintar(); }

  // ------------------------------------------------------------------ medidor de FPS
  _gpu() { try { const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl'); const x = gl && gl.getExtension('WEBGL_debug_renderer_info'); return (x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || (gl && gl.getParameter(gl.RENDERER)) || 'desconocida'; } catch (e) { return 'desconocida'; } }
  _textoFps() { const l = leer(this.base, K_FPS, []); if (!l.length) return 'Aún no hay mediciones en este equipo.'; const u = l[l.length - 1]; return `Última medición: <b>${u.promedio} FPS</b> en promedio, 1 % más lento ${u.bajo1} FPS · ${html(u.gpu)} · ${html(u.modo)} · ${l.length} medición(es) guardada(s).`; }
  /** Mide durante `seg` segundos manteniendo el dibujo activo. Devuelve una promesa con el resultado. */
  medirFps(seg = 10) {
    if (this._midiendo || typeof requestAnimationFrame === 'undefined') return this._midiendo; const caja = this.panel && this.panel.querySelector('#ps-fps'); if (caja) caja.textContent = `Midiendo durante ${seg} s… mueve la cámara o conduce para medir con carga real.`;
    this._midiendo = new Promise((res) => {
      const dts = []; let ult = performance.now(); const fin = ult + seg * 1000;
      const paso = (t) => {
        dts.push(t - ult); ult = t; try { if (this.A.renderer && this.A.renderer.poke) this.A.renderer.poke(500); } catch (e) { /* */ }
        if (t < fin) return requestAnimationFrame(paso);
        const d = dts.slice(1).filter((x) => x > 0).sort((a, b) => a - b), prom = d.reduce((s, x) => s + x, 0) / Math.max(1, d.length), p99 = d[Math.min(d.length - 1, Math.floor(d.length * 0.99))] || prom;
        const r = { fecha: new Date().toISOString(), promedio: +(1000 / prom).toFixed(1), bajo1: +(1000 / p99).toFixed(1), cuadros: d.length, segundos: seg, gpu: this._gpu(), modo: this.A.drive && this.A.drive.active ? 'conducción' : 'taller', pantalla: `${innerWidth}x${innerHeight}@${devicePixelRatio || 1}`, version: (this.A.appVersion && this.A.appVersion.version) || '' };
        try { const l = leer(this.base, K_FPS, []); l.push(r); while (l.length > 30) l.shift(); if (!this.profesor) this.base.setItem(K_FPS, JSON.stringify(l)); } catch (e) { /* */ }
        this._midiendo = null; const c = this.panel && this.panel.querySelector('#ps-fps'); if (c) c.innerHTML = this._textoFps(); res(r);
      };
      requestAnimationFrame(paso);
    });
    return this._midiendo;
  }

  _pintarFisica() {
    const c = this.panel && this.panel.querySelector('#ps-fis'), u = this.ext.ult; if (!c || !u) return; const n = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—');
    c.innerHTML = `<table><tr><th>Refrigerante / aceite</th><td>${n(u.mot.refrigerante_C)} °C / ${n(u.mot.aceite_C)} °C (termostato ${n(u.mot.termostato_abierto * 100, 0)} %)</td></tr>
      <tr><th>Discos (del. / tras.)</th><td>${n(u.fr[0].temperatura_C, 0)} °C / ${n(u.fr[2].temperatura_C, 0)} °C · fricción ${n(u.fr[0].factorMu * 100, 0)} %</td></tr>
      <tr><th>Llantas</th><td>${n(u.ll[0].temperatura_C, 0)} °C · ${n(u.ll[0].presion_kPa, 0)} kPa · agarre ${n(u.ll[0].factorGrip * 100, 0)} %</td></tr>
      <tr><th>Carrocería</th><td>balanceo ${n(u.sus.balanceo_deg, 2)}° · cabeceo ${n(u.sus.cabeceo_deg, 2)}° · CG ${n(u.sus.hCG_m * 100, 1)} cm</td></tr>
      <tr><th>Camber del. izq. / der.</th><td>${n(u.sus.camber_deg[0], 2)}° / ${n(u.sus.camber_deg[1], 2)}°</td></tr>
      <tr><th>Aerodinámica</th><td>resistencia ${n(u.aero.arrastre_N, 0)} N · carga ${n(u.aero.cargaDelantera_N + u.aero.cargaTrasera_N, 0)} N</td></tr>
      <tr><th>Aquaplaning</th><td>agarre ${n(u.aqua * 100, 0)} % (lámina de agua ${n(this.aguaMm || 0, 1)} mm)</td></tr></table><div class="ps-nota">Modelo extendido calculado en paralelo; todavía no modifica el manejo.</div>`;
  }
}
