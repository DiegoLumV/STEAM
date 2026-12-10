// =====================================================================================
// camaro_interior_ui.mjs - Pantallas dibujadas en canvas: MyLink 7" (tactil, con datos vivos) y tablero de instrumentos 3D.
// Sin dependencias del motor 3D: solo reciben un contexto 2D y el estado. El sistema de interior las pega como textura emisiva.
// =====================================================================================
const PI = Math.PI, TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pad2 = (n) => String(n).padStart(2, '0');
const FONT = 'Inter, "Segoe UI", Roboto, Arial, sans-serif';

function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function txt(c, s, x, y, size, color, align = 'left', weight = 600) { c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y); }

// ------------------------------------------------------------------ MyLink
export const DRIVE_MODES = ['NIEVE/HIELO', 'TOUR', 'SPORT', 'PISTA'];

export class MyLinkScreen {
  /** host: { body, vehicle, cluster, hud, driveMode, setDriveMode(i), toggleUnits(), units, time() } */
  constructor(host) {
    this.h = host; this.W = 800; this.H = 480; this.audio = host.audio || null;
    this.s = { page: 'home', vol: 14, mute: false, src: 'MUSICA', station: 0, playing: false, overlay: null, overlayT: 0, voiceT: 0, phoneT: 0, bright: 1 };
    this.zones = []; this.dirty = true; this.t = 0; this.eq = { bass: 0, treble: 0 }; this._push(); if (this.audio) { this.audio.onAdvance = (i) => { this.s.station = i; this.dirty = true; }; this.audio.onTracks = () => { this.dirty = true; }; }
  }
  /** envia el estado al motor de audio (volumen, mudo, fuente, emisora, reproduccion) */
  _push() { if (this.audio) this.audio.sync(this.s); }
  setEq(b, t) { this.eq.bass = clamp(b, -8, 8); this.eq.treble = clamp(t, -8, 8); if (this.audio) this.audio.setEq(this.eq.bass, this.eq.treble); this.dirty = true; }
  // ---- acciones fisicas (perilla de volumen / boton HOME / botones del volante)
  go(p) { this.s.page = p; this.dirty = true; }
  home() { this.go('home'); }
  volume(d) { this.s.vol = clamp(this.s.vol + d, 0, 30); this.s.mute = false; this._push(); this.flash('Volumen ' + this.s.vol, 1.4); }
  toggleMute() { this.s.mute = !this.s.mute; this._push(); this.flash(this.s.mute ? 'Silencio' : 'Volumen ' + this.s.vol, 1.2); }
  seek(d) { const n = this.audio ? this.audio.count(this.s.src) : 0; if (!n) { this.flash('Sin canciones: toca CARGAR', 1.6); return; } this.s.station = (this.s.station + d + n * 4) % n; this._push(); const i = this.audio.info(); this.flash(i.title + '  ' + i.sub, 1.6); }
  voice() { this.s.voiceT = 3.0; this.flash('Escuchando...  "Di un comando"', 3); }
  phone() { this.s.phoneT = this.s.phoneT > 0 ? 0 : 6; this.flash(this.s.phoneT > 0 ? 'Llamada entrante: Mama' : 'Llamada finalizada', 2); }
  source() { const o = ['MUSICA', 'AUX']; this.s.src = o[(o.indexOf(this.s.src) + 1) % o.length]; this.s.station = 0; this._push(); this.flash('Fuente: ' + this.s.src, 1.4); }
  flash(text, sec = 1.5) { this.s.overlay = text; this.s.overlayT = sec; this.dirty = true; }
  /** toque en coordenadas de textura (u,v en 0..1, v hacia arriba) */
  touch(u, v) {
    const x = u * this.W, y = (1 - v) * this.H;
    for (let i = this.zones.length - 1; i >= 0; i--) { const z = this.zones[i]; if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) { z.fn(); this.dirty = true; return true; } }
    return false;
  }
  update(dt) { this.t += dt; const s = this.s; if (s.overlayT > 0) { s.overlayT -= dt; if (s.overlayT <= 0) { s.overlay = null; this.dirty = true; } } if (s.voiceT > 0) s.voiceT -= dt; if (s.phoneT > 0) s.phoneT -= dt; }
  zone(x, y, w, h, fn) { this.zones.push({ x, y, w, h, fn }); }
  // ---- dibujo
  draw(c) {
    const { W, H } = this, s = this.s, h = this.h, hud = h.hud || {}, body = h.body, v = h.vehicle;
    this.zones.length = 0;
    const night = (body?.ambientLux ?? 20000) < 800;
    const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, night ? '#04060a' : '#0a0f16'); bg.addColorStop(1, night ? '#06090f' : '#111826');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    // barra superior
    c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(0, 0, W, 50);
    const titles = { home: 'INICIO', audio: 'AUDIO', clima: 'CLIMATIZACION', vehiculo: 'VEHICULO', ajustes: 'AJUSTES' };
    txt(c, titles[s.page], 20, 34, 24, '#9fc7ff', 'left', 700);
    const now = h.time ? h.time() : new Date(); txt(c, `${pad2(now.getHours())}:${pad2(now.getMinutes())}`, W / 2, 36, 30, '#ffffff', 'center', 700);
    txt(c, `${Math.round(v?.env?.ambientC ?? 25)}°C`, W - 150, 34, 22, '#c9d4e3', 'right'); txt(c, hud.gear ? String(hud.gear) : (body?.lever ?? 'P'), W - 20, 38, 30, '#ffb347', 'right', 800);
    if (s.page !== 'home') { rr(c, 14, H - 62, 120, 46, 10); c.fillStyle = '#1f2733'; c.fill(); txt(c, '< INICIO', 74, H - 31, 20, '#dce6f5', 'center', 700); this.zone(14, H - 62, 120, 46, () => this.go('home')); }
    c.save(); c.translate(0, 0);
    ({ home: () => this.pHome(c), audio: () => this.pAudio(c), clima: () => this.pClima(c), vehiculo: () => this.pVeh(c), ajustes: () => this.pSet(c) })[s.page]();
    c.restore();
    // superposiciones
    if (s.voiceT > 0) { c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(0, 50, W, H - 50); for (let i = 0; i < 24; i++) { const a = 14 + 40 * Math.abs(Math.sin(this.t * 6 + i * 0.7)); c.fillStyle = '#2f9bff'; c.fillRect(150 + i * 21, H / 2 - a / 2, 12, a); } txt(c, 'Escuchando...', W / 2, H / 2 + 100, 30, '#fff', 'center', 700); }
    if (s.phoneT > 0) { c.fillStyle = 'rgba(0,0,0,.82)'; c.fillRect(0, 50, W, H - 50); c.fillStyle = '#2ea043'; c.beginPath(); c.arc(W / 2, 190, 54, 0, TAU); c.fill(); txt(c, 'Mama', W / 2, 300, 44, '#fff', 'center', 700); txt(c, 'Llamada entrante', W / 2, 340, 24, '#c9d4e3', 'center'); rr(c, W / 2 - 120, 370, 100, 50, 25); c.fillStyle = '#2ea043'; c.fill(); rr(c, W / 2 + 20, 370, 100, 50, 25); c.fillStyle = '#da3633'; c.fill(); this.zone(W / 2 - 120, 370, 240, 50, () => { s.phoneT = 0; }); }
    if (s.overlay) { rr(c, W / 2 - 250, 70, 500, 56, 14); c.fillStyle = 'rgba(14,18,26,.94)'; c.fill(); c.strokeStyle = '#2f9bff'; c.lineWidth = 2; c.stroke(); txt(c, s.overlay, W / 2, 106, 24, '#fff', 'center', 700); }
    if (s.mute) { txt(c, 'MUTE', W - 20, H - 20, 18, '#ff6b6b', 'right', 800); }
    if (night) { c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, W, H); }
    this.dirty = false;
  }
  tile(c, x, y, w, h, label, icon, onClick, active = false) {
    rr(c, x, y, w, h, 16); c.fillStyle = active ? '#1d3a5e' : '#1b2029'; c.fill(); c.strokeStyle = active ? '#2f9bff' : '#2a3342'; c.lineWidth = 2; c.stroke();
    c.save(); c.translate(x + w / 2, y + h / 2 - 14); c.strokeStyle = '#8fc4ff'; c.fillStyle = '#8fc4ff'; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; icon(c); c.restore();
    txt(c, label, x + w / 2, y + h - 22, 22, '#e6edf7', 'center', 700); if (onClick) this.zone(x, y, w, h, onClick);
  }
  btn(c, x, y, w, h, label, fn, on = false, size = 24) {
    rr(c, x, y, w, h, 12); c.fillStyle = on ? '#1d6fd1' : '#222b38'; c.fill(); c.strokeStyle = on ? '#6fb4ff' : '#344156'; c.lineWidth = 2; c.stroke(); txt(c, label, x + w / 2, y + h / 2 + size * 0.34, size, '#fff', 'center', 700); if (fn) this.zone(x, y, w, h, fn);
  }
  pHome(c) {
    const ic = {
      audio: (c) => { c.beginPath(); c.arc(-14, 22, 11, 0, TAU); c.moveTo(-3, 22); c.lineTo(-3, -34); c.lineTo(24, -26); c.stroke(); },
      clima: (c) => { for (let i = 0; i < 4; i++) { c.save(); c.rotate(i * PI / 2); c.beginPath(); c.ellipse(0, -20, 11, 22, 0, 0, TAU); c.stroke(); c.restore(); } },
      veh: (c) => { c.beginPath(); c.moveTo(-44, 10); c.lineTo(-38, -8); c.lineTo(-18, -24); c.lineTo(16, -24); c.lineTo(38, -6); c.lineTo(46, 10); c.closePath(); c.stroke(); c.beginPath(); c.arc(-26, 14, 9, 0, TAU); c.arc(26, 14, 9, 0, TAU); c.stroke(); },
      phone: (c) => { c.beginPath(); c.moveTo(-26, -22); c.quadraticCurveTo(-34, -40, -16, -34); c.lineTo(-8, -18); c.quadraticCurveTo(-14, -10, -2, 6); c.quadraticCurveTo(12, 18, 18, 12); c.lineTo(34, 20); c.quadraticCurveTo(38, 38, 20, 34); c.quadraticCurveTo(-22, 24, -26, -22); c.stroke(); },
      nav: (c) => { c.beginPath(); c.moveTo(0, -38); c.lineTo(26, 30); c.lineTo(0, 16); c.lineTo(-26, 30); c.closePath(); c.stroke(); },
      set: (c) => { c.beginPath(); for (let i = 0; i < 16; i++) { const a = i * TAU / 16, r = i % 2 ? 26 : 34; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.stroke(); c.beginPath(); c.arc(0, 0, 10, 0, TAU); c.stroke(); },
    };
    const T = [['AUDIO', ic.audio, () => this.go('audio')], ['CLIMA', ic.clima, () => this.go('clima')], ['VEHICULO', ic.veh, () => this.go('vehiculo')], ['TELEFONO', ic.phone, () => this.phone()], ['NAVEGACION', ic.nav, () => this.flash('Navegacion no disponible sin senal GPS', 2)], ['AJUSTES', ic.set, () => this.go('ajustes')]];
    T.forEach((t, i) => this.tile(c, 24 + (i % 3) * 256, 70 + Math.floor(i / 3) * 190, 240, 172, t[0], t[1], t[2]));
  }
  pAudio(c) {
    const s = this.s, au = this.audio, inf = au ? au.info() : { title: 'Sin audio', sub: '', live: false };
    const g = c.createLinearGradient(30, 80, 250, 300); g.addColorStop(0, '#ff7a18'); g.addColorStop(1, '#2f3bff'); rr(c, 30, 80, 230, 230, 18); c.fillStyle = g; c.fill();
    txt(c, s.src === 'MUSICA' ? '♪' : s.src, 145, 215, s.src === 'MUSICA' ? 120 : 64, 'rgba(255,255,255,.85)', 'center', 800);
    const cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
    txt(c, cut(inf.title, 17), 290, 120, 38, '#fff', 'left', 800); txt(c, cut(inf.sub, 30), 290, 160, 24, '#9fc7ff', 'left'); txt(c, !s.playing ? 'En pausa' : s.mute ? 'Silencio' : inf.live ? 'Reproduciendo' : 'Sin audio', 290, 194, 20, '#7f8da3', 'left');
    const sp = au && au.running && s.playing && !s.mute && au.power ? au.spectrum(26) : null;
    for (let i = 0; i < 26; i++) { const a = sp ? 4 + (sp[i] / 255) * 30 : 4; c.fillStyle = `hsl(${210 + i * 3},90%,60%)`; c.fillRect(290 + i * 19, 238 - a, 12, a); }
    if (au && au.tracks.length) { const n = au.tracks.length, cur = s.station % n; [-1, 0, 1].forEach((k, r) => { const idx = (cur + k + n * 4) % n; if (n === 1 && k !== 0) return; if (n === 2 && k === -1) return; const y = 262 + r * 22; txt(c, `${idx + 1}. ${cut(au.tracks[idx].name, 34)}`, 292, y + 14, k === 0 ? 20 : 17, k === 0 ? '#ffffff' : '#7f8da3', 'left', k === 0 ? 700 : 400); this.zone(290, y, 340, 22, () => { s.station = idx; s.src = 'MUSICA'; s.playing = true; this._push(); }); }); const pr = au.progress; c.fillStyle = '#222b38'; c.fillRect(290, 322, 330, 4); c.fillStyle = '#ff7a18'; c.fillRect(290, 322, 330 * pr, 4); }
    this.btn(c, 640, 70, 140, 44, 'CARGAR', () => au && au.openPicker(), false, 20);
    this.btn(c, 300, 330, 90, 56, '|<', () => this.seek(-1), false, 26); this.btn(c, 400, 330, 120, 56, s.playing ? 'II' : '>', () => { s.playing = !s.playing; this._push(); }, s.playing, 28); this.btn(c, 530, 330, 90, 56, '>|', () => this.seek(1), false, 26);
    this.btn(c, 640, 330, 70, 56, '-', () => this.volume(-1), false, 32); this.btn(c, 720, 330, 70, 56, '+', () => this.volume(1), false, 32);
    c.fillStyle = '#222b38'; rr(c, 300, 410, 490, 14, 7); c.fill(); c.fillStyle = s.mute ? '#6b3a3a' : '#2f9bff'; rr(c, 300, 410, 490 * s.vol / 30, 14, 7); c.fill(); txt(c, 'Vol ' + s.vol + (s.mute ? '  (mudo)' : ''), 300, 402, 18, '#9fb0c9');
    [['MUSICA', 'MI MUSICA'], ['AUX', 'AUX']].forEach(([m, lb], i) => this.btn(c, 30 + (i % 2) * 120, 330 + Math.floor(i / 2) * 64, 110, 54, lb, () => { s.src = m; this._push(); this.flash(lb, 1.2); }, s.src === m, m === 'MUSICA' ? 15 : 22));
  }
  pClima(c) {
    const hv = this.h.body?.hvac; if (!hv) return; const v = this.h.vehicle;
    txt(c, `${hv.setpointC.toFixed(1)}`, 230, 210, 110, '#ffb347', 'center', 800); txt(c, '°C  AJUSTE', 230, 248, 22, '#9fb0c9', 'center');
    this.btn(c, 60, 270, 120, 70, '-', () => { hv.setpointC = clamp(hv.setpointC - 0.5, 16, 30); }, false, 40); this.btn(c, 280, 270, 120, 70, '+', () => { hv.setpointC = clamp(hv.setpointC + 0.5, 16, 30); }, false, 40);
    txt(c, 'VENTILADOR', 590, 100, 22, '#9fb0c9', 'center');
    for (let i = 0; i < 8; i++) { const hh = 24 + i * 12, x = 440 + i * 42, on = i <= hv.fan && hv.fan > 0 || (i === 0 && hv.fan === 0); c.fillStyle = (i > 0 && i <= hv.fan) ? '#2f9bff' : '#232c3a'; rr(c, x, 190 - hh, 32, hh, 5); c.fill(); this.zone(x - 4, 90, 40, 120, () => { hv.fan = i; document.querySelectorAll?.('.fan-step').forEach((b) => b.classList.toggle('active', parseInt(b.getAttribute('data-fan'), 10) === i)); }); txt(c, String(i), x + 16, 214, 16, '#7f8da3', 'center'); }
    this.btn(c, 440, 250, 160, 66, hv.ac ? 'A/C  ON' : 'A/C  OFF', () => { const b = document.getElementById?.('btn-ac-toggle'); if (b) b.click(); else hv.ac = !hv.ac; }, hv.ac, 24);
    this.btn(c, 620, 250, 160, 66, hv.recirc ? 'RECIRC ON' : 'RECIRC OFF', () => { hv.recirc = !hv.recirc; }, hv.recirc, 22);
    txt(c, `Cabina ${hv.cabinC.toFixed(1)}°C   Exterior ${Math.round(v?.env?.ambientC ?? 25)}°C`, 440, 360, 22, '#c9d4e3', 'left'); txt(c, `Compresor ${hv.compressorOn ? 'ENCENDIDO' : 'apagado'}   Carga ${Math.round(hv.mechanicalLoad_W)} W`, 440, 394, 20, hv.compressorOn ? '#7ee787' : '#7f8da3', 'left');
  }
  pVeh(c) {
    const h = this.h, hud = h.hud || {}, v = h.vehicle, f = (n, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : '--');
    const cells = [['VELOCIDAD', `${f(hud.speed)} ${hud.speedUnit || 'km/h'}`], ['RPM', f(hud.rpm)], ['MARCHA', String(hud.gear ?? '-')], ['COMBUSTIBLE', `${f(hud.fuelLiters, 1)} L  (${f((hud.fuelFrac ?? 0) * 100)}%)`], ['AUTONOMIA', `${f(hud.range_km)} km`], ['REFRIG.', `${f(hud.coolantC)} °C`], ['PRESION ACEITE', `${f(hud.oilPressure_kPa)} kPa`], ['TURBO', `${f(hud.boost_kPa)} kPa`], ['BATERIA', `${f(hud.voltage, 1)} V`], ['ODOMETRO', `${f(hud.odo_km, 1)} km`], ['VIAJE A', `${f(hud.tripA_km, 1)} km`], ['VIDA ACEITE', `${f(hud.oilLife_pct)} %`]];
    cells.forEach((q, i) => { const x = 24 + (i % 3) * 256, y = 66 + Math.floor(i / 3) * 70; rr(c, x, y, 244, 62, 10); c.fillStyle = '#171d27'; c.fill(); txt(c, q[0], x + 12, y + 22, 15, '#7f8da3'); txt(c, q[1], x + 12, y + 50, 24, '#fff', 'left', 700); });
    const tp = v?.telemetry ? v.telemetry().tirePressure_kPa : null;
    if (tp) tp.forEach((p, i) => { const x = 330 + (i % 2) * 150, y = 358 + Math.floor(i / 2) * 50; txt(c, ['DI', 'DD', 'TI', 'TD'][i] + ' ' + p.toFixed(0) + ' kPa', x, y + 30, 22, p < 180 ? '#ff6b6b' : '#7ee787', 'left', 700); });
  }
  pSet(c) {
    const h = this.h;
    txt(c, 'Unidades', 40, 100, 22, '#9fb0c9'); this.btn(c, 40, 114, 160, 56, h.units === 'mph' ? 'mph' : 'km/h', () => h.toggleUnits(), true, 24);
    txt(c, 'Modo de manejo', 40, 214, 22, '#9fb0c9'); DRIVE_MODES.forEach((m, i) => this.btn(c, 40 + i * 180, 228, 168, 60, m, () => h.setDriveMode(i), h.driveMode === i, 20));
    txt(c, 'Ecualizador', 600, 100, 22, '#9fb0c9'); [['Graves', 'bass', 130], ['Agudos', 'treble', 196]].forEach(([n, k, y]) => { txt(c, n + '  ' + (this.eq[k] > 0 ? '+' : '') + this.eq[k] + ' dB', 600, y, 18, '#c9d4e3'); this.btn(c, 600, y + 6, 70, 40, '-', () => this.setEq(k === 'bass' ? this.eq.bass - 1 : this.eq.bass, k === 'treble' ? this.eq.treble - 1 : this.eq.treble), false, 26); this.btn(c, 690, y + 6, 70, 40, '+', () => this.setEq(k === 'bass' ? this.eq.bass + 1 : this.eq.bass, k === 'treble' ? this.eq.treble + 1 : this.eq.treble), false, 26); });
    txt(c, 'Viaje', 40, 330, 22, '#9fb0c9'); this.btn(c, 40, 344, 220, 56, 'Reiniciar viaje A', () => { h.cluster?.resetTrip?.('A'); this.flash('Viaje A reiniciado', 1.4); }, false, 20); this.btn(c, 280, 344, 260, 56, 'Reiniciar promedio', () => { h.cluster?.resetAverage?.(); this.flash('Promedio reiniciado', 1.4); }, false, 20);
  }
}

// ------------------------------------------------------------------ tablero de instrumentos
const LAMP_TXT = { engine_oil_pressure: 'OIL', coolant_hot: 'TEMP', battery: 'BAT', brake: 'BRK', check_engine: 'ENG', stabilitrak: 'ESC', tpms: 'TPMS', low_fuel: 'FUEL', door_ajar: 'DOOR', hood_ajar: 'HOOD', trunk_ajar: 'TRNK', high_beam: 'HI', low_beam: 'LO', turn_left: '<', turn_right: '>' };
const LAMP_COL = { red: '#ff3b30', amber: '#ffb000', green: '#34d058', blue: '#3b82ff' };
function gaugeFace(c, cx, cy, R, label) {
  const g = c.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.05); g.addColorStop(0, '#0b1018'); g.addColorStop(0.8, '#05080d'); g.addColorStop(1, '#10233f');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R * 1.04, 0, TAU); c.fill(); c.strokeStyle = '#1e3a63'; c.lineWidth = 3; c.stroke();
}
function needle(c, cx, cy, ang, len, col = '#ff5a2a') { c.save(); c.translate(cx, cy); c.rotate(ang); c.shadowColor = col; c.shadowBlur = 12; c.strokeStyle = col; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-len * 0.14, 0); c.lineTo(len, 0); c.stroke(); c.restore(); c.fillStyle = '#d7dde6'; c.beginPath(); c.arc(cx, cy, 11, 0, TAU); c.fill(); c.fillStyle = '#10151d'; c.beginPath(); c.arc(cx, cy, 6, 0, TAU); c.fill(); }
export function drawCluster(c, W, H, hud, st = {}) {
  const t = st.t ?? 0, blink = Math.floor(t * 3) % 2 === 0;
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#05070b'); bg.addColorStop(1, '#0a0f17'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
  const mph = hud.speedUnit === 'mph', vmax = mph ? 160 : 260, step = mph ? 20 : 20, a0 = 0.75 * PI, sweep = 1.5 * PI;
  // velocimetro
  const sx = 190, sy = 170, R = 128; gaugeFace(c, sx, sy, R);
  for (let v = 0; v <= vmax; v += step / 2) { const a = a0 + (v / vmax) * sweep, major = v % step === 0, r1 = R - (major ? 22 : 12), r2 = R - 4; c.strokeStyle = major ? '#e8eef7' : '#6b7a90'; c.lineWidth = major ? 3 : 1.5; c.beginPath(); c.moveTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1); c.lineTo(sx + Math.cos(a) * r2, sy + Math.sin(a) * r2); c.stroke(); if (major) txt(c, String(v), sx + Math.cos(a) * (R - 42), sy + Math.sin(a) * (R - 42) + 6, 16, '#cfd8e6', 'center', 700); }
  txt(c, hud.speedUnit || 'km/h', sx, sy + 70, 16, '#7f8da3', 'center'); txt(c, String(Math.round(hud.speed ?? 0)), sx, sy + 46, 30, '#fff', 'center', 800);
  needle(c, sx, sy, a0 + clamp((hud.speed ?? 0) / vmax, 0, 1) * sweep, R - 14);
  // tacometro
  const tx = W - 190, ty = 170; gaugeFace(c, tx, ty, R); const red = (hud.redlineRpm ?? 6500) / 1000, rmax = 8;
  c.strokeStyle = '#ff2d2d'; c.lineWidth = 8; c.beginPath(); c.arc(tx, ty, R - 8, a0 + (red / rmax) * sweep, a0 + sweep); c.stroke();
  for (let v = 0; v <= rmax; v += 0.5) { const a = a0 + (v / rmax) * sweep, major = Number.isInteger(v), r1 = R - (major ? 22 : 12), r2 = R - 4; c.strokeStyle = v >= red ? '#ff5a5a' : (major ? '#e8eef7' : '#6b7a90'); c.lineWidth = major ? 3 : 1.5; c.beginPath(); c.moveTo(tx + Math.cos(a) * r1, ty + Math.sin(a) * r1); c.lineTo(tx + Math.cos(a) * r2, ty + Math.sin(a) * r2); c.stroke(); if (major) txt(c, String(v), tx + Math.cos(a) * (R - 42), ty + Math.sin(a) * (R - 42) + 6, 18, v >= red ? '#ff7a7a' : '#cfd8e6', 'center', 700); }
  txt(c, 'x1000 RPM', tx, ty + 70, 15, '#7f8da3', 'center'); txt(c, String(Math.round((hud.rpm ?? 0) / 10) * 10), tx, ty + 46, 24, hud.tachWarning && blink ? '#ff5a5a' : '#fff', 'center', 800);
  needle(c, tx, ty, a0 + clamp((hud.rpm ?? 0) / 1000 / rmax, 0, 1) * sweep, R - 14);
  // pantalla central (DIC)
  const dx = 350, dy = 36, dw = W - 700, dh = 254; rr(c, dx, dy, dw, dh, 18); c.fillStyle = '#0c1522'; c.fill(); c.strokeStyle = '#1e3a63'; c.lineWidth = 2; c.stroke();
  txt(c, String(hud.gear ?? 'P'), dx + dw / 2, dy + 96, 86, '#ffb347', 'center', 800);
  const bar = (x, y, w, f, col, lab) => { c.fillStyle = '#1a2433'; rr(c, x, y, w, 12, 6); c.fill(); c.fillStyle = col; rr(c, x, y, Math.max(8, w * clamp(f, 0, 1)), 12, 6); c.fill(); txt(c, lab, x, y - 5, 13, '#7f8da3'); };
  bar(dx + 24, dy + 134, dw - 48, hud.fuelFrac ?? 0, (hud.fuelFrac ?? 1) < 0.12 ? '#ffb000' : '#34d058', `COMBUSTIBLE ${Number.isFinite(hud.fuelLiters) ? hud.fuelLiters.toFixed(1) : '--'} L`);
  bar(dx + 24, dy + 170, dw - 48, hud.coolantNeedle ?? 0, (hud.coolantNeedle ?? 0) > 0.7 ? '#ff3b30' : '#3b82ff', `REFRIGERANTE ${Number.isFinite(hud.coolantC) ? hud.coolantC.toFixed(0) : '--'} °C`);
  txt(c, `${Number.isFinite(hud.odo_km) ? hud.odo_km.toFixed(1) : '--'} km`, dx + 24, dy + 214, 18, '#c9d4e3', 'left', 700); txt(c, `A ${Number.isFinite(hud.tripA_km) ? hud.tripA_km.toFixed(1) : '--'} km`, dx + dw - 24, dy + 214, 18, '#c9d4e3', 'right', 700);
  const fuel = hud.instFuel; if (fuel) txt(c, `${Number.isFinite(fuel.value) ? fuel.value.toFixed(1) : '--'} ${fuel.unit}`, dx + dw / 2, dy + 242, 15, '#7f8da3', 'center');
  const msg = (hud.messages || [])[Math.floor(t / 2.5) % Math.max(1, (hud.messages || []).length)]; if (msg) { rr(c, dx + 10, dy + 6, dw - 20, 30, 8); c.fillStyle = 'rgba(255,176,0,.18)'; c.fill(); txt(c, msg, dx + dw / 2, dy + 28, 16, '#ffb000', 'center', 700); }
  // luces testigo
  const lamps = (hud.lamps || []).filter((l) => l.on && (!l.flash || blink)); lamps.slice(0, 12).forEach((l, i) => { const x = 372 + i * 40, y = 6; rr(c, x, y, 36, 22, 5); c.fillStyle = LAMP_COL[l.color] || '#fff'; c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1; txt(c, LAMP_TXT[l.id] || l.id.slice(0, 3).toUpperCase(), x + 18, y + 16, 12, '#0a0a0a', 'center', 800); });
}
