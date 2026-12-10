// =====================================================================================
// camaro_drive.mjs - Modo conduccion (v7.7: solo carretera recta, sin trafico ni carreras), camaras/POV con zoom,
//                    llave y arranque, gasolina/octanaje, ponchaduras, sonido, radio de Victoria, humo y huellas, HUD.
//
//  Integracion (viewer.js):   AppState.drive = new DriveController(AppState); drive.install();
//     por cuadro:  drive.preStep(dt)          <- antes de vehicle.step (teclado/gamepad -> AppState.inputs, combustible, llave)
//                  drive.postStep(dt)         <- despues (mundo, humo, choques, HUD, audio)
//                  drive.applyCamera(dt)      <- despues de controls.update()
//     al recrear el vehiculo (initPhysicsAndSubsystems):  drive.rebind()
//  Convencion: ejes del vehiculo X adelante, Y izquierda; escena: x = Y, z = X (ver camaro_world.mjs).
// =====================================================================================
import { DriveWorld } from './camaro_world.mjs';
import { FuelSystem, TireHazards, Ignition, FUELS, TANK_L, TIRE_RISK } from './camaro_fuel.mjs';
import { EngineAudio } from './camaro_engine_sound.mjs';
import { notify } from './camaro_parts_common.mjs';

const B3 = window.B3;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const KMH = 3.6;

export const CAMERAS = [
  { id: 'orbit', name: 'Libre (orbital)', key: '1' },
  { id: 'chase', name: 'Persecución', key: '2', d: 7.4, h: 2.5, look: [0, 0.9, 2.5], fov: 52 },
  { id: 'chase_low', name: 'Persecución baja', key: '3', d: 5.0, h: 1.0, look: [0, 0.7, 3.0], fov: 58 },
  { id: 'hood', name: 'Capó', key: '4', pos: [0, 1.20, 0.55], look: [0, 1.05, 12], fov: 66 },
  { id: 'cockpit', name: 'Primera persona (conductor)', key: '5', pos: [0.37, 1.13, 0.03], look: [0.37, 1.05, 12], fov: 70, interior: true },
  { id: 'bumper', name: 'Defensa', key: '6', pos: [0, 0.44, 2.38], look: [0, 0.4, 14], fov: 78 },
  { id: 'wheel', name: 'Rueda delantera', key: '7', pos: [1.55, 0.32, 3.1], look: [0.9, 0.34, 1.35], fov: 62 },
  { id: 'tv', name: 'TV lateral', key: '8', side: true, fov: 38 },
  { id: 'top', name: 'Cenital (dron)', key: '9', top: true, fov: 50 },
  { id: 'rear', name: 'Trasera', key: '0', pos: [0, 1.15, -2.45], look: [0, 1.0, -14], fov: 66 },
];
// v7.7: un solo modo de manejo (carretera recta, sin trafico ni rivales) para sostener 60 FPS en equipos modestos
const MODES = [
  { id: 'studio', name: 'Volver al taller', icon: '🅿️' }, { id: 'highway', name: 'Carretera', icon: '≋' },
];
const TOD = {
  day: { sky: [0x4b86d6, 0xbcd9f5, 0xe8f1fa], fog: 0xbcd6ee, k: 1, exp: 1.0, lux: 20000, sun: 0xffffff, stars: 0 },
  dusk: { sky: [0x27304f, 0xc9784f, 0xffb070], fog: 0xb8794f, k: 0.5, exp: 0.95, lux: 600, sun: 0xffa56a, stars: 0.25 },
  night: { sky: [0x02040a, 0x070c18, 0x101828], fog: 0x070b14, k: 0.07, exp: 1.25, lux: 40, sun: 0x8aa0d0, stars: 1 },
};

// <div> no se usa: cada clase se traduce a la etiqueta semántica que le corresponde (el CSS va por clases, no por etiqueta)
const SEMANTICA = { 'drv-hud': 'section', 'drv-dash': 'section', 'drv-gear': 'p', 'drv-spd': 'p', 'drv-bar': 'span', 'drv-col': 'section', 'drv-row': 'p', 'drv-top': 'section', 'drv-msg': 'p', 'drv-tm': 'p', 'drv-panel': 'aside', 'drv-sec': 'section', 'drv-hint': 'p', 'drv-kv': 'p', 'drv-tire': 'span' };
const etiqueta = (tag, attrs) => (tag !== 'div' ? tag : SEMANTICA[String(attrs && attrs.class || '').split(' ')[0]] || 'section');
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(etiqueta(tag, attrs)); for (const k in attrs) { if (k === 'style') e.style.cssText = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); } kids.flat().forEach((c) => c != null && e.append(c.nodeType ? c : document.createTextNode(c))); return e; };

export class DriveController {
  constructor(A) {
    this.A = A; this.active = false; this.mode = 'studio'; this.cam = 'orbit'; this.tod = 'day'; this.camState = { yaw: 0, pitch: 0, zoom: 1, lagYaw: 0, shake: 0 };
    this.keys = {}; this.pad = null; this.thr = 0; this.brk = 0; this.str = 0; this.sport = false; this.test = null; this.hudT = 0; this.msg = { t: 0, s: '' }; this.v = null;
    this.audio = new EngineAudio(A); A.engineAudio = this.audio; this.fuel = null; this.haz = null; this.ign = null; this.log = [];
    this._smokeAcc = 0; this._noise = 0; this.fovBase = 40; this._savedCam = null; this.cinematic = false;
  }
  // ---------------------------------------------------------------- instalacion
  install() {
    const A = this.A; this.container = A.renderer.domElement.parentElement; if (getComputedStyle(this.container).position === 'static') this.container.style.position = 'relative';
    this.world = new DriveWorld(A.scene); A.driveWorld = this.world;
    this.sky = this._makeSky(); A.scene.add(this.sky.group);
    this._baseLights = []; A.scene.traverse((o) => { if (o.isLight && (o.isDirectionalLight || o.isHemisphereLight || o.isAmbientLight)) this._baseLights.push([o, o.intensity]); });
    this._saved = { fog: A.scene.fog, bg: A.scene.background, exp: A.renderer.toneMappingExposure, near: A.camera.near, far: A.camera.far };
    this.rebind(); this._buildUI(); this._bindInput();
    this.setTod('day', true); A.camera.near = 0.1; A.camera.far = 1500; A.camera.updateProjectionMatrix();
    A.controls.minDistance = 0.35; A.controls.maxDistance = 90;
    return this;
  }
  rebind() {
    const A = this.A; this.v = A.vehicle; const old = this.fuel;
    this.fuel = new FuelSystem(A); this.haz = new TireHazards(A, { risk: (old && this.haz && this.haz.risk) || 'low' }); this.ign = new Ignition(A);
    if (A.vehicle) this.ign.state = A.vehicle.engine.running ? 'ON' : 'OFF';
    this.fuel.onKnock = () => this.audio.knock(); this.haz.onEvent = (ev) => { this.say(`💥 Llanta ${ev.code}: ${ev.name}`, 4); this.audio._burst && this.audio.ready && (ev.kind === 'blowout' ? (this.audio._burst(0.5, 'lowpass', 600, 0.7, 1.0, 0.002), this.audio._tone(140, 50, 0.4, 0.8)) : this.audio._burst(0.18, 'highpass', 4000, 0.8, 0.35)); };
    this.ign.onCrank = (info) => { this.audio.keyTurn(); this.audio.crankStart(info); if (info.weak) setTimeout(() => this.audio.stopCrank(), 700); if (info.noFuel) setTimeout(() => this.audio.stopCrank(), 1600); };
    this.ign.onStart = () => { this.audio.stopCrank(); this.say('Motor en marcha', 1.5); };
    this.ign.onStop = () => { this.audio.stopCrank(); if (this.world && this.world.smoke && this.world.smoke.clear) this.world.smoke.clear(); };
    if (this.fuel && old) this.fuel.octane = old.octane;
    this.world && this.world.resetTraffic(A.vehicle ? A.vehicle.s.X : 0);
    this._refreshUI && this._refreshUI(true);
  }
  say(s, t = 2.5) { this.msg = { s, t }; }
  // ---------------------------------------------------------------- cielo
  _makeSky() {
    const g = new B3.Group(); g.visible = false;
    const mat = new B3.ShaderMaterial({ side: B3.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new B3.Color() }, mid: { value: new B3.Color() }, hor: { value: new B3.Color() }, sunDir: { value: new B3.Vector3(0.4, 0.5, 0.8).normalize() }, sunCol: { value: new B3.Color(1, 1, 1) }, sunI: { value: 1 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunI; varying vec3 vP; void main(){ float t = clamp(vP.y,0.0,1.0); vec3 c = mix(hor, mid, smoothstep(0.0,0.18,t)); c = mix(c, top, smoothstep(0.12,0.75,t)); if (vP.y<0.0) c = hor*0.9; float s = max(dot(normalize(vP), normalize(sunDir)),0.0); c += sunCol*(pow(s,600.0)*3.0 + pow(s,12.0)*0.18)*sunI; gl_FragColor = vec4(c,1.0);}' });
    const sph = new B3.Mesh(new B3.SphereGeometry(800, 32, 16), mat); sph.renderOrder = -20; sph.frustumCulled = false; g.add(sph);
    const sp = new Float32Array(900 * 3); for (let i = 0; i < 900; i++) { const a = Math.random() * 6.283, e = Math.random() * 1.4 + 0.05, r = 780; sp[i * 3] = Math.cos(a) * Math.cos(e) * r; sp[i * 3 + 1] = Math.sin(e) * r; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
    const sgeo = new B3.BufferGeometry(); sgeo.setAttribute('position', new B3.BufferAttribute(sp, 3)); const stars = new B3.Points(sgeo, new B3.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })); stars.renderOrder = -19; stars.frustumCulled = false; g.add(stars);
    return { group: g, mat, stars };
  }
  setTod(k, silent) {
    const T = TOD[k]; if (!T) return; this.tod = k; const A = this.A, u = this.sky.mat.uniforms;
    u.top.value.setHex(T.sky[0]); u.mid.value.setHex(T.sky[1]); u.hor.value.setHex(T.sky[2]); u.sunCol.value.setHex(T.sun); u.sunI.value = k === 'night' ? 0.3 : 1; u.sunDir.value.set(k === 'dusk' ? 0.6 : 0.35, k === 'dusk' ? 0.06 : 0.55, 0.75).normalize();
    this.sky.stars.material.opacity = T.stars;
    if (this.active) { A.scene.fog = new B3.Fog(T.fog, 60, k === 'night' ? 260 : 620); A.renderer.toneMappingExposure = T.exp; }
    this._baseLights.forEach(([l, i0]) => { l.intensity = i0 * T.k; }); if (this._baseLights.length) { const d = this._baseLights.find(([l]) => l.isDirectionalLight && l.castShadow); if (d) d[0].color.setHex(T.sun); }
    if (A.body) A.body.ambientLux = this.active ? T.lux : 20000;
    this.world && this.world.smoke.setDay(k === 'night' ? 0.35 : 1);
    this._refreshUI && this._refreshUI(true); if (!silent) this.say(({ day: 'Día', dusk: 'Atardecer', night: 'Noche' })[k], 1.5);
  }
  // ---------------------------------------------------------------- modos
  setMode(id) {
    if (id !== 'studio') id = 'highway';
    const A = this.A, v = this.v; this.mode = id; const on = id !== 'studio'; const was = this.active; this.active = on;
    if (on) {
      const sl = document.getElementById('master-slider'); if (sl && +sl.value > 0) { sl.value = 0; sl.dispatchEvent(new Event('input', { bubbles: true })); }
      if (typeof window.setRenderMode === 'function') window.setRenderMode('pbr');
      if (A.parts3d) { A.parts3d.setBodyVisible && A.parts3d.setBodyVisible(true); A.parts3d._cull && A.parts3d._cull(1); }
      if (A.body) {
        if (A.body.doors) { A.body.doors.L.target = 0; A.body.doors.L.angle = 0; A.body.doors.R.target = 0; A.body.doors.R.angle = 0; }
        if (A.body.hood) { A.body.hood.target = 0; A.body.hood.angle = 0; }
        if (A.body.trunk) { A.body.trunk.target = 0; A.body.trunk.angle = 0; }
      }
    }
    this.world.root.visible = on; this.sky.group.visible = on; this.audio.setCarrera(on);   // sin ruido de motor en el estudio/taller
    // el estudio y el taller mecanico se ocultan al conducir
    if (A.tallerEscena && A.tallerEscena.grupo) A.tallerEscena.grupo.visible = !on;
    A.scene.children.forEach((o) => { if (o.isGridHelper) o.visible = !on; if (o.isMesh && o.material && o.material.isShadowMaterial) o.visible = !on; });
    if (on) { A.scene.background = null; if (!was) { /* camara previa */ } this.setTod(this.tod, true); if (A.body) A.body.ambientLux = TOD[this.tod].lux; this.world.setMode(id); }
    else {
      A.scene.fog = this._saved.fog; A.scene.background = this._saved.bg; A.renderer.toneMappingExposure = this._saved.exp; if (A.body) A.body.ambientLux = 20000; this.setCamera('orbit'); this._resetCar();
      if (A.parts3d && A.parts3d._cull) A.parts3d._cull(1);
    }
    this._baseLights.forEach(([l, i0]) => { l.intensity = i0 * (on ? TOD[this.tod].k : 1); });
    if (on) { this.world.skids.clear(); this._resetCar(); this._startTest(id); if (this.cam === 'orbit' && was === false) this.setCamera('chase'); }
    this._refreshUI(true);
  }
  _resetCar(toX = 0) {
    const v = this.v, s = v.s; s.X = toX; s.Y = 0; s.psi = 0; s.vx = s.vy = s.r = 0; s.delta = 0; s.axF = s.ayF = 0; s.w = [0, 0, 0, 0];
    this.A.inputs.throttle = this.A.inputs.brake = this.A.inputs.steer = 0; this.thr = this.brk = this.str = 0; v.odometer_m = v.odometer_m || 0;
    this.world.skids.clear(); this.world.resetTraffic(s.X);
    if (this.world && this.world.smoke && this.world.smoke.clear) this.world.smoke.clear();
  }
  _startTest(id) {
    // v7.7: solo carretera libre. Se registra distancia, velocidad maxima y 0-100 km/h (sin rivales ni cuenta regresiva)
    this.test = { id, state: 'run', t: 0, x0: 0, split: {}, vmax: 0, t100: null, t0: null, best: this.test ? this.test.best : null };
    this._resetCar(0);
    if (id === 'highway') this.say('Carretera libre: K arranca, W acelera, A/D giran. ¡Disfruta el paisaje!', 4);
  }
  // ---------------------------------------------------------------- camaras
  setCamera(id) {
    const A = this.A, c = CAMERAS.find((x) => x.id === id); if (!c) return; this.cam = id; const st = this.camState; st.yaw = st.pitch = 0; st.zoom = 1; st.lagYaw = 0;
    A.controls.enabled = id === 'orbit'; if (id === 'orbit') { A.controls.target.set(0, 0.7, 0); if (this.active) A.camera.position.set(4.6, 1.8, -5.2); A.camera.fov = 40; A.camera.updateProjectionMatrix(); }
    else { A.camera.fov = c.fov; A.camera.updateProjectionMatrix(); }
    this.audio.setInterior(!!c.interior || id === 'hood'); this._refreshUI && this._refreshUI(true); this.say('Cámara: ' + c.name, 1.2);
    // la carroceria siempre visible y culling adaptado al instante
    if (A.parts3d) { A.parts3d.setBodyVisible && A.parts3d.setBodyVisible(true); if (this.active && A.parts3d._cull) A.parts3d._cull(1); }
  }
  cycleCamera(d = 1) { const i = CAMERAS.findIndex((c) => c.id === this.cam); this.setCamera(CAMERAS[(i + d + CAMERAS.length) % CAMERAS.length].id); }
  applyCamera(dt) {
    const A = this.A, cam = A.camera, st = this.camState, v = this.v; if (!v) return;
    // fondo/cielo siguen a la camara
    if (this.active) { this.sky.group.position.copy(cam.position); }
    if (!this.active || this.cam === 'orbit') { if (this.active) { const k = clamp(Math.abs(v.s.vx) * KMH / 260, 0, 1); cam.fov += ((40 + 8 * k) - cam.fov) * 0.05; cam.updateProjectionMatrix(); } return; }
    const c = CAMERAS.find((x) => x.id === this.cam), spd = Math.abs(v.s.vx), kmh = spd * KMH;
    // el angulo de deriva mueve un poco la camara de persecucion (se ve el auto cruzado)
    const beta = Math.atan2(v.s.vy, Math.max(3, Math.abs(v.s.vx)));
    if (!isFinite(st.lagYaw)) st.lagYaw = 0;
    st.lagYaw += (clamp(-beta * 0.6, -0.5, 0.5) - st.lagYaw) * clamp(dt * 3, 0, 1);
    const sh = this._shakeAmp(spd), nz = (a) => (Math.random() - 0.5) * a;
    let px, py, pz, lx, ly, lz;
    const zm = isFinite(st.zoom) && st.zoom > 0 ? st.zoom : 1;
    const yaw = isFinite(st.yaw) ? st.yaw : 0, pit = isFinite(st.pitch) ? st.pitch : 0;
    if (c.d) {
      const d = c.d * zm, a = yaw + st.lagYaw, cp = Math.cos(pit);
      px = Math.sin(a) * d * cp; pz = -Math.cos(a) * d * cp; py = c.h * (0.4 + 0.6 * zm) + d * Math.sin(pit);
      lx = c.look[0]; ly = c.look[1]; lz = c.look[2];
    } else if (c.side) {
      const d = 8 * zm; px = d * Math.cos(yaw); pz = -d * Math.sin(yaw) + Math.sin(this.A.clockT * 0.4) * 1.2; py = 1.2 + pit * d; lx = 0; ly = 0.7; lz = 0.2;
    } else if (c.top) {
      const d = 22 * zm; px = Math.sin(yaw) * 2; py = d; pz = -4 + pit * 10 - Math.cos(yaw) * 0.01; lx = 0; ly = 0; lz = 1.5 + pit * 4;
    } else { [px, py, pz] = c.pos; [lx, ly, lz] = c.look; }
    if (!isFinite(px) || !isFinite(py) || !isFinite(pz)) { px = 0; py = 2.5; pz = -7.4; }
    if (!isFinite(lx) || !isFinite(ly) || !isFinite(lz)) { lx = 0; ly = 0.9; lz = 2.5; }
    cam.position.set(px + nz(sh), py + nz(sh * 0.7), pz + nz(sh));
    cam.up.set(0, 1, 0); cam.lookAt(lx, ly, lz);
    if (c.look && (st.yaw || st.pitch) && !c.d && !c.side && !c.top) { cam.rotateOnWorldAxis(new B3.Vector3(0, 1, 0), -st.yaw); cam.rotateX(-st.pitch); }
    if (c.interior) { const roll = clamp(v.s.ayF * 0.0025, -0.04, 0.04); cam.rotateZ(roll); }
    // FOV: base de la camara * zoom del usuario + apertura por velocidad (sensacion de rapidez)
    const boost = (c.id === 'tv' || c.id === 'top') ? 0 : clamp(kmh / 280, 0, 1) * 13;
    const target = clamp((c.fov + boost) * (c.d || c.side || c.top ? 1 : st.zoom), 14, 112); cam.fov += (target - cam.fov) * clamp(dt * 4, 0, 1); cam.updateProjectionMatrix();
    // volumen segun distancia a la camara
    const dist = cam.position.length(); this.audio.setDistK(clamp(1.5 / (1 + dist * 0.09), 0.3, 1));
  }
  _shakeAmp(spd) { const v = this.v, E = v.engine; const idle = E.running ? 0.0016 : 0; const road = Math.pow(spd / 70, 1.6) * 0.012; const rpm = E.running ? clamp(E.rpm() / 6500, 0, 1) * 0.0025 : 0; const rough = 0; const flat = this.haz ? this.haz.summary().reduce((a, x) => a + (x.flat ? 0.01 : 0), 0) * clamp(spd / 8, 0, 1) : 0; const interior = CAMERAS.find((c) => c.id === this.cam); return (idle + road + rpm + rough + flat) * (interior && interior.interior ? 1.4 : 1); }
  // ---------------------------------------------------------------- entrada
  _bindInput() {
    const A = this.A, el = A.renderer.domElement;
    const isDriveKey = (k) => ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'q', 'e', 'v', 'k', 'r', 'h', 'f', 'p', 'n', 'x', '+', '-', '=', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 't', 'g', 'c'].includes(k);
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (!this.active) { return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isDriveKey(k)) return;
      e.stopImmediatePropagation(); if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (e.repeat && !'wasd'.includes(k) && !k.startsWith('arrow')) return;
      this.keys[k] = true;
      if (k >= '0' && k <= '9') { const c = CAMERAS.find((x) => x.key === k); if (c) this.setCamera(c.id); }
      else if (k === 'v' || k === 'c') this.cycleCamera(e.shiftKey ? -1 : 1);
      else if (k === 'k') this.keyToggle();
      else if (k === 'r') this.resetTest();
      else if (k === 'h') this.horn(true);
      else if (k === 'f') this.fullscreen();
      else if (k === 'q') this._paddle(-1); else if (k === 'e') this._paddle(1);
      else if (k === 'p') this._gear('P'); else if (k === 'n') this._gear('N');
      else if (k === 'x') this.sport = !this.sport, this.say(this.sport ? 'Escape deportivo: petardeo ON' : 'Escape deportivo OFF', 1.5);
      else if (k === 't') this.setTod(this.tod === 'day' ? 'dusk' : this.tod === 'dusk' ? 'night' : 'day');
      else if (k === '+' || k === '=') this.zoom(0.88); else if (k === '-') this.zoom(1.14);
    }, true);
    window.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); this.keys[k] = false; if (k === 'h') this.horn(false); }, true);
    window.addEventListener('blur', () => { this.keys = {}; });
    // zoom con la rueda, arrastre = mirar alrededor (camaras no orbitales)
    el.addEventListener('wheel', (e) => { if (!this.active || this.cam === 'orbit') return; e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.09 : 0.92); }, { passive: false });
    let drag = null;
    el.addEventListener('pointerdown', (e) => { if (!this.active || this.cam === 'orbit') return; drag = { x: e.clientX, y: e.clientY, yaw: this.camState.yaw, pitch: this.camState.pitch }; el.setPointerCapture && el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (!drag) return; const st = this.camState; st.yaw = drag.yaw - (e.clientX - drag.x) * 0.006; st.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.004, -0.9, 0.9); });
    const end = () => { drag = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('dblclick', () => { if (this.active) { this.camState.yaw = this.camState.pitch = 0; this.camState.zoom = 1; } });
  }
  zoom(f) {
    const A = this.A, st = this.camState; if (this.cam === 'orbit') { const d = A.camera.position.distanceTo(A.controls.target), nd = clamp(d * f, 0.35, 90), dir = A.camera.position.clone().sub(A.controls.target).normalize(); A.camera.position.copy(A.controls.target).addScaledVector(dir, nd); return; }
    st.zoom = clamp(st.zoom * f, 0.25, 4);
  }
  fullscreen() { const el = this.container; if (!document.fullscreenElement) (el.requestFullscreen || el.webkitRequestFullscreen || (() => { })).call(el); else document.exitFullscreen && document.exitFullscreen(); }
  horn(on) { if (!this.audio.ready) return; if (on && !this._horn) { const c = this.audio.ctx, g = c.createGain(); g.gain.value = 0; g.connect(this.audio.sfx); const os = [415, 523].map((f) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; o.connect(lp); lp.connect(g); o.start(); return o; }); g.gain.setTargetAtTime(0.16, c.currentTime, 0.01); this._horn = { g, os }; } else if (!on && this._horn) { const { g, os } = this._horn; g.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.02); setTimeout(() => os.forEach((o) => o.stop()), 120); this._horn = null; } }
  _gear(g) { const A = this.A; if (g === 'P' && Math.abs(this.v.s.vx) > 0.5) { this.say('No puedes poner P en movimiento', 2); return; } A.inputs.gear = g; if (A.body) A.body.lever = g; this.say('Palanca: ' + g, 1); this._refreshUI(); }
  _paddle(dir) { const v = this.v, E = v.engine; if (v.trans.mode !== 'D') return; v.trans.paddle && v.trans.paddle(dir, E.rpm(), E.cfg.redlineRpm); }
  keyToggle() {
    const v = this.v, E = v.engine; this.audio.unlock();
    if (E.running) { this.ign.turn('OFF'); this._gear('P'); this.say('Motor apagado', 1.5); return; }
    if (this.ign.state === 'START') return;
    const ok = this.ign.start(); if (!ok) this.say(this.ign.msg, 4);
  }
  resetTest() { if (!this.active) return; this._startTest(this.mode); this.say('Reiniciado', 1); }
  // ---------------------------------------------------------------- por cuadro
  preStep(dt) {
    const A = this.A, v = this.v; if (A.vehicle !== v) this.rebind(); if (!this.v) return; const inp = A.inputs;
    this.ign.update(dt); this.fuel.update(dt); this.haz.update(dt);
    if (this.active && !A.activeTest) this._readKeys(dt);
    // la gasolina se acabo
    if (this.fuel.outOfFuel && !this._fuelWarned) { this._fuelWarned = true; this.say('⛽ Sin gasolina: el motor se apagó', 5); } if (!this.fuel.outOfFuel) this._fuelWarned = false;
    // Aquaplaning (opt-in: solo cuando env.wet === true y env.waterDepth_mm está definido)
    // Fórmula: si speed_kmh > sqrt(10.35 * presión_kPa) el grip comienza a caer
    // La caída es gradual: a 1.5× la velocidad crítica el grip cae al mínimo (0.08 = llanta flotando).
    if (v.env.wet) {
      const avgPressure_kPa = v.tires.reduce((s, t) => s + t.pressure, 0) / 4;
      const vCrit_kmh = Math.sqrt(10.35 * avgPressure_kPa);        // velocidad crítica de aquaplaning [km/h]
      const speedKmh = Math.abs(v.s.vx) * 3.6;
      const depth = v.env.waterDepth_mm ?? 2;
      // profundidad del agua amplifica la reducción (> 1 mm comienza a importar)
      const depthFactor = clamp(depth / 5, 0.2, 1.0);
      const aquaRatio = clamp((speedKmh - vCrit_kmh) / vCrit_kmh, 0, 1) * depthFactor;
      // surfaceMu base ajustada por lluvia (mojado ≈ 0.7 sin aquaplaning) × factor de aquaplaning
      const muWet = 0.7;
      const muAqua = clamp(muWet * (1 - 0.86 * aquaRatio), 0.08, 1.0);
      v.env.surfaceMu = Math.min(v.env.surfaceMu, muAqua);
    }
    // ABS/TCS no deben ocultar a las ponchaduras: el agarre ya lo reduce Tire.muFactor
    if (this.test) this.test.t += dt;
  }
  _readKeys(dt) {
    const A = this.A, k = this.keys, inp = A.inputs, v = this.v, spd = v.s.vx;
    this._pollPad();
    const up = k.w || k.arrowup || (this.pad && this.pad.thr > 0.05), dn = k.s || k.arrowdown || (this.pad && this.pad.brk > 0.05);
    const rawT = this.pad && this.pad.thr > 0.05 ? this.pad.thr : (up ? 1 : 0), rawB = this.pad && this.pad.brk > 0.05 ? this.pad.brk : (dn ? 1 : 0);
    let T = 0, B = 0; const gear = inp.gear;
    if (gear === 'R') { T = rawB; B = rawT; if (spd < -0.3 && rawT > 0.05) B = rawT; }          // en reversa: S acelera, W frena
    else { T = rawT; B = rawB; if (gear === 'P' && T > 0.3) this._gear('D'); if (spd < 0.8 && B > 0.5 && T < 0.05 && (gear === 'D' || gear === 'N') && Math.abs(spd) < 0.5 && this._revT > 0.45) { this._gear('R'); this._revT = 0; } }
    this._revT = (spd < 0.5 && dn && !up) ? (this._revT || 0) + dt : 0;
    const rt = T > this.thr ? 6.5 : 14, rb = B > this.brk ? 9 : 16;
    this.thr += (T - this.thr) * Math.min(1, dt * rt); this.brk += (B - this.brk) * Math.min(1, dt * rb); if (T === 0 && this.thr < 0.01) this.thr = 0;
    let S = 0; const left = k.a || k.arrowleft, right = k.d || k.arrowright; if (this.pad && Math.abs(this.pad.str) > 0.08) S = -this.pad.str; else S = (left ? 1 : 0) - (right ? 1 : 0);
    const speed = Math.abs(spd), lim = clamp(1.05 - speed / 70, 0.22, 1);                          // el volante "se endurece" con la velocidad (como la direccion asistida)
    const target = S * lim, rate = S === 0 ? 3.2 : 2.4; this.str += clamp(target - this.str, -rate * dt, rate * dt);
    inp.throttle = this.thr; inp.brake = this.brk; inp.steer = this.str; inp.handbrake = !!k[' '] || !!(this.pad && this.pad.hb);
    this._syncSliders();
  }
  _syncSliders() { const set = (id, v) => { const e = document.getElementById(id); if (e && document.activeElement !== e) { e.value = v; } }; set('slider-throttle', this.A.inputs.throttle); set('slider-brake', this.A.inputs.brake); set('slider-steer', this.A.inputs.steer); }
  _pollPad() {
    if (!navigator.getGamepads) return; const gp = [...navigator.getGamepads()].find((g) => g && g.connected); if (!gp) { this.pad = null; return; }
    const ax = gp.axes[0] || 0; this.pad = { str: Math.abs(ax) > 0.08 ? ax : 0, thr: gp.buttons[7] ? gp.buttons[7].value : 0, brk: gp.buttons[6] ? gp.buttons[6].value : 0, hb: !!(gp.buttons[0] && gp.buttons[0].pressed) };
    const up = gp.buttons[5] && gp.buttons[5].pressed, dn = gp.buttons[4] && gp.buttons[4].pressed; if (up && !this._pu) this._paddle(1); if (dn && !this._pd) this._paddle(-1); this._pu = up; this._pd = dn;
    if (gp.buttons[3] && gp.buttons[3].pressed && !this._py) this.cycleCamera(1); this._py = gp.buttons[3] && gp.buttons[3].pressed;
  }
  // ---------------------------------------------------------------- recorrido libre (v7.7)
  _testPost(dt) {
    const T = this.test, v = this.v, s = v.s; if (!T) return; const kmh = Math.abs(s.vx) * KMH;
    T.vmax = Math.max(T.vmax || 0, kmh);
    // 0-100 km/h: el cronometro arranca al salir de parado y se detiene al llegar a 100
    if (kmh < 1) { T.t0 = null; } else if (T.t0 === null && kmh >= 1 && kmh < 8) T.t0 = T.t;
    if (T.t0 !== null && T.t100 === null && kmh >= 100) { T.t100 = T.t - T.t0; if (!T.best || T.t100 < T.best) T.best = T.t100; this.say(`0-100 km/h en ${T.t100.toFixed(2)} s`, 3); }
    if (kmh < 1) T.t100 = null;
  }
  postStep(dt) {
    const A = this.A, v = this.v; if (!v) return; const s = v.s;
    if (this.active) {
      const night = this.tod === 'night' || this.tod === 'dusk';
      this.world.update(dt, { X: s.X, Y: s.Y, psi: s.psi }, v, { night });
      this._effects(dt); this._collisions(dt); this._testPost(dt);
    }
    this._flatVisual();
    this.audio.update(dt, { cranking: this.ign && this.ign.state === 'START' });
    if (this.msg.t > 0) this.msg.t -= dt;
    this.hudT += dt; if (this.hudT > 0.066) { this.hudT = 0; this._updateHud(); }
  }
  /** llanta baja/ponchada: la rueda se aplasta un poco y baja (el rin casi toca el piso) */
  _flatVisual() {
    const W = this.A.parts3d && this.A.parts3d.S && this.A.parts3d.S.wheels; if (!W || !this.v) return; const codes = ['FL', 'FR', 'RL', 'RR'];
    codes.forEach((c, i) => { const cn = W.corners && W.corners[c]; if (!cn || !cn.pivot) return; const loss = clamp(this.v.tires[i].loss || 0, 0, 1), k = clamp((loss - 0.12) / 0.85, 0, 1); if (cn._flatK === undefined) cn._flatBaseY = cn.pivot.position.y; if (Math.abs((cn._flatK || 0) - k) < 0.003) return; cn._flatK = k; cn.pivot.scale.y = 1 - 0.15 * k; cn.pivot.position.y = cn._flatBaseY - 0.052 * k; });
  }
  _wheelPos() { const P = this.v.p; return [[P.a, P.trackFront_m / 2], [P.a, -P.trackFront_m / 2], [-P.b, P.trackRear_m / 2], [-P.b, -P.trackRear_m / 2]]; }
  _effects(dt) {
    const v = this.v, s = v.s, L = v.last, wp = this._wheelPos(), c = Math.cos(s.psi), sn = Math.sin(s.psi), w = this.world, spd = Math.abs(s.vx);
    for (let i = 0; i < 4; i++) {
      const [px, py] = wp[i], wx = s.X + px * c - py * sn, wy = s.Y + px * sn + py * c;
      const sl = Math.hypot((L.kappa[i] || 0) / 0.15, Math.tan(L.alpha[i] || 0) / 0.17);       // 1 = limite de adherencia
      const loadF = clamp((L.Fz[i] || 0) / 4500, 0.2, 1.3), drag = this.haz && this.haz.isFlat(i) ? 1 : 0;
      let it = clamp((sl - 0.95) / 1.1, 0, 1) * loadF; if (spd < 0.8 && Math.abs(L.kappa[i]) < 0.4) it = 0;
      const burn = spd < 8 && Math.abs(L.kappa[i]) > 0.5;
      if (drag) it = Math.max(it, clamp(spd / 25, 0, 0.5));
      if (it > 0.08) {
        this._smokeAcc += dt * 1; const rate = 16 * it; let n = rate * dt; const m = Math.floor(n); n -= m; let cnt = Math.min(1, m + (Math.random() < n ? 1 : 0));
        const velY = s.vx * sn + s.vy * c, velX = s.vx * c - s.vy * sn;
        while (cnt-- > 0) w.smoke.emit(wy + (Math.random() - 0.5) * 0.15, 0.05, wx + (Math.random() - 0.5) * 0.15, it, velY, velX, burn);
      }
      w.skids.add(i, wy, wx, s.psi, drag ? Math.min(0.9, spd / 15) : (it > 0.12 ? clamp(it * 1.2, 0.25, 0.95) : 0));
    }
    // velocidad del humo: el humo "se queda" en el mundo; solo se le da una pequena velocidad inicial en la direccion del movimiento
  }
  _collisions(dt) { this._debrisTick(); }   // v7.7: sin trafico; solo objetos sueltos (ponchaduras)
  _debrisTick() { if (!this.haz) return; const v = this.v, s = v.s; const idx = this.world.debrisUnder({ X: s.X, Y: s.Y, psi: s.psi }, this._wheelPos()); for (const i of idx) { if (this.haz.risk === 'off') continue; const got = this.haz.debrisHit(i, { real: 0.12, low: 0.45, high: 0.9 }[this.haz.risk] || 0.3); if (!got) this.say('Pasaste sobre un objeto en la carretera…', 1.5); } }
  // ---------------------------------------------------------------- HUD
  _buildUI() {
    const c = this.container;
    const css = h('style', { text: `
      .drv-hud{position:fixed;left:360px;right:360px;bottom:120px;display:none;pointer-events:none;z-index:55;font-family:system-ui,Segoe UI,sans-serif;color:#fff}
      .drv-hud.on{display:block}
      .drv-dash{margin:0 auto;display:flex;align-items:flex-end;justify-content:center;gap:18px;width:min(720px,94%);text-shadow:0 1px 3px #000}
      .drv-spd{text-align:center;min-width:150px}.drv-spd b{font-size:54px;line-height:1;font-weight:800;letter-spacing:-1px}.drv-spd small{display:block;font-size:11px;opacity:.75;letter-spacing:.14em}
      .drv-gear{font-size:34px;font-weight:800;color:#f4a228;min-width:54px;text-align:center}.drv-gear small{display:block;font-size:10px;color:#9fb0c3;font-weight:600}
      .drv-bar{display:block;height:9px;background:rgba(0,0,0,.55);border-radius:5px;overflow:hidden;border:1px solid rgba(255,255,255,.18)}
      .drv-bar>i{display:block;height:100%;background:linear-gradient(90deg,#3ec06a,#e8c030 70%,#e53935);width:0}
      .drv-col{flex:1;min-width:140px}.drv-row{font-size:11px;margin:3px 0;opacity:.92;display:flex;justify-content:space-between;gap:8px}
      .drv-top{position:fixed;top:300px;left:50%;transform:translateX(-50%);display:none;pointer-events:none;z-index:55;text-align:center;font-family:system-ui,sans-serif;color:#fff;text-shadow:0 1px 4px #000}
      .drv-top.on{display:block}.drv-msg{font-size:20px;font-weight:700;background:rgba(0,0,0,.45);padding:5px 14px;border-radius:6px;display:inline-block;margin-top:4px}
      .drv-tm{font-size:13px;background:rgba(10,14,20,.72);border:1px solid rgba(255,255,255,.14);padding:6px 12px;border-radius:6px;margin-top:6px;text-align:left;display:inline-block;min-width:260px;line-height:1.5}
      .drv-panel{position:fixed;top:245px;left:calc(50% - 150px);width:300px;max-height:calc(100vh - 380px);overflow:auto;background:rgba(12,16,22,.9);border:1px solid rgba(244,162,40,.45);border-radius:8px;color:#dfe7ef;font:12px system-ui,sans-serif;z-index:60;backdrop-filter:blur(6px)}
      .drv-panel.min{width:auto}.drv-panel h4{margin:0;padding:8px 10px;font-size:12px;letter-spacing:.08em;color:#f4a228;cursor:pointer;display:flex;justify-content:space-between;user-select:none}
      .drv-sec{padding:6px 10px;border-top:1px solid rgba(255,255,255,.08)}.drv-sec>b{display:block;font-size:10px;letter-spacing:.12em;color:#8fa3b8;margin-bottom:5px}
      .drv-b{background:#1c2430;border:1px solid #33445a;color:#dfe7ef;border-radius:5px;padding:4px 7px;margin:2px 2px 2px 0;font-size:11px;cursor:pointer}.drv-b:hover{border-color:#f4a228}.drv-b.act{background:#f4a228;color:#10141a;border-color:#f4a228;font-weight:700}
      .drv-panel select,.drv-panel input[type=text],.drv-panel input[type=number]{background:#10151c;color:#dfe7ef;border:1px solid #33445a;border-radius:4px;padding:3px;font-size:11px;max-width:100%}
      .drv-panel input[type=range]{width:100%}.drv-kv{display:flex;justify-content:space-between;font-size:11px;margin:2px 0}.drv-hint{font-size:10px;color:#7f93a8;line-height:1.4}
      .drv-tire{display:inline-block;width:62px;text-align:center;margin:2px;padding:3px;border-radius:4px;background:#161d27;font-size:10px}.drv-tire.flat{background:#6b1c1c}.drv-tire.low{background:#6b5a1c}
    ` });
    const hud = h('div', { class: 'drv-hud' }); this.hud = hud;
    hud.append(h('div', { class: 'drv-dash' },
      h('div', { class: 'drv-gear', id: 'drv-gear' }, 'D', h('small', { id: 'drv-mode' }, 'AUTO')),
      h('div', { class: 'drv-spd' }, h('b', { id: 'drv-kmh' }, '0'), h('small', {}, 'KM/H'), h('div', { class: 'drv-bar', style: 'margin-top:6px' }, h('i', { id: 'drv-rpmbar' })), h('small', { id: 'drv-rpm' }, '0 rpm')),
      h('div', { class: 'drv-col' }, h('div', { class: 'drv-row' }, h('span', {}, '⛽ Gasolina'), h('b', { id: 'drv-fuel' })), h('div', { class: 'drv-bar' }, h('i', { id: 'drv-fuelbar', style: 'background:#3a9bdc' })),
        h('div', { class: 'drv-row' }, h('span', {}, 'Octanaje / retardo'), h('b', { id: 'drv-oct' })), h('div', { class: 'drv-row' }, h('span', {}, 'Batería'), h('b', { id: 'drv-batt' })), h('div', { class: 'drv-row' }, h('span', {}, 'G lat / long'), h('b', { id: 'drv-g' })), h('div', { class: 'drv-row' }, h('span', {}, 'Turbo'), h('b', { id: 'drv-boost' })))));
    const top = h('div', { class: 'drv-top' }, h('div', { class: 'drv-msg', id: 'drv-msg', style: 'display:none' }), h('div', { class: 'drv-tm', id: 'drv-tm', style: 'display:none' })); this.top = top;
    const panel = h('div', { class: 'drv-panel min', id: 'drv-panel' }); this.panel = panel;
    document.body.append(css, hud, top, panel); document.addEventListener('fullscreenchange', () => { const host = document.fullscreenElement || document.body; host.append(css, hud, top, panel); }); this._buildPanel(); this._refreshUI(true);
  }
  _buildPanel() {
    const p = this.panel; p.innerHTML = ''; const self = this;
    const head = h('h4', { onclick: () => { p.classList.toggle('min'); this._buildPanel(); } }, h('span', {}, '🏁 CONDUCCIÓN'), h('span', {}, p.classList.contains('min') ? '▸' : '▾')); p.append(head); if (p.classList.contains('min')) return;
    const sec = (t, ...k) => p.append(h('div', { class: 'drv-sec' }, h('b', {}, t), ...k));
    const btn = (label, fn, cls = '', id = '') => h('button', { class: 'drv-b ' + cls, onclick: fn, id }, label);
    sec('MODO / PRUEBA', MODES.map((m) => btn(`${m.icon} ${m.name}`, () => self.setMode(m.id), self.mode === m.id ? 'act' : '')), h('div', { class: 'drv-hint' }, 'W/S acelerar-frenar · A/D girar · Espacio freno de mano · Q/E paletas · K llave · R volver al inicio · T hora · H claxon · F pantalla completa'));
    sec('CÁMARA / POV (teclas 0-9, V, rueda = zoom, arrastrar = mirar)', CAMERAS.map((c) => btn(`${c.key} ${c.name}`, () => self.setCamera(c.id), self.cam === c.id ? 'act' : '')),
      h('div', {}, 'Zoom ', btn('−', () => self.zoom(1.2)), btn('+', () => self.zoom(0.83)), btn('Centrar', () => { self.camState.yaw = self.camState.pitch = 0; self.camState.zoom = 1; })));
    const g = [['day', '☀ Día'], ['dusk', '🌇 Atardecer'], ['night', '🌙 Noche']]; sec('HORA', g.map(([k, n]) => btn(n, () => self.setTod(k), self.tod === k ? 'act' : '')));
    // clima y fisica extendida
    const wetOpts = [
      ['seco', '☀ Seco', false, 0],
      ['lluvia', '🌧 Lluvia (2 mm)', true, 2],
      ['tormenta', '⛈ Tormenta (5 mm)', true, 5]
    ];
    const curWet = self.v && self.v.env.wet ? (self.v.env.waterDepth_mm > 3 ? 'tormenta' : 'lluvia') : 'seco';
    const wetBtns = wetOpts.map(([id, label, isWet, depth]) => btn(label, () => {
      if (self.v) {
        self.v.env.wet = isWet; self.v.env.waterDepth_mm = depth;
        if (self.A.plataforma) self.A.plataforma.aguaMm = depth;
        self.say(isWet ? `Pista mojada (${depth} mm): riesgo de aquaplaning` : 'Pista seca', 2);
        self._refreshUI();
      }
    }, curWet === id ? 'act' : ''));
    const curWind = self.v && self.v.env.wind && self.v.env.wind.speed_ms > 0 ? 'viento' : 'calma';
    const windBtns = [
      btn('🍃 Calma', () => { if (self.v) { self.v.env.wind = null; self.say('Calma (sin viento)', 2); self._refreshUI(); } }, curWind === 'calma' ? 'act' : ''),
      btn('💨 Viento cruzado (12 m/s)', () => { if (self.v) { self.v.env.wind = { speed_ms: 12, dir_deg: 90 }; self.say('Viento cruzado de 12 m/s (43 km/h)', 2); self._refreshUI(); } }, curWind === 'viento' ? 'act' : '')
    ];
    sec('CLIMA Y FÍSICA EXTENDIDA', ...wetBtns, h('br'), ...windBtns,
      h('div', { class: 'drv-kv' }, h('span', {}, 'Frenos del./tras.'), h('b', { id: 'dp-brakes' })),
      h('div', { class: 'drv-kv' }, h('span', {}, 'Llantas del./tras.'), h('b', { id: 'dp-tires-temp' })),
      h('div', { class: 'drv-kv' }, h('span', {}, 'Aquaplaning / agarre'), h('b', { id: 'dp-aqua' })),
      h('div', { class: 'drv-hint' }, 'Física extendida en vivo: temperatura de discos, desgaste y warm-up de llantas, ráfagas de viento y aquaplaning al superar la velocidad crítica.'));
    // llave
    sec('LLAVE / MOTOR', btn('🔑 Arrancar / apagar (K)', () => self.keyToggle()), btn('Palanca P', () => self._gear('P')), btn('N', () => self._gear('N')), btn('D', () => self._gear('D')), btn('R', () => self._gear('R')),
      h('div', { class: 'drv-kv' }, h('span', {}, 'Estado'), h('b', { id: 'dp-ign' })), h('div', { class: 'drv-hint', id: 'dp-ignmsg' }));
    // gasolina
    const sel = h('select', { id: 'dp-fuelsel' }, Object.values(FUELS).map((f) => h('option', { value: f.key }, `${f.name} · $${f.price.toFixed(1)}/L`))); sel.value = 'premium93';
    const lit = h('input', { type: 'number', id: 'dp-lit', min: 1, max: 72, value: 20, style: 'width:56px' });
    sec('GASOLINA / OCTANAJE', sel, h('div', { style: 'margin-top:4px' }, lit, ' L ', btn('Cargar', () => { const r = self.fuel.refuel(sel.value, parseFloat(lit.value) || 0); self.say(r.ok ? `⛽ +${r.liters.toFixed(1)} L ($${r.cost.toFixed(0)}) · octanaje ${r.octane.toFixed(1)}` : r.reason, 4); self._refreshUI(); }), btn('Llenar', () => { const r = self.fuel.refuel(sel.value, 'full'); self.say(r.ok ? `⛽ Tanque lleno +${r.liters.toFixed(1)} L ($${r.cost.toFixed(0)})` : r.reason, 4); self._refreshUI(); }), btn('Vaciar a 3 L', () => { self.v.fuel_L = 3; self._refreshUI(); })),
      h('div', { class: 'drv-kv' }, h('span', {}, 'En el tanque'), h('b', { id: 'dp-fuel' })), h('div', { class: 'drv-kv' }, h('span', {}, 'Octanaje mezcla / requerido'), h('b', { id: 'dp-oct' })), h('div', { class: 'drv-kv' }, h('span', {}, 'Consumo viaje'), h('b', { id: 'dp-cons' })), h('div', { class: 'drv-kv' }, h('span', {}, 'Autonomía'), h('b', { id: 'dp-range' })), h('div', { class: 'drv-kv' }, h('span', {}, 'Gastado'), h('b', { id: 'dp-spent' })),
      h('div', { class: 'drv-hint' }, 'Requiere auto detenido y motor apagado (K). Octanaje menor al requerido → el motor retrasa el encendido (golpeteo) y pierde par. Precios de referencia.'));
    // llantas
    const risk = h('select', { id: 'dp-risk', onchange: (e) => { self.haz.setRisk(e.target.value); } }, Object.entries(TIRE_RISK).map(([k, r]) => h('option', { value: k }, r.name))); risk.value = this.haz.risk;
    sec('LLANTAS / PONCHADURAS', risk, h('div', { id: 'dp-tires', style: 'margin-top:4px' }), ['FL', 'FR', 'RL', 'RR'].map((n, i) => btn('Ponchar ' + n, () => self.haz.puncture(i, 'nail'))), btn('Reventón FL', () => self.haz.puncture(0, 'blowout')), btn('🔧 Reparar todas', () => { self.haz.repairAll(); self.say('Llantas reparadas e infladas', 2); }),
      h('div', { class: 'drv-hint' }, 'En carretera hay objetos filosos al azar; la probabilidad depende de la opción elegida.'));
    sec('RECORRIDO', btn('↺ Volver al inicio (R)', () => self.resetTest()), h('div', { class: 'drv-hint' }, 'Carretera recta y sin tráfico: ideal para probar aceleración, frenado, cambios y consumo.'));
    // sonido / radio
    const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: this.audio.vol, oninput: (e) => { self.audio.vol0 = +e.target.value; self.audio.setVolume(+e.target.value); } });
    sec('SONIDO', vol, btn('🔇 Silenciar', () => { self.audio.setMute(!self.audio.mute); }), btn('🔊 Activar audio', () => self.audio.unlock()), h('div', { class: 'drv-hint', id: 'dp-audio' }));
    const IA = () => this.A.parts3d && this.A.parts3d.S && this.A.parts3d.S.interior, CA = () => { const i = IA(); return i && i.audio; }, UI = () => { const i = IA(); return i && (i.screen || i.mylink); };
    const trk = h('div', { id: 'dp-tracks', style: 'max-height:170px;overflow:auto;margin:4px 0' });
    const fill = () => { const ca = CA(), ui = UI(); if (ca && !ca._drvHook) { ca._drvHook = true; const pt = ca.onTracks, pa = ca.onAdvance; ca.onTracks = (...x) => { pt && pt(...x); fill(); const u = UI(); if (u) u.dirty = true; }; ca.onAdvance = (...x) => { pa && pa(...x); const i = x[0], u = UI(); if (u && u.s) { u.s.station = i; u.dirty = true; } fill(); }; } trk.innerHTML = ''; const T = (ca && ca.tracks) || []; if (!T.length) trk.append(h('div', { class: 'drv-hint' }, 'Aún no hay canciones. Usa “Cargar mis canciones” o copia tus archivos a la carpeta simulador/musica/ (luego “↻ Releer carpeta”).')); T.forEach((t, i) => trk.append(h('button', { class: 'drv-b' + (ca && ca.s.src === 'MUSICA' && ca.s.station === i ? ' act' : ''), style: 'display:block;width:100%;text-align:left', onclick: () => { const c2 = CA(), u2 = UI(); c2.play(i); if (u2 && u2.s) { u2.s.src = 'MUSICA'; u2.s.station = i; u2.s.playing = true; u2.dirty = true; } fill(); } }, `${i + 1}. ${t.name}`))); };
    fill(); if (!CA()) setTimeout(fill, 4000);
    const stp = (d) => () => { const ca = CA(), ui = UI(); if (!ca) return; ca.unlock(); ca.next(d); if (ui && ui.s) { ui.s.station = ca.s.station; ui.dirty = true; } };
    sec('ESTÉREO · MIS CANCIONES', trk, h('div', {}, btn('⏮', stp(-1)), btn('⏯', () => { const ca = CA(), ui = UI(); if (!ca) return; ca.unlock(); const s2 = ui && ui.s ? ui.s : ca.s; s2.playing = !s2.playing; if (ui) { ui._push(); ui.dirty = true; } else ca.sync(s2); }), btn('⏭', stp(1))), h('div', { style: 'margin-top:4px' }, btn('📂 Cargar mis canciones', () => CA() && CA().openPicker()), btn('↻ Releer carpeta', () => CA() && CA().reload()), btn('🗑 Borrar las guardadas', () => CA() && CA().clearSaved())), h('div', { class: 'drv-hint' }, 'Sin música sintética: solo suenan tus archivos (mp3, wav, ogg, m4a). Se guardan en el navegador. También puedes ponerlos en la carpeta simulador/musica/.'));
    const ver = this.A.appVersion || {}; sec('VERSIÓN', h('div', { class: 'drv-kv' }, h('span', {}, 'Simulador'), h('b', {}, `v${ver.version || '?'} · ${ver.build || ''}`)), h('div', { class: 'drv-hint' }, 'El navegador recuerda tu color, calidad, volumen, gasolina, odómetro y desgaste. Al subir de versión se descarta lo viejo solo.'), btn('↺ Restablecer preferencias', () => { this.A.persist && this.A.persist.reset(); }));
    this._refreshUI(true);
  }
  _refreshUI(rebuild) {
    if (!this.panel) return; if (rebuild && !this.panel.classList.contains('min')) { /* los botones activos se recalculan */ const q = this.panel.querySelectorAll('.drv-b'); }
    this.hud.classList.toggle('on', this.active); this.top.classList.toggle('on', this.active);
    if (rebuild === true && !this.panel.classList.contains('min')) { const sc = this.panel.scrollTop; this._buildPanelLite(); this.panel.scrollTop = sc; }
  }
  _buildPanelLite() { if (this._rebuilding) return; this._rebuilding = true; const keep = { fuel: this.panel.querySelector('#dp-fuelsel') && this.panel.querySelector('#dp-fuelsel').value, lit: this.panel.querySelector('#dp-lit') && this.panel.querySelector('#dp-lit').value }; this._buildPanelNoRefresh(keep); this._rebuilding = false; }
  _buildPanelNoRefresh(keep) { const orig = this._refreshUI; this._refreshUI = () => { }; this._buildPanel(); this._refreshUI = orig; if (keep.fuel) { const s = this.panel.querySelector('#dp-fuelsel'); if (s) s.value = keep.fuel; } if (keep.lit) { const s = this.panel.querySelector('#dp-lit'); if (s) s.value = keep.lit; } }
  _updateHud() {
    const v = this.v, E = v.engine, $ = (id) => document.getElementById(id); if (!v) return;
    const txt = (id, s) => { const e = $(id); if (e && e.textContent !== s) e.textContent = s; };
    const kmh = Math.abs(v.s.vx) * KMH, rpm = E.rpm(), A = this.A, tel = v.telemetry ? null : null;
    txt('drv-kmh', kmh.toFixed(0)); txt('drv-rpm', Math.round(rpm) + ' rpm'); const g = $('drv-gear'); if (g) { const gi = v.trans.mode === 'D' ? String(v.trans.gearIdx + 1) : v.trans.mode; g.firstChild.textContent = gi; }
    txt('drv-mode', v.trans.manual ? 'MANUAL' : (v.trans.mode === 'D' ? 'AUTO' : '')); const rb = $('drv-rpmbar'); if (rb) rb.style.width = clamp(rpm / E.cfg.redlineRpm, 0, 1) * 100 + '%';
    const fb = $('drv-fuelbar'); if (fb) fb.style.width = clamp(v.fuel_L / TANK_L, 0, 1) * 100 + '%'; txt('drv-fuel', `${v.fuel_L.toFixed(1)} L · ${(v.fuel_L / TANK_L * 100).toFixed(0)}%`);
    txt('drv-oct', `${this.fuel.octane.toFixed(0)} / req ${E.cfg.octaneRequired} · −${this.fuel.retard_deg.toFixed(1)}°`);
    const el = A.body && A.body.elec; txt('drv-batt', el ? `${el.voltage.toFixed(1)} V · ${(el.soc * 100).toFixed(0)}%` : '—'); txt('drv-g', `${(v.s.ayF / 9.81).toFixed(2)} / ${(v.s.axF / 9.81).toFixed(2)}`); txt('drv-boost', E.cfg.turbo ? `${E.boost_kPa().toFixed(0)} kPa` : 'n/a');
    const m = $('drv-msg'); if (m) { if (this.msg.t > 0) { m.style.display = 'inline-block'; m.textContent = this.msg.s; } else m.style.display = 'none'; }
    this._timingBoard();
    // panel
    const u = (id, s) => { const e = $(id); if (e) e.textContent = s; };
    u('dp-ign', E.running ? 'MOTOR EN MARCHA' : this.ign.state === 'START' ? 'ARRANCANDO…' : 'APAGADO'); u('dp-ignmsg', this.ign.msg || ''); u('dp-fuel', `${v.fuel_L.toFixed(1)} L / ${TANK_L} L`); u('dp-oct', `${this.fuel.octane.toFixed(1)} / ${E.cfg.octaneRequired}`);
    const cs = this.fuel.consumption_L100(); u('dp-cons', cs ? cs.toFixed(1) + ' L/100 km' : '— (maneja un poco)'); u('dp-range', this.fuel.range_km().toFixed(0) + ' km'); u('dp-spent', '$' + this.fuel.trip.spent.toFixed(0));
    const tb = $('dp-tires'); if (tb) { tb.innerHTML = ''; this.haz.summary().forEach((t) => { const d = h('div', { class: 'drv-tire' + (t.flat ? ' flat' : t.loss > 0.12 ? ' low' : '') }, `${t.code}`, h('br'), `${t.kPa.toFixed(0)} kPa`, t.kind ? h('br') : '', t.kind ? '⚠ ' + t.kind : ''); tb.append(d); }); }
    const b0 = v.brakes && v.brakes[0], b2 = v.brakes && v.brakes[2]; const t0 = v.tires && v.tires[0], t2 = v.tires && v.tires[2];
    if (b0 && b2) u('dp-brakes', `${b0.T.toFixed(0)} °C / ${b2.T.toFixed(0)} °C${b0.absActive ? ' · ABS' : ''}`);
    if (t0 && t2) u('dp-tires-temp', `${t0.T.toFixed(0)} °C / ${t2.T.toFixed(0)} °C · agarre ${(t0.muFactor() * 100).toFixed(0)}%`);
    if (v.env.wet) { const pKpa = t0 ? t0.pressure : 240, vCrit = Math.sqrt(10.35 * pKpa); u('dp-aqua', `${(v.env.surfaceMu * 100).toFixed(0)} % (límite ${vCrit.toFixed(0)} km/h)`); } else { u('dp-aqua', '100 % (seco)'); }
    u('dp-audio', this.audio.supported ? (this.audio.ready ? `Motor sintético (${this.audio.mode}) activo` : 'Haz clic en la pantalla para activar el audio') : 'Tu navegador no soporta WebAudio');
  }
  _timingBoard() {
    const tm = document.getElementById('drv-tm'); if (!tm) return; const T = this.test, ms = (x) => (x == null ? '—' : x.toFixed(2) + ' s'); let html = '';
    if (!this.active || !T) { tm.style.display = 'none'; return; }
    const kmh = Math.abs(this.v.s.vx) * KMH;
    html = `<b>CARRETERA</b> · ${(this.v.s.X / 1000).toFixed(2)} km recorridos · máx ${T.vmax.toFixed(0)} km/h<br>0-100 km/h: ${T.t0 !== null && T.t100 === null && kmh > 1 ? (T.t - T.t0).toFixed(1) + ' s…' : ms(T.t100)} · mejor ${ms(T.best)}`;
    tm.style.display = 'inline-block'; tm.innerHTML = html;
  }
}
