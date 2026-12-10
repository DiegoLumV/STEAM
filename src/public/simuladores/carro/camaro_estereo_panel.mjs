// =====================================================================================
// camaro_estereo_panel.mjs - Pestaña "Estereo" del panel derecho (junto a Cluster y DIC).
//   * Muestra la MISMA pantalla MyLink del tablero (tactil: haz clic en los iconos) y la lista COMPLETA de tus canciones.
//   * Controles: anterior / pausa / siguiente, volumen, mudo, graves y agudos, cargar canciones, releer carpeta musica/, borrar las guardadas.
//   * Todo funciona aunque no estes viendo el interior del auto. La musica la reproduce CarAudio (camaro_audio.mjs): solo TUS archivos.
// =====================================================================================
const SEMANTICA = { 'st-now': 'section', 'st-list': 'section', 'st-row': 'nav', 'st-empty': 'p' };   // sin <div>: cada clase usa su etiqueta semantica
const h = (t, a = {}, ...k) => { const e = document.createElement(t === 'div' ? (SEMANTICA[String((a && a.class) || '').split(' ')[0]] || 'section') : t); for (const [n, v] of Object.entries(a)) { if (n === 'class') e.className = v; else if (n.startsWith('on')) e.addEventListener(n.slice(2), v); else if (v !== null && v !== undefined) e.setAttribute(n, v); } k.flat().forEach((c) => e.append(c && c.nodeType ? c : document.createTextNode(String(c ?? '')))); return e; };

export function mountStereoPanel(A) {
  const host = document.getElementById('tab-estereo'); if (!host) return null;
  const IA = () => A.parts3d && A.parts3d.S && A.parts3d.S.interior, AU = () => { const i = IA(); return i && i.audio; }, UI = () => { const i = IA(); return i && i.screen; };
  host.innerHTML = '';
  const css = h('style', {}, `
    #tab-estereo .st-cv{width:100%;max-width:360px;aspect-ratio:5/3;border-radius:10px;border:1px solid #2a3342;background:#05080d;cursor:pointer;display:block}
    #tab-estereo .st-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:8px 0}
    #tab-estereo .st-row .btn{flex:0 0 auto}
    #tab-estereo .st-now{margin-top:8px;padding:8px 10px;border:1px solid #2a3342;border-radius:8px;background:#0d131c}
    #tab-estereo .st-now b{display:block;font-size:14px;color:#fff}#tab-estereo .st-now span{font-size:11px;color:#8fa3b8}
    #tab-estereo .st-list{max-height:220px;overflow:auto;border:1px solid #2a3342;border-radius:8px;background:#0b1017}
    #tab-estereo .st-list button{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #161d27;color:#c9d4e3;padding:7px 10px;font-size:12px;cursor:pointer}
    #tab-estereo .st-list button:hover{background:#151d29}#tab-estereo .st-list button.act{background:#3a2a0c;color:#ffb347;font-weight:700}
    #tab-estereo .st-empty{padding:12px;font-size:12px;color:#8fa3b8;line-height:1.5}
    #tab-estereo label{display:flex;justify-content:space-between;font-size:11px;color:#8fa3b8;margin-top:6px}#tab-estereo input[type=range]{width:100%}`);
  const cv = h('canvas', { class: 'st-cv', width: 800, height: 480, title: 'Pantalla MyLink: toca los iconos' }); const cx = cv.getContext('2d');
  const now = h('div', { class: 'st-now' }, h('b', { id: 'st-title' }, 'Estéreo'), h('span', { id: 'st-sub' }, ''));
  const list = h('div', { class: 'st-list', id: 'st-list' });
  const vol = h('input', { type: 'range', min: 0, max: 30, step: 1, value: 14 }), volL = h('span', {}, '14');
  const bass = h('input', { type: 'range', min: -8, max: 8, step: 1, value: 0 }), treb = h('input', { type: 'range', min: -8, max: 8, step: 1, value: 0 });
  const act = (fn) => () => { const a = AU(), u = UI(); if (!a || !u) return; a.unlock(); fn(a, u); u.dirty = true; refresh(true); };
  const bPrev = h('button', { class: 'btn', onclick: act((a, u) => u.seek(-1)) }, '⏮'), bPlay = h('button', { class: 'btn', onclick: act((a, u) => { u.s.playing = !u.s.playing; u._push(); }) }, '⏯'), bNext = h('button', { class: 'btn', onclick: act((a, u) => u.seek(1)) }, '⏭'), bMute = h('button', { class: 'btn', onclick: act((a, u) => u.toggleMute()) }, '🔇 Mudo');
  vol.addEventListener('input', act((a, u) => { u.s.vol = +vol.value; u.s.mute = false; u._push(); }));
  bass.addEventListener('input', act((a, u) => u.setEq(+bass.value, u.eq.treble))); treb.addEventListener('input', act((a, u) => u.setEq(u.eq.bass, +treb.value)));
  cv.addEventListener('click', (e) => { const u = UI(), a = AU(); if (!u) return; if (a) a.unlock(); const r = cv.getBoundingClientRect(); u.touch((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height); refresh(true); });
  host.append(css, cv, now, h('div', { class: 'st-row' }, bPrev, bPlay, bNext, bMute),
    h('div', { class: 'st-row' }, h('b', { style: 'font-size:12px;color:#c9d4e3' }, 'MIS CANCIONES')), list,
    h('div', { class: 'st-row' }, h('button', { class: 'btn', onclick: () => AU() && AU().openPicker() }, '📂 Cargar mis canciones'), h('button', { class: 'btn', onclick: () => AU() && AU().reload() }, '↻ Releer carpeta'), h('button', { class: 'btn', onclick: () => { if (AU() && confirm('¿Borrar las canciones guardadas en este navegador?')) AU().clearSaved(); } }, '🗑 Borrar guardadas')),
    h('label', {}, 'Volumen', volL), vol, h('label', {}, 'Graves'), bass, h('label', {}, 'Agudos'), treb,
    h('div', { class: 'st-empty' }, 'Solo suenan TUS archivos (mp3, wav, ogg, m4a): no hay música sintética. Se guardan en este navegador. También puedes copiarlos a la carpeta simulador/musica/ y pulsar “Releer carpeta”.'));
  let lastSig = '';
  function refresh(force) {
    const a = AU(), u = UI(); if (!a || !u) return;
    const T = a.tracks, sig = T.map((t) => t.name).join('|') + '#' + a.s.station + '#' + a.s.src + '#' + a.s.playing; const inf = a.info();
    document.getElementById('st-title').textContent = inf.title; document.getElementById('st-sub').textContent = inf.sub + (a.s.playing ? '' : '  ·  en pausa') + (a.error ? '  ·  ' + a.error : '');
    volL.textContent = a.s.mute ? 'MUDO' : String(u.s.vol); if (document.activeElement !== vol) vol.value = u.s.vol; bMute.textContent = u.s.mute ? '🔊 Quitar mudo' : '🔇 Mudo';
    if (sig !== lastSig || force) { lastSig = sig; list.innerHTML = ''; if (!T.length) list.append(h('div', { class: 'st-empty' }, 'Aún no hay canciones. Pulsa “Cargar mis canciones” y elige tus archivos.')); T.forEach((t, i) => list.append(h('button', { class: a.s.src === 'MUSICA' && a.s.station === i ? 'act' : '', onclick: act((aa, uu) => { aa.play(i); uu.s.src = 'MUSICA'; uu.s.station = i; uu.s.playing = true; uu._push && 0; }) }, `${i + 1}. ${t.name}`))); const c = list.querySelector('.act'); if (c) c.scrollIntoView({ block: 'nearest' }); }
    if (host.classList.contains('active')) { u.draw(cx); u.dirty = true; }   // espejo de la pantalla del tablero (se marca sucia para que el 3D tambien se redibuje)
  }
  const iv = setInterval(() => { if (host.classList.contains('active')) refresh(false); }, 140);
  document.querySelector('[data-tab="tab-estereo"]')?.addEventListener('click', () => setTimeout(() => refresh(true), 30));
  const a0 = AU(); if (a0) { const prevT = a0.onTracks, prevA = a0.onAdvance; a0.onTracks = (...x) => { prevT && prevT(...x); refresh(true); }; a0.onAdvance = (...x) => { prevA && prevA(...x); refresh(true); }; }
  refresh(true);
  return { refresh, dispose() { clearInterval(iv); } };
}
