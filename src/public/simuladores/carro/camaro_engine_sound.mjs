// =====================================================================================
// camaro_engine_sound.mjs - Sonido de motor, arranque, cambios, turbo, llantas y viento (WebAudio, sin archivos externos)
//
//  EngineDSP   · sintesis POR FISICA: cada cilindro dispara en su angulo de ciguenal (orden de encendido real) y genera un
//                pulso de escape que excita los modos resonantes del sistema de escape/cabina (banco de biquads). Por eso
//                la frecuencia fundamental = rpm/60 * cilindros/2 (LTG 4 cil: 25 Hz a 750 rpm; V6: 35 Hz a 700; V8: 43 Hz a 650).
//                Incluye: rugido de combustion (ruido filtrado con la carga), ruido mecanico/valvulas, admision, silbido de turbo
//                + descarga (blow-off), corte de combustible en el limitador (rebote), petardeo al soltar el acelerador (V8),
//                marcha de arranque (compresiones irregulares + zumbido del motor de arranque) y filtro de cabina (interior).
//  EngineAudio · nodos WebAudio: AudioWorklet con EngineDSP (o ScriptProcessor de respaldo) + efectos: chirrido de llanta
//                (ruido resonante segun el deslizamiento), viento/rodadura, golpe del cambio, golpeteo (knock), tic-tac de direccional.
//  MUESTRAS REALES OPCIONALES: si colocas audio/arranque.mp3, audio/cambio.mp3, audio/motor_loop.mp3 (+ audio/config.json
//  {"loopRpm":3000}) junto a index.html y abres el simulador con `?muestras` en la URL, se usan en lugar de la sintesis. No incluyo grabaciones: no tengo acceso a ellas.
//  ESTO ES UN MODELO sintetico, no una grabacion del Camaro: la afinacion (modos, amplitudes) es una estimacion.
// =====================================================================================

/** DSP puro (sin dependencias: se serializa tal cual dentro del AudioWorklet). */
import { leerBinario, leerJSON } from './b3/archivos.mjs';
export class EngineDSP {
  constructor(sr, cfg) {
    this.sr = sr; this.cyl = cfg.cyl || 4; this.kind = cfg.kind || 'L4'; this.turbo = !!cfg.turbo;
    // parametros en vivo (los fija el hilo principal)
    this.p = { rpm: 0, load: 0, boost: 0, running: 0, cut: 0, interior: 0, cranking: 0, throttle: 0, vol: 0.8, pop: 0, blow: 0, knock: 0 };
    this.s = { rpm: 0, load: 0, boost: 0, running: 0, interior: 0, thr: 0 };       // valores suavizados
    this.theta = 0; this.lastIdx = -1; this.ex = 0; this.ex2 = 0; this.rasp = 0; this.pop = 0; this.blow = 0; this.knockE = 0; this.tick = 0;
    this.seed = 123456789; this.noiseLP = 0; this.noiseLP2 = 0; this.intLP = 0; this.intLP2 = 0; this.mecLP = 0; this.turboPh = 0; this.starterPh = 0; this.blowLP = 0; this.camPh = 0;
    const modes = this.kind === 'V8' ? [[48, 4, 1.00], [95, 5, 0.95], [190, 6, 0.70], [385, 6, 0.46], [780, 5, 0.30], [1500, 4, 0.16]]
      : this.kind === 'V6' ? [[62, 4, 0.95], [124, 5, 1.00], [250, 6, 0.74], [510, 6, 0.50], [1020, 5, 0.34], [1900, 4, 0.18]]
        : [[74, 4, 0.85], [150, 5, 1.00], [300, 6, 0.80], [600, 6, 0.62], [1200, 5, 0.46], [2300, 4, 0.26]];   // L4 turbo: mas rasposo y agudo
    this.modes = modes.map(([f, Q, g]) => { const w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * Q), a0 = 1 + al; return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0, g }; });
    // patron de amplitudes por cilindro segun el orden de encendido (V8 cross-plane: pulsos desiguales por banco = el "burble")
    const pat = { L4: [1.0, 0.93, 1.0, 0.95], V6: [1, 0.96, 1, 0.96, 1, 0.96], V8: [1.0, 0.72, 0.95, 0.80, 1.0, 0.70, 0.92, 0.82] };
    this.pat = pat[this.kind] || pat.L4;
    this.dExp1 = Math.exp(-1 / (sr * 0.0013)); this.dExp2 = Math.exp(-1 / (sr * 0.0050)); this.cnt = 0; this.bodyLP = 0; this.tone1 = 0; this.tone2 = 0; this.toneA = 0.1;
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 2147483648 - 1; }
  fire(i, amp) {
    const L = this.s.load, jitter = 1 + 0.07 * this.rnd();
    const k = (0.30 + 0.70 * L) * this.pat[i % this.pat.length] * jitter * amp;
    this.ex += k; this.ex2 += k * 0.55; this.rasp += k * (0.25 + 0.9 * L * L);
  }
  /** una muestra */
  tickSample() {
    const p = this.p, s = this.s, sr = this.sr, r = this.rnd();
    // suavizado de parametros (~12 ms) para evitar "zipper"
    const a = 0.0016, b = 0.0006;
    s.rpm += (p.rpm - s.rpm) * a; s.load += (p.load - s.load) * b * 6; s.boost += (p.boost - s.boost) * b * 3; s.running += (p.running - s.running) * 0.0006; s.interior += (p.interior - s.interior) * 0.0008; s.thr += (p.throttle - s.thr) * 0.002;
    // ancho del pulso de escape PROPORCIONAL al periodo de encendido: a ralenti los pulsos se funden en un ronroneo continuo (antes eran chasquidos
    // sueltos de 1 ms a 25/s = el 'rrrrrr' de ametralladora); a altas rpm el pulso sigue siendo corto.
    if ((this.cnt++ & 31) === 0) { const per = 1 / Math.max(8, s.rpm / 60 * this.cyl / 2), t1 = Math.min(0.016, Math.max(0.0009, 0.30 * per)); this.dExp1 = Math.exp(-1 / (sr * t1)); this.dExp2 = Math.exp(-1 / (sr * t1 * 3));
      // tono: a ralenti y con poca carga el motor suena grave y redondo (pasa-bajos que se abre con las rpm y sobre todo con la carga)
      const fc = 120 + 0.12 * s.rpm + 7000 * s.load * s.load + 2500 * s.thr; this.toneA = 1 - Math.exp(-2 * Math.PI * Math.min(fc, 12000) / sr); }
    const rev = s.rpm / 60 / sr; this.theta += rev;
    const cycle = (this.theta / 2) % 1, idx = Math.floor(cycle * this.cyl);
    if (idx !== this.lastIdx) {
      this.lastIdx = idx;
      if (p.cranking > 0.5 && p.running < 0.5) { if (this.rnd() > -0.35) { this.ex += 0.26; this.ex2 += 0.20; } }              // compresiones sin combustion
      else if (p.running > 0.5 && p.cut < 0.5) this.fire(idx, 1);
      else if (p.running > 0.5 && p.cut >= 0.5 && this.rnd() > 0.2) { /* corte de combustible: solo bombeo */ this.ex += 0.05; }
    }
    // petardeo: la bandera p.pop (V8 / sobre-marcha) inyecta chasquidos
    if (p.pop > 0.5 && this.rnd() > 0.9993) { this.pop += 0.9 + 0.4 * Math.abs(this.rnd()); this.ex += 0.8; }
    this.ex *= this.dExp1; this.ex2 *= this.dExp2; this.rasp *= this.dExp1 * 0.98; this.pop *= 0.9992; this.knockE *= 0.9970; this.blow *= 0.99992;
    if (p.knock > 0.5) { this.knockE += 1; p.knock = 0; }
    if (p.blow > 0.5) { this.blow = 1; p.blow = 0; }
    // excitacion -> banco de resonadores
    const e = this.ex + 0.5 * this.ex2; let y = 0;
    const lo = 0.55 + 0.45 * s.load, hi = 0.15 + 0.85 * s.load * s.load;
    for (let k = 0; k < this.modes.length; k++) {
      const m = this.modes[k], xx = e * (k < 3 ? 1 : 0.6) + (k >= 3 ? this.rasp * 0.5 : 0);
      const yy = m.b0 * xx + m.b2 * m.x2 - m.a1 * m.y1 - m.a2 * m.y2; m.x2 = m.x1; m.x1 = xx; m.y2 = m.y1; m.y1 = yy;
      y += yy * m.g * (k < 3 ? lo : hi) * 9;
    }
    // rugido de combustion + ruido mecanico + admision
    this.noiseLP += (r - this.noiseLP) * 0.12; this.noiseLP2 += (this.noiseLP - this.noiseLP2) * 0.12;
    const roar = this.noiseLP2 * (this.ex * 0.9 + 0.012) * 12 * s.load;
    this.mecLP += (r - this.mecLP) * 0.55; const mech = 0;   // v7.6.1: se quito el siseo continuo (ruido blanco agudo 'tssss' que sonaba siempre con el motor prendido)
    this.camPh += (s.rpm / 60 * this.cyl / 2) / sr; const valve = (this.camPh % 1) < 0.012 ? this.rnd() * 0.05 * Math.min(1, s.rpm / 2500) : 0;
    const intake = this.noiseLP * 0.05 * s.thr * Math.pow(s.rpm / 6000, 1.2) * (s.running > 0.5 ? 1 : 0);
    // turbo: silbido (frecuencia ~ rpm del turbo) + descarga
    let turbo = 0;
    if (this.turbo) {
      const tf = 900 + 6200 * s.boost * (0.35 + 0.65 * Math.min(1, s.rpm / 6000)); this.turboPh += tf / sr; turbo = Math.sin(6.2831853 * this.turboPh) * (0.020 * s.boost) * (s.running > 0.5 ? 1 : 0);
      const bl = this.blow * this.blow; this.blowLP += (r - this.blowLP) * 0.45; turbo += (r - this.blowLP) * 0.30 * bl + Math.sin(6.2831853 * (this.turboPh * 0.55)) * 0.02 * this.blow;
    }
    // marcha de arranque
    let starter = 0;
    if (p.cranking > 0.5) { this.starterPh += (150 + s.rpm * 0.45) / sr; const ph = 6.2831853 * this.starterPh; starter = (Math.sin(ph) + 0.45 * Math.sin(3 * ph) + 0.25 * Math.sin(5 * ph)) * 0.035 + r * 0.01; }
    this.bodyLP += (r - this.bodyLP) * 0.02; const body = this.bodyLP * 0.55 * (s.running > 0.5 ? 0.05 + 0.10 * s.load : 0);   // 'cuerpo' grave continuo del motor: rellena los huecos entre pulsos
    const knock = this.knockE * Math.sin(this.tick++ * 0.50) * 0.10 + this.pop * r * 0.55;
    let out = (y * 0.55 + body + roar + mech + valve + intake + turbo + starter + knock) * (s.running > 0.02 || p.cranking > 0.5 ? 1 : 0);
    this.tone1 += (out - this.tone1) * this.toneA; this.tone2 += (this.tone1 - this.tone2) * this.toneA; out = this.tone2 * (1 + 0.8 * (1 - Math.min(1, this.toneA * 8)));
    // cabina: pasa-bajos que ademas resalta graves
    this.intLP += (out - this.intLP) * 0.075; this.intLP2 += (this.intLP - this.intLP2) * 0.20;
    out = out * (1 - s.interior) + (this.intLP2 * 1.9) * s.interior;
    // saturacion suave (drive crece con la carga)
    const drive = 0.9 + 1.6 * s.load; out = Math.tanh(out * drive) / Math.tanh(drive);
    return out * p.vol * 0.55;
  }
}

/** codigo del AudioWorklet: EngineDSP + procesador */
export function workletSource() {
  return `${EngineDSP.toString()}\nclass EngineProc extends AudioWorkletProcessor{constructor(){super();this.d=null;this.port.onmessage=(e)=>{const m=e.data;if(m.cfg){this.d=new EngineDSP(sampleRate,m.cfg);}else if(this.d&&m.p){const p=this.d.p;for(const k in m.p){if(k==='knock'||k==='blow'){if(m.p[k])p[k]=1;}else p[k]=m.p[k];}}};}process(i,o){const out=o[0];if(!this.d)return true;const n=out[0].length;for(let k=0;k<n;k++){const s=this.d.tickSample();for(let c=0;c<out.length;c++)out[c][k]=s;}return true;}}\nregisterProcessor('camaro-engine',EngineProc);`;
}

const ENGINE_KIND = { L4_LTG: { cyl: 4, kind: 'L4', turbo: true }, V6_LGX: { cyl: 6, kind: 'V6', turbo: false }, V8_LT1: { cyl: 8, kind: 'V8', turbo: false } };

export class EngineAudio {
  constructor(A) {
    this.A = A; this.ctx = null; this.ready = false; this.node = null; this.vol = 0.8; this.mute = false; this.interior = 0; this.samples = {}; this.cfg = { loopRpm: 3000 };
    this.engineKey = null; this.last = { gear: null, thr: 0, boost: 0, blink: null, cranking: false }; this.error = null; this._acc = 0; this.crank = false; this.pending = [];
    this.supported = typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
    if (this.supported) { const unlock = () => { this.unlock(); }; ['pointerdown', 'keydown', 'touchstart'].forEach((e) => window.addEventListener(e, unlock, { passive: true })); }
  }
  unlock() {
    if (!this.supported || this.ctx) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { const C = window.AudioContext || window.webkitAudioContext; this.ctx = new C({ latencyHint: 'interactive' }); this._build(); } catch (e) { this.error = String(e); }
  }
  async _build() {
    const c = this.ctx; this.master = c.createGain(); this.master.gain.value = this._g();   // v7.6.1: arranca en silencio fuera del modo conduccion (antes sonaba el motor siempre en el taller) this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    // ruido blanco en bucle para efectos
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = nb;
    const loopNoise = () => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); return s; };
    // chirrido de llanta: ruido -> pasa-banda resonante
    this.sqS = loopNoise(); this.sqF = c.createBiquadFilter(); this.sqF.type = 'bandpass'; this.sqF.Q.value = 7; this.sqF.frequency.value = 1300; this.sqG = c.createGain(); this.sqG.gain.value = 0; this.sqS.connect(this.sqF); this.sqF.connect(this.sqG); this.sqG.connect(this.sfx);
    this.sqF2 = c.createBiquadFilter(); this.sqF2.type = 'bandpass'; this.sqF2.Q.value = 3; this.sqF2.frequency.value = 2600; this.sqG2 = c.createGain(); this.sqG2.gain.value = 0; this.sqS.connect(this.sqF2); this.sqF2.connect(this.sqG2); this.sqG2.connect(this.sfx);
    // viento y rodadura
    this.wS = loopNoise(); this.wF = c.createBiquadFilter(); this.wF.type = 'lowpass'; this.wF.frequency.value = 700; this.wG = c.createGain(); this.wG.gain.value = 0; this.wS.connect(this.wF); this.wF.connect(this.wG); this.wG.connect(this.sfx);
    this.rS = loopNoise(); this.rF = c.createBiquadFilter(); this.rF.type = 'lowpass'; this.rF.frequency.value = 160; this.rG = c.createGain(); this.rG.gain.value = 0; this.rS.connect(this.rF); this.rF.connect(this.rG); this.rG.connect(this.sfx);
    // chirrido de llanta ponchada (golpeteo de la banda): modulado en tasa de giro de la rueda
    await this._buildEngine(this.A.vehicle && this.A.vehicle.engine ? this.A.vehicle.engine.key : 'L4_LTG');
    this._loadSamples(); this.ready = true;
    if (this.pending.length) { const q = this.pending; this.pending = []; q.forEach((f) => f()); }
  }
  async _buildEngine(key) {
    const c = this.ctx; if (this.node) { try { this.node.disconnect(); } catch (e) { /* */ } this.node = null; }
    this.engineKey = key; const kcfg = ENGINE_KIND[key] || ENGINE_KIND.L4_LTG;
    try {
      if (!c.audioWorklet) throw new Error('sin AudioWorklet');
      if (!this._modLoaded) { const url = URL.createObjectURL(new Blob([workletSource()], { type: 'application/javascript' })); await c.audioWorklet.addModule(url); this._modLoaded = true; }
      const n = new AudioWorkletNode(c, 'camaro-engine', { numberOfInputs: 0, outputChannelCount: [2] }); n.port.postMessage({ cfg: kcfg }); n.connect(this.master); this.node = n; this.mode = 'worklet';
    } catch (e) {            // respaldo: ScriptProcessor en el hilo principal
      const dsp = new EngineDSP(c.sampleRate, kcfg); const sp = c.createScriptProcessor(4096, 0, 1);
      sp.onaudioprocess = (ev) => { const o = ev.outputBuffer.getChannelData(0); for (let i = 0; i < o.length; i++) o[i] = dsp.tickSample(); };
      this._dsp = dsp; sp.connect(this.master); this.node = sp; this.mode = 'scriptprocessor';
    }
  }
  async _loadSamples() {
    // muestras reales OPCIONALES: solo se buscan al abrir el simulador con ?muestras y si existe audio/config.json
    const load = async (name) => { try { const ab = await leerBinario('audio/' + name); return await this.ctx.decodeAudioData(ab); } catch (e) { return null; } };
    // se buscan solo si se abre con ?muestras (evita la peticion 404 de la consola cuando no hay muestras, que es lo normal)
    try { if (!/[?&]muestras\b/.test(globalThis.location ? location.search : '')) return; } catch (e) { return; }
    try { this.cfg = { ...this.cfg, ...(await leerJSON('audio/config.json')) }; } catch (e) { return; }
    for (const [k, f] of [['start', 'arranque.mp3'], ['shift', 'cambio.mp3'], ['loop', 'motor_loop.mp3']]) { const b = await load(f); if (b) this.samples[k] = b; }
    if (this.samples.loop) { const s = this.ctx.createBufferSource(); s.buffer = this.samples.loop; s.loop = true; this.loopSrc = s; this.loopG = this.ctx.createGain(); this.loopG.gain.value = 0; s.connect(this.loopG); this.loopG.connect(this.master); s.start(); if (this.node) this.node.disconnect(); }
  }
  // ---------------------------------------------------------------- ajustes
  _g() { return this.mute || !this.enCarrera ? 0 : this.vol * (this.distK ?? 1); }   // el motor solo se oye en modo carrera/conduccion
  setCarrera(on) { this.enCarrera = !!on; if (this.master) this.master.gain.setTargetAtTime(this._g(), this.ctx.currentTime, 0.08); }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = this._g(); }
  setDistK(k) { this.distK = k; if (this.master) this.master.gain.setTargetAtTime(this._g(), this.ctx.currentTime, 0.05); }
  setMute(m) { this.mute = m; if (this.master) this.master.gain.value = this._g(); }
  setInterior(on) { this.interior = on ? 1 : 0; }
  _post(p) { if (this.mode === 'worklet' && this.node) this.node.port.postMessage({ p }); else if (this._dsp) { for (const k in p) this._dsp.p[k] = p[k]; } }
  // ---------------------------------------------------------------- efectos puntuales
  _env(g, t, a, d, v) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _sample(buf, vol = 1, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; const g = this.ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(this.master); s.start(); return s; }
  _burst(dur, type, f, q, vol, a = 0.004) { const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noiseBuf; const bq = c.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = q; const g = c.createGain(); this._env(g, t, a, dur, vol); s.connect(bq); bq.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + a + 0.05); }
  _tone(f0, f1, dur, vol, type = 'sine') { const c = this.ctx, t = c.currentTime, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur); const g = c.createGain(); this._env(g, t, 0.003, dur, vol); o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.05); }
  shift(up = true, hard = 0) { if (!this.ready) return; if (this.samples.shift) { this._sample(this.samples.shift, 0.8); return; } this._tone(up ? 70 : 85, 38, 0.14, 0.45 + 0.35 * hard); this._burst(0.05, 'bandpass', 900, 1.2, 0.10 + 0.1 * hard); if (this.engineKey === 'V8_LT1' && hard > 0.5) { this._burst(0.06, 'bandpass', 320, 0.9, 0.5, 0.002); } }
  blowoff() { if (!this.ready) return; this._post({ blow: 1 }); }
  knock() { if (!this.ready) return; this._post({ knock: 1 }); }
  click(v = 0.3) { if (this.ready) this._burst(0.02, 'highpass', 3500, 0.7, v, 0.001); }
  blinker(on) { if (!this.ready) return; this._tone(on ? 1900 : 1500, on ? 1700 : 1350, 0.03, 0.10, 'square'); }
  /** llave: clic + (opcional) muestra de arranque. cranking lo controla update() */
  keyTurn() { if (this.ready) { this._burst(0.03, 'bandpass', 1200, 2, 0.25, 0.001); this._tone(240, 160, 0.05, 0.2, 'triangle'); } }
  crankStart(info = {}) {
    const go = () => { this.crank = !info.weak; if (this.samples.start && !info.weak) this._sample(this.samples.start, 0.9); if (info.weak) this._weakCrank(); };
    if (this.ready) go(); else this.pending.push(go);
  }
  _weakCrank() { const c = this.ctx, t = c.currentTime; for (let i = 0; i < 5; i++) { const tt = t + i * 0.11; const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(90 - i * 8, tt); const g = c.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.18, tt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.09); o.connect(g); g.connect(this.sfx); o.start(tt); o.stop(tt + 0.1); } }
  stopCrank() { this.crank = false; }
  // ---------------------------------------------------------------- bucle por cuadro
  update(dt, extra = {}) {
    const A = this.A, v = A.vehicle; if (!v || !this.ctx) return; if (this.ctx.state === 'suspended' && this.ready) return;
    if (this.ready && this.engineKey !== v.engine.key) { this._buildEngine(v.engine.key); }
    if (!this.ready || !this.node) return;
    this._acc += dt; if (this._acc < 1 / 45) return; const step = this._acc; this._acc = 0;
    const E = v.engine, s = v.s, kmh = Math.abs(s.vx) * 3.6, thr = Math.max(0, Math.min(1, (A.inputs && A.inputs.throttle) || 0));
    const el = A.body && A.body.elec, powerOk = !(A.electricDead);
    const crank = this.crank || (extra.cranking === true);
    const rpm = crank && !E.running ? Math.max(E.rpm(), 190) : E.rpm();
    const load = E.running ? Math.max(0, Math.min(1, E.lastTorque / Math.max(1, E.torqueWOT(E.rpm())))) : 0;
    // petardeo/pop: motor V8 al soltar acelerador con rpm altas; blow-off en turbo al soltar con presion
    const lift = this.last.thr > 0.55 && thr < 0.12;
    if (lift && E.boostFrac > 0.35 && E.cfg.turbo) this.blowoff();
    if (this.last.gear !== null && v.trans.gearIdx !== this.last.gear && v.trans.mode === 'D') this.shift(v.trans.gearIdx > this.last.gear, thr);
    this.last.gear = v.trans.gearIdx; this.last.thr = thr;
    const pop = E.running && thr < 0.04 && rpm > 2800 && (E.cfg.cyl === 8 || (A.driveMode && A.driveMode.sport));
    this._post({ rpm, load: load * (0.35 + 0.65 * Math.max(thr, load)), boost: E.boostFrac, running: E.running ? 1 : 0, cut: E.fuelCut ? 1 : 0, cranking: crank ? 1 : 0, throttle: thr, interior: this.interior, vol: 0.9, pop: pop ? 1 : 0 });
    if (this.loopSrc) { this.loopSrc.playbackRate.value = Math.max(0.2, rpm / this.cfg.loopRpm); this.loopG.gain.value = E.running ? 0.35 + 0.65 * thr : 0; }
    // chirrido de llantas segun deslizamiento combinado
    const L = v.last, slip = Math.max(0, ...[0, 1, 2, 3].map((i) => Math.hypot((L.kappa[i] || 0) / 0.14, Math.tan(L.alpha[i] || 0) / 0.16))), mu = L.sg ? Math.max(...L.sg) : slip;
    const sq = Math.max(0, Math.min(1, (slip - 0.95) / 1.1)) * Math.min(1, kmh / 10), tcCut = (v.tcsF || 1) < 0.9 ? 0.3 : 0;
    const t = this.ctx.currentTime;
    this.sqG.gain.setTargetAtTime(this.mute ? 0 : sq * 0.30 * (1 - 0.5 * this.interior), t, 0.04); this.sqF.frequency.setTargetAtTime(1050 + 700 * Math.min(1, kmh / 120) + 350 * Math.sin(A.clockT * 33), t, 0.05);
    this.sqG2.gain.setTargetAtTime(sq * 0.10, t, 0.05); this.sqF2.frequency.setTargetAtTime(2300 + 500 * sq, t, 0.06);
    this.wG.gain.setTargetAtTime(Math.min(0.22, Math.pow(kmh / 200, 1.8) * 0.45) * (1 - 0.55 * this.interior), t, 0.1); this.wF.frequency.setTargetAtTime(350 + kmh * 7, t, 0.1);
    this.rG.gain.setTargetAtTime(Math.min(0.18, kmh / 400), t, 0.1);
    // direccionales
    const bl = A.body && A.body.blink; if (this.last.blink !== null && bl !== this.last.blink && A.body && (A.body.lights.turnL || A.body.lights.turnR || A.body.sw.hazard)) this.blinker(bl);
    this.last.blink = bl;
  }
}
