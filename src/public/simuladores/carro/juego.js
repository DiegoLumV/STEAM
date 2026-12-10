/* =====================================================================
   Carro desde Cero — Misiones STEAM (modo juego)
   5 misiones en orden S·T·E·A·M: S (motor 4 tiempos + inyectores), T (circuito), E (armar), A (diseno), M (frenado)
   Regla de diseno: NO se dan respuestas. El jugador observa, prueba y
   recibe la explicacion DESPUES de equivocarse. Las pistas cuestan estrellas.
   ===================================================================== */
'use strict';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'camaro_juego_v1';

// ---------------------------------------------------------------- progreso
const Save = {
  data: { stars: {}, brains: {}, name: '', diff: 'facil', best: {}, ach: {}, mute: false },
  load() { try { Object.assign(this.data, JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch (e) { /* json corrupto: se ignora */ } },
  store() { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); },
};
Save.load();

const MODULES = [   // v7.8: en el orden de la palabra S·T·E·A·M (antes I·C·T·M·A); el id interno no cambia para conservar el avance
  { id: 'C', letra: 'S', area: 'Ciencia', color: 'var(--C)', title: 'Despierta el motor', desc: 'Un motor de 4 tiempos no arranca solo. Mira las válvulas y el pistón y adivina qué está pasando adentro.' },
  { id: 'T', letra: 'T', area: 'Tecnología', color: 'var(--T)', title: 'Enciende los faros', desc: 'Arma el circuito eléctrico de los faros. Si eliges mal el fusible… algo se va a quemar.' },
  { id: 'I', letra: 'E', area: 'Ingeniería', color: 'var(--I)', title: 'Arma tu Camaro', desc: 'Las piezas están regadas en el taller. ¿Dónde va cada una y en qué orden? Hay que pensar como en la línea de ensamble.' },
  { id: 'A', letra: 'A', area: 'Arte', color: 'var(--A)', title: 'Taller de diseño', desc: 'Los clientes piden combinaciones de color muy específicas. Usa la rueda de color y deja tu Camaro único.' },
  { id: 'M', letra: 'M', area: 'Matemáticas', color: 'var(--M)', title: 'Frena a tiempo', desc: '¿Dónde pisar el freno para detenerte justo antes del cono? Prueba, anota y descubre el patrón.' },
];

// En cada mision se aplican las 5 letras, no solo una
const STEAM_MAP = {
  I: { S: 'Fuerzas al apretar tuercas', T: 'Herramienta y orden de ensamble', E: 'Secuencia de fábrica', A: 'Forma y lugar de cada pieza', M: 'Patrón de estrella (geometría)' },
  C: { S: 'Combustión y gases', T: 'Válvulas y bujía', E: 'Pistón, biela y cigüeñal', A: 'Ritmo del motor', M: 'rpm y explosiones por minuto' },
  T: { S: 'Electricidad y calor', T: 'Fusible, interruptor y faros', E: 'Diseño del circuito', A: 'Brillo y luz', M: 'P = V × I' },
  M: { S: 'Fricción del piso', T: 'Frenos y ABS', E: 'Seguridad vial', A: 'Marcas en la pista', M: 'd = v² ÷ (2μg)' },
  A: { S: 'Luz y reflejo', T: 'Pintura y polarizado', E: 'Alerón y aerodinámica', A: 'Rueda de color y composición', M: 'Ángulos 30°, 120° y 180°; tercios' },
};
const BRIEF = {
  I: '¡Bienvenido al taller! Un camión tiró todas las piezas del Camaro por el piso 😅. Tú eres el ingeniero: tócalas y colócalas en su lugar. Ojo: en una fábrica <b>el orden importa</b>. Yo no te voy a decir cuál… tú averígualo.',
  C: 'Este motor está dormido 😴. Adentro, el pistón hace 4 cosas una y otra vez. Míralo con atención: las válvulas, la chispa, hacia dónde se mueve… y dime qué hace en cada momento. ¡Si fallas mucho, se apaga! Al final hay una ronda rápida de <b>inyectores</b> 💉: yo te aviso cuándo, tú sé rapidísimo.',
  T: 'El cliente quiere sus faros funcionando para esta noche 🌙. Tienes piezas buenas… y algunas que no sirven para esto. Y cuidado con el fusible: si eliges mal, ¡algo se quema!',
  M: 'Bienvenido a la pista de pruebas 🏁. Tienes que frenar y quedar justo antes del cono. No te doy fórmulas: prueba, mira tu bitácora y descubre el truco. Cada ronda es más difícil.',
  A: 'Hoy eres diseñador 🎨. Tienes clientes muy exigentes que hablan raro: "complementario", "análogo"… La rueda de color es tu mejor amiga. ¡Y no olvides tomar la foto al final!',
};

// Preguntas "Cuestiónate" (se hacen al terminar cada mision; la explicacion llega despues de responder)
const QUESTIONS = {
  I: { q: '¿Por qué las tuercas de una rueda se aprietan en forma de estrella y no en círculo?',
       o: ['Porque es más rápido', 'Porque reparte la fuerza parejo y el rin queda centrado', 'Para no perder ninguna tuerca'], a: 1,
       e: 'Si aprietas en círculo, el rin se va jalando hacia un lado y queda chueco: vibra y desgasta el freno. En estrella la fuerza se reparte en lados opuestos.' },
  C: { q: 'Un cilindro gira a 3000 rpm (vueltas por minuto). ¿Cuántas explosiones tiene en un minuto?',
       o: ['3000', '6000', '1500', '750'], a: 2,
       e: 'Los 4 tiempos ocupan 2 vueltas del cigüeñal y solo uno es explosión: 3000 ÷ 2 = 1500 explosiones por minuto.' },
  T: { q: 'Agregas 2 faros de niebla de 55 W al mismo circuito (ahora son 4 × 55 W a 12 V). ¿Qué pasa con el fusible de 15 A?',
       o: ['Nada, aguanta', 'Se funde: 220 W ÷ 12 V ≈ 18 A, más de 15 A', 'Los faros alumbran menos pero no pasa nada'], a: 1,
       e: 'Corriente = Potencia ÷ Voltaje. 4 × 55 = 220 W; 220 ÷ 12 ≈ 18.3 A. El fusible de 15 A se funde: se necesita otro circuito o un relevador.' },
  M: { q: 'Si manejas al DOBLE de velocidad, ¿cuánto más distancia necesitas para frenar?',
       o: ['El doble', 'El triple', 'Cuatro veces más', 'Lo mismo'], a: 2,
       e: 'La distancia de frenado depende de la velocidad AL CUADRADO (d = v² ÷ 2μg). 2² = 4. Lo viste en tu bitácora: 50 km/h ≈ 12 m, 100 km/h ≈ 49 m.' },
  A: { q: '¿Por qué un alerón ayuda en las curvas rápidas, pero hace que el auto gaste más gasolina?',
       o: ['Porque pesa mucho', 'Empuja el auto contra el piso (más agarre) pero aumenta la resistencia del aire', 'Porque calienta el motor'], a: 1,
       e: 'El alerón desvía aire hacia arriba y, por reacción, empuja el auto hacia abajo (carga aerodinámica). Pero ese aire desviado también frena: más arrastre = más gasolina. Diseñar es elegir entre ventajas.' },
};

// ---------------------------------------------------------------- utilidades UI
let toastTimer = 0;
let mechTimer = 0;
const FACES = { ok: ['😄', '🤩', '😎', '👍'], bad: ['😬', '🤔', '😵', '🙈'], info: ['👨‍🔧', '🧐', '😉'] };
function say(msg, kind = 'info', ms = 4500) {
  const f = FACES[kind] || FACES.info;
  $('mech-face').textContent = f[Math.floor(Math.random() * f.length)];
  $('mech-text').innerHTML = msg; $('mech-bubble').className = 'bubble ' + kind;
  $('mech').classList.add('on');
  clearTimeout(mechTimer); mechTimer = setTimeout(() => { $('mech').classList.remove('on'); }, ms);
}
function toast(msg, kind = 'info', ms = 3200) {
  if (typeof Run !== 'undefined' && Run.mod) return say(msg, kind, Math.max(ms, 3500));
  const t = $('toast');
  t.className = 'on ' + kind; t.innerHTML = msg;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', ms);
}
function modal(html) { $('modal-box').innerHTML = html; $('modal').classList.add('on'); }
function closeModal() { $('modal').classList.remove('on'); }

let AC = null;
function beep(freq = 660, dur = 0.08, type = 'sine', vol = 0.15) {
  if (Save.data.mute) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  } catch (e) { /* sin audio */ }
}
const sfx = { ok: () => { beep(660); setTimeout(() => beep(990), 80); }, bad: () => beep(140, 0.25, 'sawtooth', 0.12), click: () => beep(420, 0.04, 'square', 0.06),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.15), i * 120)) };

// ---------------------------------------------------------------- estado de la mision
const Run = { mod: null, err: 0, hints: 0, cleanup: null, score: 0, combo: 0, maxCombo: 0, consec: 0, t0: 0, timer: 0, freeHint: false };
const easy = () => Save.data.diff !== 'reto';
function hudScore() {
  $('hud-score').textContent = Run.score;
  $('hud-combo').textContent = Run.combo >= 2 ? `🔥 x${Run.combo}` : '';
  $('hud-combo').style.display = Run.combo >= 2 ? '' : 'none';
}
function popText(txt, color) {
  const d = document.createElement('div'); d.className = 'pop'; d.textContent = txt;
  d.style.left = '50%'; d.style.top = '90px'; if (color) d.style.color = color;
  document.body.appendChild(d); setTimeout(() => d.remove(), 1000);
}
function addGood(pts) {
  Run.combo++; Run.consec = 0; Run.maxCombo = Math.max(Run.maxCombo, Run.combo);
  const gain = Math.round(pts * (1 + 0.1 * (Run.combo - 1)));
  Run.score += gain; popText('+' + gain); hudScore();
  if (Run.combo === 5 || Run.combo === 10) say(Run.combo === 5 ? '¡Racha de 5! Vas que vuelas 🔥' : '¡¡RACHA DE 10!! Eres una máquina 🏎️', 'ok', 2500);
}
function addErr() {
  Run.err++; Run.combo = 0; Run.consec++; Run.score = Math.max(0, Run.score - 25);
  $('hud-err').textContent = Run.err; sfx.bad(); popText('−25', 'var(--bad)'); hudScore();
  if (Run.consec === 3) {
    Run.consec = 0; Run.freeHint = true;
    const M = ({ I: ModI, C: ModC, T: ModT, M: ModM, A: ModA })[Run.mod];
    setTimeout(() => { if (Run.mod && M && M.hint) { say('¿Atorado? Tranquilo, a todos nos pasa. Esta pista va por mi cuenta 😉', 'info', 2500); setTimeout(() => { if (Run.mod) M.hint(); }, 2600); } }, 1800);
  }
}
function useHint() {
  if (Run.freeHint) { Run.freeHint = false; return; }
  Run.hints++; $('hud-hints').textContent = Run.hints;
}
function starsFrom(err, okErr, midErr) {
  if (easy()) { okErr += 2; midErr += 4; }
  let s = err <= okErr ? 3 : err <= midErr ? 2 : 1;
  return Math.max(1, s - Run.hints);
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
}

function unlocked(id) {
  const i = MODULES.findIndex(m => m.id === id);
  return Save.data.teacher || i === 0 || !!Save.data.stars[MODULES[i - 1].id];
}
function startModule(id) {
  if (!unlocked(id)) { sfx.bad(); return toast('🔒 Primero completa la misión anterior para desbloquear esta.', 'bad'); }
  const m = MODULES.find(x => x.id === id);
  modal(`<div style="display:flex;gap:14px;align-items:flex-start"><div style="font-size:64px">👨‍🔧</div>
    <div><div style="font-size:12px;color:var(--acc);font-weight:800;letter-spacing:1px">MISIÓN ${MODULES.indexOf(m) + 1} · ${m.letra} · ${m.area.toUpperCase()}</div>
    <h2>${m.title}</h2><div class="explain" style="font-size:15px;color:var(--txt)">${BRIEF[id]}</div></div></div>
    <div class="explain">⭐ Menos errores = más estrellas · 💡 cada pista cuesta 1⭐ · 🔥 encadena aciertos para multiplicar puntos · ⏱ termina rápido para bonus</div>
    <button class="primary" id="go-mission" style="font-size:18px">¡Vamos! 🚀</button>`);
  sfx.click();
  $('go-mission').onclick = () => { closeModal(); launchModule(id); };
}
function launchModule(id) {
  const m = MODULES.find(x => x.id === id);
  Run.mod = id; Run.err = 0; Run.hints = 0; Run.score = 0; Run.combo = 0; Run.maxCombo = 0; Run.consec = 0; Run.freeHint = false;
  Run.t0 = performance.now(); clearInterval(Run.timer); $('hud-time').textContent = '0:00';
  Run.timer = setInterval(() => { const s = Math.floor((performance.now() - Run.t0) / 1000); $('hud-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
  hudScore(); Music.start();
  $('hud-err').textContent = 0; $('hud-hints').textContent = 0;
  $('hud').style.display = 'flex';
  $('hud-tag').textContent = m.letra; $('hud-tag').style.background = m.color;
  $('hud-title').textContent = m.title;
  $('btn-hint').disabled = false;
  ({ I: ModI, C: ModC, T: ModT, M: ModM, A: ModA })[id].start();
}

function leaveModule() {
  if (Run.cleanup) Run.cleanup();
  Run.cleanup = null; Run.mod = null; clearInterval(Run.timer); Music.stop();
  $('hud').style.display = 'none'; $('mech').classList.remove('on');
  closeModal();
  showScreen('menu'); renderMenu();
}

// Fin de mision: estrellas -> pregunta "Cuestiónate" -> menu
/** v7.8: calificacion sobre 10. Por mision: 3⭐ = 10, 2⭐ = 8.7, 1⭐ = 7.3 (6 + estrellas/3 × 4, redondeado a 1 decimal).
 *  La general es el promedio de las misiones hechas; las 5 hechas = calificacion final. Repetir una mision NUNCA la baja
 *  (se guarda la mejor cantidad de estrellas). */
function califMision(st) { return st ? Math.round((6 + st / 3 * 4) * 10) / 10 : 0; }
function calificacion(D = Save.data) {
  const hechas = MODULES.filter(m => D.stars[m.id]);
  const prom = hechas.length ? Math.round(hechas.reduce((a, m) => a + califMision(D.stars[m.id]), 0) / hechas.length * 10) / 10 : 0;
  return { prom, hechas: hechas.length, final: hechas.length === MODULES.length };
}
function guardarYVolver() { try { Save.store(); } catch (e) { /* sin almacenamiento */ } location.href = 'index.html'; }

function finishModule(stars, summary) {
  const id = Run.mod, D = Save.data;
  clearInterval(Run.timer);
  const secs = Math.round((performance.now() - Run.t0) / 1000);
  const timeBonus = Math.max(0, 600 - secs * 2), starBonus = stars * 200;
  const total = Run.score + timeBonus + starBonus;
  const firstTime = !D.stars[id];
  const record = total > (D.best[id] || 0);
  D.stars[id] = Math.max(D.stars[id] || 0, stars);
  if (record) D.best[id] = total;
  const newAch = checkAch({ id, stars, secs });
  Save.store();
  sfx.win(); confetti(); Music.stop(); $('mech').classList.remove('on');
  const next = MODULES[MODULES.findIndex(m => m.id === id) + 1];
  const cal = calificacion(), mejor = D.stars[id];
  modal(`<h2>¡Misión cumplida! 🎉</h2>
    <div class="big-stars">${'⭐'.repeat(stars)}<span style="opacity:.2">${'⭐'.repeat(3 - stars)}</span></div>
    <div class="explain" style="font-size:16px;text-align:center">📝 Calificación de esta misión: <b style="font-size:22px;color:var(--acc)">${califMision(mejor)}</b> / 10${stars < mejor ? ' <span style="color:var(--sub)">(se queda tu mejor intento)</span>' : ''}<br>
      Calificación general: <b>${cal.prom}</b> / 10 · ${cal.hechas} de ${MODULES.length} misiones${cal.final ? ' · <b style="color:var(--ok)">¡calificación final!</b>' : ''}</div>
    <table class="log" style="font-size:14px"><tr><td style="text-align:left">Puntos en la misión</td><td>${Run.score}</td></tr>
      <tr><td style="text-align:left">Bonus de tiempo (${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')})</td><td>+${timeBonus}</td></tr>
      <tr><td style="text-align:left">Bonus de estrellas</td><td>+${starBonus}</td></tr>
      <tr><td style="text-align:left"><b>TOTAL</b></td><td><b style="font-size:20px;color:var(--acc)">${total}</b> ${record ? '🏆 ¡NUEVO RÉCORD!' : ''}</td></tr></table>
    ${newAch.map(a => `<div class="ach"><span class="ic">${a.ic}</span><div><b>¡Logro desbloqueado! ${a.n}</b>${a.d}</div></div>`).join('')}
    ${firstTime && next ? `<div class="explain">🔓 Desbloqueaste: <b>${next.title}</b></div>` : ''}
    <div class="explain">${summary}<br>Errores: ${Run.err} · Pistas: ${Run.hints} · Mejor racha: ${Run.maxCombo}</div>
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">${Object.entries(STEAM_MAP[id]).map(([l, t]) => `<div style="background:#1c2638;border-radius:10px;padding:6px;font-size:11px;text-align:center"><b style="font-size:18px;color:var(--${({ S: 'C', E: 'I' })[l] || l})">${l}</b><br>${t}</div>`).join('')}</div>
    <button class="primary" id="go-q">🧠 Cuestiónate (pregunta extra)</button>`);
  $('go-q').onclick = () => askQuestion(id);
  const gv = document.createElement('button'); gv.className = 'ghost'; gv.style.marginTop = '8px'; gv.textContent = '💾 Guardar progreso y volver al simulador'; gv.onclick = guardarYVolver; $('go-q').after(gv);
}

function askQuestion(id) {
  const Q = QUESTIONS[id];
  modal(`<h2>🧠 Cuestiónate</h2><div style="font-size:17px">${Q.q}</div>
    <div class="opts">${Q.o.map((o, i) => `<button data-i="${i}">${o}</button>`).join('')}</div>
    <div class="explain" id="q-exp"></div>`);
  document.querySelectorAll('#modal-box .opts button').forEach(b => b.onclick = () => {
    const i = +b.dataset.i, right = i === Q.a;
    document.querySelectorAll('#modal-box .opts button').forEach(x => { x.disabled = true; if (+x.dataset.i === Q.a) x.classList.add('right'); });
    if (!right) b.classList.add('wrong');
    if (right) { Save.data.brains[id] = true; Save.store(); sfx.ok(); confetti(); checkAch(null); } else sfx.bad();
    $('q-exp').innerHTML = (right ? '<b style="color:var(--ok)">¡Correcto! +🧠</b> ' : '<b style="color:var(--bad)">No exactamente.</b> ') + Q.e +
      '<br><br><button class="primary" id="q-done">Volver a las misiones</button>';
    $('q-done').onclick = leaveModule;
  });
}

// ---------------------------------------------------------------- menu
function renderMenu() {
  const S = Save.data;
  $('cards').innerHTML = MODULES.map(m => {
    const s = S.stars[m.id] || 0, lk = !unlocked(m.id);
    return `<div class="card ${lk ? 'locked' : ''}" data-id="${m.id}" style="--c:${m.color}">${lk ? '<div class="lock">🔒</div>' : ''}
      ${S.brains[m.id] ? '<span class="brain">🧠</span>' : ''}
      <div class="letter">${m.letra}</div><div class="area">${m.area}</div>
      <h3>${m.title}</h3><p>${m.desc}</p>
      <div class="stars">${'⭐'.repeat(s)}<span class="off">${'⭐'.repeat(3 - s)}</span></div>
      <div class="best">${S.stars[m.id] ? '📝 ' + califMision(s) + '/10 · 🏆 ' + (S.best[m.id] || 0) : lk ? 'Bloqueada' : '¡Juégala!'}</div></div>`;
  }).join('');
  document.querySelectorAll('.card').forEach(c => c.onclick = () => startModule(c.dataset.id));
  $('total-stars').textContent = Object.values(S.stars).reduce((a, b) => a + b, 0);
  $('total-brains').textContent = Object.values(S.brains).filter(Boolean).length;
  { const c = calificacion(S), el = $('total-calif'); if (el) el.innerHTML = c.hechas ? `📝 Calificación: <b>${c.prom}</b> / 10 <small>(${c.hechas} de ${MODULES.length}${c.final ? ' · final' : ''})</small>` : '📝 Calificación: — <small>(haz tu primera misión)</small>'; }
  document.querySelectorAll('#diff button').forEach(b => { b.classList.toggle('on', b.dataset.d === (S.diff || 'facil')); b.onclick = () => { S.diff = b.dataset.d; Save.store(); sfx.click(); renderMenu(); }; });
  $('btn-teacher').textContent = S.teacher ? '👩‍🏫 Modo profesor: ACTIVADO' : '👩‍🏫 Modo profesor';
  $('btn-teacher').classList.toggle('primary', !!S.teacher);
  $('btn-teacher').onclick = () => { S.teacher = !S.teacher; Save.store(); sfx.click(); renderMenu(); };
  $('btn-music').textContent = S.music ? '🎵 Música: SÍ' : '🎵 Música: NO';
  $('btn-music').onclick = () => { S.music = !S.music; Save.store(); renderMenu(); };
  $('btn-mute').textContent = S.mute ? '🔇 Sin sonido' : '🔊 Sonido';
  $('btn-mute').onclick = () => { S.mute = !S.mute; Save.store(); renderMenu(); };
  $('achs').innerHTML = ACH.map(a => `<div class="ach ${S.ach[a.k] ? '' : 'off'}"><span class="ic">${a.ic}</span><div><b>${a.n}</b>${a.d}</div></div>`).join('');
}

// ---------------------------------------------------------------- logros
const ACH = [
  { k: 'first', ic: '🔧', n: 'Primer día en el taller', d: 'Completa tu primera misión' },
  { k: 'perfect', ic: '💎', n: 'Perfeccionista', d: '3 estrellas sin usar pistas' },
  { k: 'combo10', ic: '🔥', n: 'En llamas', d: 'Racha de 10 aciertos' },
  { k: 'fast', ic: '⚡', n: 'Pit stop', d: 'Termina una misión en menos de 90 s' },
  { k: 'brains', ic: '🧠', n: 'Mente curiosa', d: 'Responde bien las 5 preguntas' },
  { k: 'all', ic: '🏁', n: 'Carro desde Cero', d: 'Completa las 5 misiones' },
  { k: 'master', ic: '👑', n: 'Maestro STEAM', d: '15 estrellas' },
  { k: 'hard', ic: '💪', n: 'Sin miedo', d: 'Completa una misión en modo Reto' },
];
function checkAch(ctx) {
  const D = Save.data, got = [];
  const give = (k) => { if (!D.ach[k]) { D.ach[k] = true; got.push(ACH.find(a => a.k === k)); } };
  if (ctx) {
    give('first');
    if (ctx.stars === 3 && Run.hints === 0) give('perfect');
    if (Run.maxCombo >= 10) give('combo10');
    if (ctx.secs < 90) give('fast');
    if (!easy()) give('hard');
  }
  if (MODULES.every(m => D.stars[m.id])) give('all');
  if (Object.values(D.stars).reduce((a, b) => a + b, 0) >= 15) give('master');
  if (MODULES.every(m => D.brains[m.id])) give('brains');
  Save.store();
  return got.filter(Boolean);
}

// ---------------------------------------------------------------- confeti
function confetti() {
  const cv = $('confetti'), ctx = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ['#f4a228', '#3ddc84', '#4aa8ff', '#d36bff', '#ff6b6b'];
  const P = Array.from({ length: 160 }, () => ({ x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 14 - 4, r: Math.random() * 6, c: cols[Math.floor(Math.random() * 5)], a: Math.random() * 6 }));
  let f = 0;
  (function fr() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    P.forEach(p => { p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += 0.2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-4, -2, 8 + p.r, 4); ctx.restore(); });
    if (++f < 150) requestAnimationFrame(fr); else ctx.clearRect(0, 0, cv.width, cv.height);
  })();
}

// ---------------------------------------------------------------- musica (sintetizada, suave)
const Music = {
  iv: 0,
  start() {
    this.stop(); if (Save.data.mute || !Save.data.music) return;   // la musica solo suena si el jugador la enciende
    const bass = [110, 110, 147, 131], mel = [440, 523, 587, 659, 587, 523, 494, 523];
    let i = 0;
    this.iv = setInterval(() => {
      if (Save.data.mute) return;
      if (i % 4 === 0) beep(bass[(i / 4) % 4], 0.35, 'triangle', 0.05);
      if (i % 2 === 0 && Math.random() < 0.6) beep(mel[Math.floor(Math.random() * mel.length)], 0.12, 'square', 0.015);
      i++;
    }, 220);
  },
  stop() { clearInterval(this.iv); },
};
$('btn-back').onclick = leaveModule;
$('btn-guardar-volver').onclick = guardarYVolver;   // v7.8: guarda y regresa (antes era un enlace simple)
$('btn-hud-volver').onclick = () => { if (Run.cleanup) Run.cleanup(); guardarYVolver(); };
$('btn-hint').onclick = () => { const M = ({ I: ModI, C: ModC, T: ModT, M: ModM, A: ModA })[Run.mod]; if (M && M.hint) M.hint(); };
$('btn-reset').onclick = () => { if (confirm('¿Borrar todas tus estrellas?')) { Save.data = { stars: {}, brains: {}, name: '', diff: Save.data.diff, best: {}, ach: {}, mute: Save.data.mute, teacher: Save.data.teacher }; Save.store(); renderMenu(); } };
$('btn-cert').onclick = () => {
  const S = Save.data, total = Object.values(S.stars).reduce((a, b) => a + b, 0);
  $('cert-name').value = S.name || '';
  $('cert-body').innerHTML = `por completar las misiones de <b>Carro desde Cero</b> con<br>
    <span style="font-size:30px">⭐ ${total} / 15 &nbsp; 🧠 ${Object.values(S.brains).filter(Boolean).length} / 5</span><br>` +
    MODULES.map(m => `${m.area}: ${'★'.repeat(S.stars[m.id] || 0)}${'☆'.repeat(3 - (S.stars[m.id] || 0))}`).join(' · ') +
    (total < 5 ? '<br><i>¡Aún te faltan misiones por completar!</i>' : '');
  showScreen('cert');
};
$('cert-name').oninput = (e) => { Save.data.name = e.target.value; Save.store(); };
$('cert-back').onclick = () => { showScreen('menu'); renderMenu(); };
renderMenu();

/* =====================================================================
   ESCENA 3D compartida (Ingenieria y Arte)
   ===================================================================== */
const G = { ready: false, loading: null, renderer: null, scene: null, camera: null, controls: null, meshes: [], pieces: [], tweens: [], onFrame: null };

// Piezas de la carroceria/chasis (vienen del modelo GLB real). El bastidor (piso) siempre esta puesto: se arma DESDE CERO encima.
const PIECES = [
  { k: 'suspension', g: 'car', n: 'Suspensión, soportes y escape', m: 'chassis_details', f: 'La suspensión une las ruedas al auto y absorbe los baches con resortes y amortiguadores.' },
  { k: 'carroceria', g: 'car', n: 'Carrocería (monocasco)', m: 'chassis_carpaint', req: ['suspension'], why: 'La carrocería se atornilla sobre los soportes de la suspensión. Sin ellos no hay dónde apoyarla.', f: 'Monocasco = una sola pieza de acero que hace de chasis y de carrocería: más ligero y más rígido.' },
  { k: 'rFL', g: 'wheel', n: 'Rueda delantera izquierda', m: 'wheelFL', wheel: { front: true, left: true }, req: ['suspension'], why: 'La rueda se atornilla en la maza, que es parte de la suspensión. Primero la suspensión.', f: 'Las ruedas delanteras giran para dar dirección y llevan los frenos más grandes.' },
  { k: 'rFR', g: 'wheel', n: 'Rueda delantera derecha', m: 'wheelFR', wheel: { front: true, left: false }, req: ['suspension'], why: 'La rueda se atornilla en la maza, que es parte de la suspensión. Primero la suspensión.', f: 'Al frenar, el peso del auto se va hacia adelante: por eso adelante el freno es más grande.' },
  { k: 'rBL', g: 'wheel', n: 'Rueda trasera izquierda', m: 'wheelBL', wheel: { front: false, left: true }, req: ['suspension'], why: 'La rueda se atornilla en la maza, que es parte de la suspensión. Primero la suspensión.', f: 'El Camaro es de tracción trasera: estas ruedas empujan el auto.' },
  { k: 'rBR', g: 'wheel', n: 'Rueda trasera derecha', m: 'wheelBR', wheel: { front: false, left: false }, req: ['suspension'], why: 'La rueda se atornilla en la maza, que es parte de la suspensión. Primero la suspensión.', f: 'El diferencial deja que esta rueda gire distinto a la otra en las curvas.' },
  { k: 'volante', g: 'car', n: 'Volante', m: 'steering_wheel', req: ['carroceria'], why: 'El volante va dentro de la cabina… y la cabina es parte de la carrocería.', f: 'El volante mueve una cremallera que gira las ruedas delanteras.' },
  { k: 'parabrisas', g: 'car', n: 'Parabrisas y medallón', m: 'glass_glass', req: ['carroceria', 'volante'], why: 'En la fábrica el volante y el tablero entran por el hueco del parabrisas. Si lo cierras antes, ¡ya no caben!', f: 'El parabrisas es vidrio laminado: si se rompe, no salta en pedazos.' },
  { k: 'puertaL', g: 'car', n: 'Puerta izquierda (piloto)', m: 'detach_door_L', req: ['carroceria'], why: 'Las bisagras de la puerta se atornillan a la carrocería.', f: 'Dentro de la puerta hay una viga de acero que protege en choques laterales.' },
  { k: 'puertaR', g: 'car', n: 'Puerta derecha', m: 'detach_door_R', req: ['carroceria'], why: 'Las bisagras de la puerta se atornillan a la carrocería.', f: 'Las bisagras son un eje de rotación: la puerta gira alrededor de ellas.' },
  { k: 'cristales', g: 'car', n: 'Cristales laterales', m: 'glass_detachable', req: ['puertaL', 'puertaR'], why: 'Los cristales laterales viven DENTRO de las puertas. Sin puertas no hay dónde montarlos.', f: 'Un motor eléctrico pequeño sube y baja cada cristal.' },
  { k: 'fascia', g: 'car', n: 'Fascia delantera', m: 'detach_bumper_F', req: ['carroceria'], why: 'La fascia se sujeta a la carrocería.', f: 'Sus rejillas meten aire al radiador para enfriar el motor.' },
  { k: 'cofre', g: 'car', n: 'Cofre', m: 'detach_hood', req: ['fascia', 'motor'], why: 'Si cierras el cofre antes de meter el motor, ¡no hay por dónde instalarlo! (y su seguro se traba en la fascia).', f: 'Es de aluminio: menos peso = menos gasolina.' },
  { k: 'calaveras', g: 'car', n: 'Calaveras (luces traseras)', m: 'chassis_emissive_ID_rear', req: ['carroceria'], why: 'Las calaveras se atornillan a la carrocería.', f: 'Son LED: gastan menos energía y encienden más rápido que un foco.' },
  { k: 'defensaT', g: 'car', n: 'Defensa trasera', m: 'detach_bumper_B', req: ['calaveras'], why: 'Las calaveras se atornillan por dentro y la defensa tapa esos tornillos. Primero las luces.', f: 'Absorbe golpes leves deformándose.' },
  { k: 'cajuela', g: 'car', n: 'Tapa de cajuela', m: 'detach_trunk', req: ['carroceria'], why: 'La tapa se cuelga de bisagras en la carrocería.', f: 'Lleva la tercera luz de freno.' },
  { k: 'aleron', g: 'car', n: 'Alerón', m: 'detach_wing', req: ['cajuela'], why: 'El alerón va atornillado ENCIMA de la tapa de la cajuela.', f: 'Empuja el auto hacia abajo a alta velocidad.' },
];

// Motor L4 2.0 turbo (LTG) simplificado, armado pieza por pieza en el banco.
// Coordenadas locales del motor: x = lado, y = arriba, z = hacia el frente del auto.
const ENGINE_PARTS = [
  { k: 'e_bloque', files: ['block'], n: 'Bloque del motor', req: [], f: 'El bloque es el "esqueleto" del motor: adentro están los 4 cilindros.',
    make: (B) => [B.box(0.40, 0.34, 0.62, 0x9aa3ad, 0, 0.17, 0)] },
  { k: 'e_cig', files: ['crankshaft'], n: 'Cigüeñal', req: ['e_bloque'], why: 'El cigüeñal se apoya en el bloque. Sin bloque, ¿dónde lo pones?', f: 'Convierte el sube-y-baja de los pistones en giro, como los pedales de una bici.',
    make: (B) => [B.cylZ(0.045, 0.74, 0xc7ccd4, 0, -0.04, 0), ...[-0.21, -0.07, 0.07, 0.21].map(z => B.box(0.16, 0.05, 0.04, 0x8e959e, 0, -0.04, z))] },
  { k: 'e_pist', files: ['pistons_rods'], n: 'Pistones y bielas (×4)', req: ['e_cig'], why: 'Cada biela se abrocha al cigüeñal. Sin cigüeñal, los pistones no tienen a qué conectarse.', f: 'Los pistones suben y bajan miles de veces por minuto empujados por las explosiones.',
    make: (B) => [-0.21, -0.07, 0.07, 0.21].map(z => B.cylY(0.055, 0.12, 0xd8dde4, 0, 0.36, z)) },
  { k: 'e_carter', files: ['oil_pan', 'oil_pump'], n: 'Cárter de aceite', req: ['e_cig'], why: 'El cárter tapa el cigüeñal por abajo. Si lo pones antes, ya no alcanzas a instalar el cigüeñal.', f: 'Guarda el aceite que lubrica todo el motor.',
    make: (B) => [B.box(0.36, 0.1, 0.58, 0x2a2e35, 0, -0.12, 0)] },
  { k: 'e_culata', files: ['head_gasket', 'cylinder_head'], n: 'Culata (cabeza)', req: ['e_pist'], why: 'La culata cierra los cilindros por arriba. Si la pones antes, ya no puedes meter los pistones.', f: 'Aquí están las válvulas y las cámaras donde explota la mezcla.',
    make: (B) => [B.box(0.40, 0.13, 0.62, 0x6d7680, 0, 0.43, 0)] },
  { k: 'e_levas', files: ['camshafts', 'cam_phasers', 'timing_chain'], n: 'Árboles de levas', req: ['e_culata'], why: 'Los árboles de levas van montados sobre la culata.', f: 'Sus "chipotes" (levas) abren y cierran las válvulas en el momento justo.',
    make: (B) => [B.cylZ(0.03, 0.62, 0xc7ccd4, -0.08, 0.52, 0), B.cylZ(0.03, 0.62, 0xc7ccd4, 0.08, 0.52, 0)] },
  { k: 'e_tapa', files: ['valve_cover', 'oil_cap', 'timing_chain_cover'], n: 'Tapa de punterías', req: ['e_levas'], why: 'La tapa cubre los árboles de levas: van debajo de ella.', f: 'Evita que el aceite salpique fuera del motor.',
    make: (B) => [B.box(0.38, 0.08, 0.6, 0x1b1d22, 0, 0.59, 0)] },
  { k: 'e_bujias', files: ['spark_plugs', 'ignition_coils'], n: 'Bujías (×4)', req: ['e_tapa'], why: 'Las bujías se enroscan hasta el fondo de la culata pasando por la tapa.', f: 'Cada bujía lanza una chispa que enciende la mezcla de aire y gasolina.',
    make: (B) => [-0.21, -0.07, 0.07, 0.21].map(z => B.cylY(0.018, 0.1, 0xf2efe6, 0, 0.67, z)) },
  { k: 'e_adm', files: ['intake_manifold', 'throttle_body'], n: 'Múltiple de admisión', req: ['e_culata'], why: 'El múltiple de admisión se atornilla a la culata, donde están las entradas de aire.', f: 'Reparte el aire a los 4 cilindros.',
    make: (B) => [B.box(0.1, 0.18, 0.5, 0x3a3f47, -0.27, 0.42, 0)] },
  { k: 'e_esc', files: ['exhaust_downpipe'], n: 'Múltiple de escape', req: ['e_culata'], why: 'El múltiple de escape se atornilla a la culata, por donde salen los gases.', f: 'Junta los gases calientes de los 4 cilindros.',
    make: (B) => [B.box(0.08, 0.14, 0.5, 0x8b5a2b, 0.26, 0.4, 0)] },
  { k: 'e_turbo', files: ['turbo', 'wastegate_actuator'], n: 'Turbocompresor', req: ['e_esc'], why: 'El turbo gira con los gases del escape: necesita el múltiple de escape para recibirlos.', f: 'Usa los gases de escape para meter MÁS aire al motor: más aire = más potencia.',
    make: (B) => [B.cylX(0.09, 0.14, 0xb5b9bf, 0.37, 0.36, 0.14)] },
  { k: 'e_trans', n: 'Transmisión automática', req: ['e_bloque'], why: 'La transmisión se atornilla en la parte trasera del bloque.', f: 'Cambia la relación de giro (las "velocidades") para arrancar con fuerza y correr rápido.',
    make: (B) => [B.cylZ(0.15, 0.55, 0x7a8088, 0, 0.12, -0.6)] },
];

// Fabrica de geometria simple para el motor
const EB = (group, mat) => {
  const add = (geo, color, x, y, z, rot) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.45 }));
    if (rot) m.rotation.set(...rot);
    m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
  };
  return {
    box: (w, h, d, c, x, y, z) => add(new THREE.BoxGeometry(w, h, d), c, x, y, z),
    cylY: (r, h, c, x, y, z) => add(new THREE.CylinderGeometry(r, r, h, 16), c, x, y, z),
    cylZ: (r, h, c, x, y, z) => add(new THREE.CylinderGeometry(r, r, h, 16), c, x, y, z, [Math.PI / 2, 0, 0]),
    cylX: (r, h, c, x, y, z) => add(new THREE.CylinderGeometry(r, r, h, 16), c, x, y, z, [0, 0, Math.PI / 2]),
  };
};

// Piezas reales del motor LTG (exportadas del simulador: assets/models/motor_ltg/*.glb, ya en su posicion de montaje)
const ENG_GLB = {};
function loadEngineGLBs() {
  const names = [...new Set(ENGINE_PARTS.flatMap(d => d.files || []))], L = new THREE.GLTFLoader();
  return Promise.all(names.map(n => new Promise(ok => L.load('./assets/models/motor_ltg/' + n + '.glb', g => { ENG_GLB[n] = g.scene; ok(); }, undefined, () => ok()))));
}
function engineMeshes(files, group) {
  const out = [];
  files.forEach(n => { const sc = ENG_GLB[n]; if (!sc) return; sc.updateMatrixWorld(true);
    sc.traverse(o => { if (!o.isMesh) return; const c = o.clone(); c.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
      o.matrixWorld.decompose(c.position, c.quaternion, c.scale); c.castShadow = true; group.add(c); out.push(c); }); });
  return out;
}

function ensure3D() {
  if (G.loading) return G.loading;
  const wrap = $('three-wrap');
  G.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  G.renderer.setPixelRatio(1);
  G.renderer.setSize(innerWidth, innerHeight);
  G.renderer.outputEncoding = THREE.sRGBEncoding;
  G.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  G.renderer.shadowMap.enabled = false;
  wrap.appendChild(G.renderer.domElement);
  G.scene = new THREE.Scene();
  G.scene.background = new THREE.Color(0x56627a);
  G.camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 200);
  G.controls = new THREE.OrbitControls(G.camera, G.renderer.domElement);
  G.controls.enableDamping = true; G.controls.maxPolarAngle = Math.PI / 2 - 0.03; G.controls.maxDistance = 12; G.controls.minDistance = 1.2;
  G.controls.addEventListener('change', () => G.dirty = true);
  G.controls.target.set(0, 0.6, 0);
  G.scene.add(new THREE.HemisphereLight(0xffffff, 0x4a5568, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 10, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); G.sun = sun;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
  G.scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(27, 19), new THREE.MeshStandardMaterial({ color: 0x3b414c, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; G.scene.add(floor);
  const grid = new THREE.GridHelper(28, 56, 0xf4a228, 0x1f2937); grid.position.y = 0.002; G.scene.add(grid);
  buildWorkshop();
  addEventListener('resize', () => {
    G.camera.aspect = innerWidth / innerHeight; G.camera.updateProjectionMatrix(); G.renderer.setSize(innerWidth, innerHeight); G.dirty = true;
  });
  // clic vs arrastre (para no confundir con girar la camara)
  let down = null;
  G.renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
  G.renderer.domElement.addEventListener('pointerup', e => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6 && G.onClick) {
      const r = G.renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, G.camera);
      G.onClick(ray);
    }
    down = null;
  });
  const clock = new THREE.Clock();
  (function loop() {
    requestAnimationFrame(loop);
    if (!$('three-wrap').classList.contains('on')) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const moving = G.tweens.length > 0;
    G.tweens = G.tweens.filter(tw => tw(dt));
    const anim = G.onFrame ? G.onFrame(dt) : false;
    let cam = G.controls.update();
    { const p = G.camera.position, x = p.x, y = p.y, z = p.z; // la camara no sale del taller
      p.x = Math.max(-13, Math.min(13, x)); p.z = Math.max(-9, Math.min(9, z)); p.y = Math.max(0.2, Math.min(5.5, y));
      if (x !== p.x || y !== p.y || z !== p.z) cam = true; }
    if (moving || anim || cam || G.dirty || G.controls.autoRotate) { G.renderer.render(G.scene, G.camera); G.dirty = false; }
  })();

  G.loading = loadEngineGLBs().then(() => new Promise((res, rej) => {
    toast('Cargando el Camaro 3D…', 'info', 60000);
    new THREE.GLTFLoader().load('./assets/models/2017_chevrolet_camaro_1ls.glb', (gltf) => {
      const root = gltf.scene;
      const b0 = new THREE.Box3().setFromObject(root), s0 = b0.getSize(new THREE.Vector3());
      root.scale.setScalar(4.78 / Math.max(s0.x, s0.y, s0.z));
      root.updateMatrixWorld(true);
      const b1 = new THREE.Box3().setFromObject(root), c1 = b1.getCenter(new THREE.Vector3());
      root.position.set(-c1.x, -b1.min.y, -c1.z);
      G.scene.add(root); root.updateMatrixWorld(true);
      root.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
        o.userData.base = o.position.clone();
        G.meshes.push(o);
      });
      // agrupar en piezas
      const car = PIECES.map(p => ({ ...p, meshes: G.meshes.filter(m => m.name.includes(p.m)), placed: false, home: new THREE.Vector3() }));
      // ¿hacia donde esta el frente del auto? (lado de la fascia delantera)
      const fb = new THREE.Box3(); car.find(p => p.k === 'fascia').meshes.forEach(m => fb.expandByObject(m));
      const f = fb.getCenter(new THREE.Vector3()).z >= 0 ? 1 : -1; G.front = f;
      // motor procedural: su posicion "armada" es el vano del motor
      const E = new THREE.Vector3(0, 0.36, f * 1.36);
      const eg = new THREE.Group(); eg.position.copy(E); eg.rotation.y = f > 0 ? 0 : Math.PI; G.scene.add(eg);
      G.standWorld = new THREE.Vector3(-9.3, 0.95, 2.4); G.standOffset = G.standWorld.clone().sub(E);
      const eg2 = new THREE.Group(); eg2.rotation.y = f > 0 ? 0 : Math.PI; G.scene.add(eg2);   // las piezas GLB vienen en coordenadas del auto (frente = +z)
      const eng = ENGINE_PARTS.map(d => { let meshes = d.files ? engineMeshes(d.files, eg2) : []; if (!meshes.length) meshes = d.make(EB(eg)); meshes.forEach(m => m.userData.base = m.position.clone()); return { ...d, g: 'engine', meshes, placed: false }; });
      eg.updateMatrixWorld(true); eg2.updateMatrixWorld(true);
      const motor = { k: 'motor', g: 'car', motor: true, n: 'Motor completo → al auto', meshes: eng.flatMap(e => e.meshes), placed: false, home: new THREE.Vector3(),
        req: ['suspension', ...eng.map(e => e.k)], why: 'El motor se apoya en los soportes de la suspensión. ¡Primero la suspensión!', f: 'Motor L4 2.0 L turbo: 275 hp. Va adelante y empuja las ruedas traseras a través de la transmisión y el cardán.' };
      G.pieces = [...car, ...eng, motor];
      G.pieces.forEach(p => { p.box = new THREE.Box3(); p.meshes.forEach(m => p.box.expandByObject(m)); });
      // banco de motor (soporte rojo) y flecha FRENTE en el piso
      const red = new THREE.MeshStandardMaterial({ color: 0xb3262e, roughness: 0.5 });
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, G.standWorld.y - 0.05, 0.12), red); post.position.set(G.standWorld.x, (G.standWorld.y - 0.05) / 2, G.standWorld.z); G.scene.add(post);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.9), red); foot.position.set(G.standWorld.x, 0.03, G.standWorld.z); G.scene.add(foot);
      const cvf = document.createElement('canvas'); cvf.width = 256; cvf.height = 128; const cf = cvf.getContext('2d');
      cf.fillStyle = '#f4a228'; cf.font = 'bold 54px Segoe UI'; cf.textAlign = 'center'; cf.fillText('FRENTE', 128, 58); cf.beginPath(); cf.moveTo(98, 76); cf.lineTo(158, 76); cf.lineTo(128, 120); cf.fill();
      const arrow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cvf), transparent: true }));
      arrow.rotation.x = -Math.PI / 2; arrow.rotation.z = f > 0 ? Math.PI : 0; arrow.position.set(0, 0.012, f * 3.3); G.scene.add(arrow);
      G.dirty = true;
      toast('¡Listo!', 'ok', 900);
      G.ready = true; res();
    }, undefined, (err) => { toast('No se pudo cargar el modelo 3D. Abre el juego con <b>python serve.py</b>.', 'bad', 10000); rej(err); });
  }));
  return G.loading;
}

// Taller mecanico: paredes, elevador, banco de trabajo, tablero de herramientas, llantas y lamparas
function buildWorkshop() {
  const S = G.scene, M = (c, r = 0.8, m = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const box = (w, h, d, mat, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; S.add(o); return o; };
  const wall = M(0x56627a), stripe = M(0xf4a228, 0.6), steel = M(0x8a94a6, 0.4, 0.7), red = M(0xb3262e, 0.5, 0.3), dark = M(0x15181e);
  box(28, 6, 0.3, wall, 0, 3, -9.5); box(0.3, 6, 19, wall, -13.5, 3, 0); box(0.3, 6, 19, wall, 13.5, 3, 0);
  box(28, 6, 0.3, wall, 0, 3, 9.5); box(28, 0.2, 19.3, M(0x3d4555), 0, 6, 0); // pared del frente y techo: nunca se ve fondo negro
  box(28, 0.25, 0.32, stripe, 0, 1.1, 9.33); for (let i = 0; i < 9; i++) box(6, 0.04, 0.05, steel, 0, 0.35 + i * 0.42, 9.33);
  box(27, 0.02, 0.5, stripe, 0, 0.011, 7); // linea de seguridad amarilla en el piso
  box(28, 0.25, 0.32, stripe, 0, 1.1, -9.33); box(0.32, 0.25, 19, stripe, -13.33, 1.1, 0); box(0.32, 0.25, 19, stripe, 13.33, 1.1, 0);
  // elevador de dos postes
  [-1.9, 1.9].forEach(x => { box(0.35, 3.2, 0.35, red, x, 1.6, -0.2); box(0.7, 0.08, 0.7, steel, x, 0.04, -0.2); });
  box(4.15, 0.18, 0.25, red, 0, 3.15, -0.2);
  // banco de trabajo + tablero perforado con herramientas
  box(4, 0.1, 1, M(0x6b4a2b), -7, 1.0, -8.6); box(4, 0.9, 0.9, red, -7, 0.45, -8.6);
  const board = box(4, 1.8, 0.05, M(0x3a4458), -7, 2.3, -9.3);
  for (let i = 0; i < 7; i++) box(0.08, 0.5 + (i % 3) * 0.15, 0.05, steel, -8.6 + i * 0.5, 2.3, -9.25);
  // gabinete de herramientas rojo
  box(1.2, 1.4, 0.7, red, 7, 0.7, -8.8); for (let i = 0; i < 4; i++) box(1.1, 0.04, 0.02, steel, 7, 0.35 + i * 0.3, -8.44);
  // pila de llantas
  const tg = new THREE.TorusGeometry(0.33, 0.14, 8, 18);
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(tg, dark); t.rotation.x = Math.PI / 2; t.position.set(11, 0.14 + i * 0.28, -7.5); S.add(t); }
  for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(tg, dark); t.rotation.x = Math.PI / 2; t.position.set(-11.5, 0.14 + i * 0.28, 6); S.add(t); }
  // lamparas de techo
  for (let x = -6; x <= 6; x += 6) { const l = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.3), new THREE.MeshBasicMaterial({ color: 0xfff6e0 })); l.position.set(x, 5.6, -1); S.add(l); }
  const pl = new THREE.PointLight(0xfff0d0, 0.9, 34); pl.position.set(0, 5, 0); S.add(pl);
  // letrero del taller
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; const c = cv.getContext('2d');
  c.fillStyle = '#f4a228'; c.fillRect(0, 0, 512, 96); c.fillStyle = '#141b26'; c.font = 'bold 54px Segoe UI'; c.textAlign = 'center'; c.fillText('TALLER DON TUERCAS', 256, 66);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv) }));
  sign.position.set(0, 4.6, -9.3); S.add(sign);
}
// Calidad grafica del juego: BAJA (por defecto, carga rapido) / ALTA
function setGameQuality(high) {
  G.high = high;
  if (G.renderer) {
    G.renderer.setPixelRatio(high ? Math.min(devicePixelRatio, 2) : 1);
    G.renderer.shadowMap.enabled = high;
    G.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
    G.renderer.setSize(innerWidth, innerHeight);
  }
  $('btn-q').textContent = 'Calidad: ' + (high ? 'ALTA' : 'BAJA'); G.dirty = true;
}
$('btn-q').onclick = () => setGameQuality(!G.high);

function mats(m) { return Array.isArray(m.material) ? m.material : [m.material]; }
function glow() { /* ya no se pinta la pieza: la seleccion se indica haciendola flotar */ }
// mueve una pieza completa una distancia "delta" (mundo) desde su posicion armada
function setPieceOffset(piece, delta) {
  piece.meshes.forEach(m => {
    const wp = new THREE.Vector3(); m.parent.updateMatrixWorld(true);
    m.position.copy(m.userData.base); m.updateMatrixWorld(true); m.getWorldPosition(wp);
    const a = m.parent.worldToLocal(wp.clone()), b = m.parent.worldToLocal(wp.clone().add(delta));
    m.position.add(b.sub(a));
  });
}
function show3D(on) { $('three-wrap').classList.toggle('on', on); G.dirty = true; }

/* =====================================================================
   I — INGENIERIA: arma tu Camaro
   ===================================================================== */
const ModI = {
  sel: null,
  async start() {
    showScreen('none'); show3D(true);
    $('tray').style.display = 'flex';
    $('tray').innerHTML = '<h4>Cargando…</h4>';
    try { await ensure3D(); } catch (e) { return; }
    if (Run.mod !== 'I') return;
    this.manualSeen = false;
    // regar piezas: las del motor alrededor del banco, las del auto alrededor del auto
    const zero = new THREE.Vector3();
    const carP = G.pieces.filter(p => p.g !== 'engine' && !p.motor).sort(() => Math.random() - 0.5);
    const engP = G.pieces.filter(p => p.g === 'engine').sort(() => Math.random() - 0.5);
    const letters = ['A', 'B', 'C', 'D'].sort(() => Math.random() - 0.5); let li = 0;
    G.pieces.forEach(p => { p.placed = false; p.meshes.forEach(m => m.visible = true); if (p.wheel) p.alias = 'Llanta ' + letters[li++]; });
    carP.forEach((p, i) => {
      const a = (i / carP.length) * Math.PI * 2 + 0.3, R = 5.4;
      const c = p.box.getCenter(new THREE.Vector3());
      p.home = zero.clone();
      p.scatter = new THREE.Vector3(Math.cos(a) * R, c.y - p.box.min.y + 0.01, Math.sin(a) * R * 0.85).sub(c);
      setPieceOffset(p, p.scatter);
    });
    engP.forEach((p, i) => {
      const a = (i / engP.length) * Math.PI * 2, R = 1.9;
      const c = p.box.getCenter(new THREE.Vector3());
      p.home = G.standOffset.clone();
      p.scatter = new THREE.Vector3(G.standWorld.x + Math.cos(a) * R, c.y - p.box.min.y + 0.01, G.standWorld.z + Math.sin(a) * R).sub(c);
      setPieceOffset(p, p.scatter);
    });
    const mot = G.pieces.find(p => p.motor); mot.home = zero.clone(); mot.scatter = G.standOffset.clone();
    this.sel = null; this.view('engine'); this.renderTray();
    $('hud-mission').textContent = 'Empieza DESDE CERO: arma el motor en el banco de la izquierda, luego el auto sobre su bastidor.';
    G.onClick = (ray) => this.click(ray);
    let t = 0;
    G.onFrame = (dt) => {   // la pieza elegida flota y se mece (sin cambiar su color)
      t += dt; const p = this.sel;
      if (!p || p.placed) return false;
      setPieceOffset(p, p.scatter.clone().add(new THREE.Vector3(0, 0.3 + Math.sin(t * 4) * 0.08, 0)));
      return true;
    };
    Run.cleanup = () => { this.marcar(null); $('tray').style.display = 'none'; $('factbox').style.display = 'none'; show3D(false); G.onClick = null; G.onFrame = null; this.removeHintBox(); };
  },
  view(where) {
    if (where === 'engine') { G.camera.position.set(G.standWorld.x + 4.2, 2.6, G.standWorld.z + 4.2); G.controls.target.copy(G.standWorld); }
    else { G.camera.position.set(7.5, 5.5, 9.5); G.controls.target.set(0, 0.5, 0); }
    G.dirty = true;
  },
  label(p) { return p.wheel && !p.placed ? p.alias : p.n; },
  engineDone() { return G.pieces.filter(p => p.g === 'engine').every(p => p.placed); },
  renderTray() {
    const sec = (title, list) => `<h4>${title}</h4>` + list.map(p => {
      const i = G.pieces.indexOf(p), lock = p.motor && !this.engineDone(), lista = !p.placed && !lock && this.lista(p);
      // v7.6.2: ⭐ = ya se puede montar (sus piezas previas ya estan); las que aun no, se ven tenues
      return `<div class="piece ${p.placed ? 'done' : ''} ${this.sel === p ? 'sel' : ''}" data-i="${i}" style="${lock ? 'opacity:.4' : (!p.placed && !lista ? 'opacity:.55' : '')}${lista ? ';border-color:#f4a228' : ''}">${lock ? '🔒 ' : lista ? '⭐ ' : ''}${this.label(p)}</div>`;
    }).join('');
    const left = G.pieces.filter(p => !p.placed).length;
    $('tray').innerHTML = `<div style="font-weight:700">Faltan ${left} piezas</div>
      <div style="display:flex;gap:6px"><button class="ghost" id="v-eng" style="flex:1;padding:6px">🎥 Banco</button><button class="ghost" id="v-car" style="flex:1;padding:6px">🎥 Auto</button></div>
      <button class="ghost" id="v-man" style="padding:6px">📖 Manual del taller</button>
      <button class="ghost" id="v-pista" style="padding:6px;border-color:#f4a228;color:#f4a228">💡 ¿Cuál sigue?</button>
      <div style="font-size:11px;color:var(--sub)">⭐ = ya la puedes poner. Elígela y toca el <b style="color:#3ddc84">contorno verde</b>.</div>` +
      sec('🔩 Motor (banco)', G.pieces.filter(p => p.g === 'engine')) +
      sec('🚗 Chasis y carrocería', G.pieces.filter(p => p.g === 'car')) +
      sec('🛞 Llantas', G.pieces.filter(p => p.g === 'wheel'));
    document.querySelectorAll('#tray .piece').forEach(d => d.onclick = () => {
      const p = G.pieces[+d.dataset.i];
      if (p.placed) return;
      if (p.motor && !this.engineDone()) return toast('🔒 Primero termina de armar el motor en el banco.', 'info');
      this.select(p);
    });
    $('v-eng').onclick = () => this.view('engine'); $('v-car').onclick = () => this.view('car');
    $('v-man').onclick = () => this.manual();
    $('v-pista').onclick = () => this.pista();
  },
  // v7.6.2: ayudas para no atorarse
  lista(p) { return (p.req || []).every(k => { const q = G.pieces.find(x => x.k === k); return !q || q.placed; }) && (!p.motor || this.engineDone()); },
  objetivo(p) { return p.box.clone().translate(p.home).expandByScalar(p.g === 'engine' ? 0.06 : 0.12); },
  marcar(p) {
    if (G.guia) { G.scene.remove(G.guia); G.guia = null; }
    if (p && !p.placed) { G.guia = new THREE.Box3Helper(this.objetivo(p), 0x3ddc84); G.guia.material.depthTest = false; G.guia.renderOrder = 999; G.scene.add(G.guia); }
    G.dirty = true;
  },
  pista() {
    const orden = [...G.pieces.filter(p => p.g === 'engine'), ...G.pieces.filter(p => p.g !== 'engine')];
    const p = orden.find(q => !q.placed && this.lista(q));
    if (!p) return toast('Ya no falta nada. 🎉', 'ok');
    this.view(p.g === 'engine' ? 'engine' : 'car'); this.select(p);
    toast(`💡 Sigue: <b>${this.label(p)}</b>. Ahora toca el <b style="color:#3ddc84">contorno verde</b>${p.g === 'engine' ? ' en el banco rojo' : ''}.`, 'info', 6500);
  },
  manual() {
    $('factbox').style.display = 'block';
    $('factbox').innerHTML = `<b>📖 Manual del taller</b><br>
      • Todo se arma de <b>adentro hacia afuera</b> y de <b>abajo hacia arriba</b>.<br>
      • <b>Frenos:</b> al frenar, el peso del auto se va hacia adelante; por eso los frenos delanteros son <b>más grandes</b>.<br>
      • <b>Llantas direccionales:</b> la flecha del costado indica hacia dónde gira la llanta. Viéndola <b>desde afuera</b>, la parte de arriba debe moverse hacia el <b>FRENTE</b> del auto (busca la flecha FRENTE en el piso).<br>
      • <b>Birlos:</b> nunca se aprietan en círculo.`;
  },
  select(p) {
    if (this.sel && !this.sel.placed) setPieceOffset(this.sel, this.sel.scatter);
    this.sel = p; sfx.click(); this.renderTray(); this.removeHintBox(); this.marcar(p); G.dirty = true;
    if (p.motor) { this.view('car'); toast('Lleva el motor al auto: toca el hueco del motor (debajo de donde va el cofre).', 'info'); }
    if (p.wheel) this.inspect(p);
    else if (!p.motor) { $('factbox').style.display = 'block'; $('factbox').innerHTML = `<b>${p.n}</b><br><span style="color:var(--sub)">¿Dónde va? ¿Qué necesita estar puesto antes?</span>`; }
  },
  // ficha de inspeccion de la llanta: el alumno debe deducir su posicion
  inspect(p) {
    const big = p.wheel.front, ccw = p.wheel.left;
    $('factbox').style.display = 'block';
    $('factbox').innerHTML = `<b>🔍 Inspección: ${p.alias}</b>
      <svg viewBox="0 0 200 150" style="width:100%;display:block;margin:6px 0">
        <circle cx="100" cy="75" r="62" fill="#1b1d22" stroke="#444" stroke-width="3"/>
        <circle cx="100" cy="75" r="38" fill="#9aa3ad"/>
        ${[0, 72, 144, 216, 288].map(a => `<circle cx="${100 + 14 * Math.cos(a * Math.PI / 180)}" cy="${75 + 14 * Math.sin(a * Math.PI / 180)}" r="3" fill="#333"/>`).join('')}
        <path d="M ${100 + 30} ${75 - (big ? 22 : 12)} A 32 32 0 0 1 ${100 + 30} ${75 + (big ? 22 : 12)}" stroke="#c0392b" stroke-width="${big ? 14 : 8}" fill="none"/>
        <text x="100" y="22" fill="#eee" font-size="22" text-anchor="middle">${ccw ? '↺' : '↻'}</text>
        <text x="100" y="146" fill="#aaa" font-size="11" text-anchor="middle">vista desde AFUERA</text>
      </svg>
      Cáliper de freno: <b>${big ? 'GRANDE (4 pistones)' : 'chico (1 pistón)'}</b><br>
      Flecha de giro en el costado: <b style="font-size:18px">${ccw ? '↺' : '↻'}</b><br>
      <span style="color:var(--sub)">¿Adelante o atrás? ¿Izquierda o derecha?</span>`;
  },
  click(ray) {
    const engineReady = this.engineDone();
    const loose = G.pieces.filter(p => !p.placed && (p.motor ? engineReady : true) && !(p.g === 'engine' && false));
    const looseMeshes = loose.filter(p => !p.motor).flatMap(p => p.meshes);
    const mot = G.pieces.find(p => p.motor);
    const hits = ray.intersectObjects(engineReady && !mot.placed ? looseMeshes.concat(mot.meshes) : looseMeshes, false);
    if (hits.length) {
      const o = hits[0].object;
      const p = loose.find(pp => !pp.motor && pp.meshes.includes(o)) || (mot.meshes.includes(o) ? mot : null);
      if (p) return this.select(p);
    }
    if (!this.sel) return toast('Primero elige una pieza (en el piso o en la lista).', 'info');
    const p = this.sel;
    const target = (q) => q.box.clone().translate(q.home).expandByScalar(q.g === 'engine' ? 0.06 : 0.12);
    if (ray.ray.intersectsBox(target(p))) {
      const missing = (p.req || []).filter(k => !G.pieces.find(x => x.k === k).placed);
      if (missing.length) { addErr(); const ant = missing.map(k => G.pieces.find(x => x.k === k).n).join(', '); return toast('⛔ ' + p.why + `<br>Antes pon: <b>${ant}</b>`, 'bad', 7000); }
      if (p.wheel) return this.lugNuts(p);
      return this.place(p);
    }
    // lugar equivocado: retroalimentacion especifica
    if (p.wheel) {
      const other = G.pieces.find(q => q.wheel && q !== p && ray.ray.intersectsBox(target(q)));
      if (other) {
        addErr();
        if (other.wheel.front !== p.wheel.front) return toast(`Revisa el cáliper de la ${p.alias}: es <b>${p.wheel.front ? 'GRANDE' : 'chico'}</b>. ¿Dónde se necesita más fuerza de frenado: adelante o atrás?`, 'bad', 6500);
        return toast(`Esa llanta va del <b>otro lado</b>. Mírala desde afuera: la flecha ${p.wheel.left ? '↺' : '↻'} debe mover la parte de arriba hacia el FRENTE del auto.`, 'bad', 7000);
      }
    }
    const inStand = new THREE.Box3().setFromCenterAndSize(G.standWorld, new THREE.Vector3(1.6, 1.8, 2.2));
    const carBox = new THREE.Box3(new THREE.Vector3(-1.1, 0, -2.5), new THREE.Vector3(1.1, 1.5, 2.5));
    if (p.g === 'engine' && ray.ray.intersectsBox(carBox)) { addErr(); return toast('Las piezas del motor se arman primero en el <b>banco</b> (botón 🎥 Banco), no directo en el auto.', 'bad', 5500); }
    if (p.g !== 'engine' && !p.motor && ray.ray.intersectsBox(inStand)) { addErr(); return toast('Esa pieza es del auto, no del motor.', 'bad'); }
    if (ray.ray.intersectsBox(carBox) || ray.ray.intersectsBox(inStand)) { addErr(); toast('Ahí no va <b>' + this.label(p) + '</b>. Fíjate en la forma del hueco.', 'bad'); }
  },
  place(p) {
    p.placed = true; this.sel = null; this.marcar(null); sfx.ok(); addGood(p.wheel ? 150 : p.motor ? 300 : 100);
    const from = p.motor ? G.standOffset.clone() : p.scatter.clone(), to = p.home.clone(); let t = 0;
    const dur = p.motor ? 1.6 : 0.7, arc = p.motor ? 2.2 : 1.0;
    G.tweens.push(dt => {
      t = Math.min(1, t + dt / dur);
      const e = 1 - Math.pow(1 - t, 3);
      const d = from.clone().lerp(to, e); d.y += Math.sin(e * Math.PI) * arc;
      setPieceOffset(p, d); return t < 1;
    });
    this.removeHintBox();
    $('factbox').style.display = 'block';
    $('factbox').innerHTML = `<b>✔ ${p.n}</b><br>${p.f}`;
    if (p.g === 'engine' && this.engineDone()) {
      setTimeout(() => say('¡Motor armado! 🔥 Ahora hay que meterlo al auto: toca el motor y luego el hueco del motor en el auto. (¿Ya está la suspensión?)', 'ok', 7000), 800);
    }
    this.renderTray();
    if (G.pieces.every(x => x.placed)) setTimeout(() => {
      this.view('car'); G.controls.autoRotate = true; setTimeout(() => G.controls.autoRotate = false, 4000);
      finishModule(starsFrom(Run.err, 3, 7), '¡Armaste el Camaro DESDE CERO: motor pieza por pieza, chasis, carrocería y llantas en su lugar correcto!');
    }, 1200);
  },
  // mini-juego: apretar 5 birlos en patron de estrella (sin decir cual es)
  lugNuts(p) {
    let seq = [], dir = 0;
    modal(`<h2>🔧 Aprieta los birlos</h2>
      <div class="explain">Aprieta las 5 tuercas para fijar la <b>${p.n.toLowerCase()}</b>. El rin tiene que quedar perfectamente centrado…</div>
      <div id="nuts">${[0, 1, 2, 3, 4].map(i => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; return `<button class="nut" data-i="${i}" style="left:${50 + 34 * Math.cos(a)}%;top:${50 + 34 * Math.sin(a)}%"></button>`; }).join('')}</div>`);
    document.querySelectorAll('.nut').forEach(n => n.onclick = () => {
      const i = +n.dataset.i;
      if (seq.includes(i)) return;
      if (seq.length) {
        const step = (i - seq[seq.length - 1] + 5) % 5;
        const okStep = (step === 2 || step === 3) && (!dir || dir === step);
        if (!okStep) {
          addErr();
          document.querySelectorAll('.nut').forEach(x => x.classList.remove('tight'));
          seq = []; dir = 0;
          $('nuts').classList.add('shake'); setTimeout(() => $('nuts').classList.remove('shake'), 300);
          return toast('🌀 El rin quedó chueco: apretaste tuercas vecinas y jalaste el rin hacia un lado. Vuelve a empezar.', 'bad', 5000);
        }
        if (!dir) dir = step;
      }
      seq.push(i); n.classList.add('tight'); beep(300 + seq.length * 80, 0.06, 'square', 0.08);
      if (seq.length === 5) { setTimeout(() => { closeModal(); this.place(p); }, 300); }
    });
  },
  hintBox: null,
  removeHintBox() { if (this.hintBox) { G.scene.remove(this.hintBox); this.hintBox = null; G.dirty = true; } },
  hint() {
    if (!this.sel) return toast('Elige primero la pieza sobre la que quieres la pista.', 'info');
    useHint();
    const b = this.sel.box.clone().translate(this.sel.home);
    const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    this.removeHintBox();
    this.hintBox = new THREE.Mesh(new THREE.BoxGeometry(s.x, s.y, s.z), new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.3, depthWrite: false }));
    this.hintBox.position.copy(c); G.scene.add(this.hintBox); G.dirty = true;
    setTimeout(() => this.removeHintBox(), 1800);
    if (this.sel.wheel) toast(`💡 La ${this.sel.alias} es la <b>${this.sel.n.toLowerCase()}</b>.`, 'info', 5000);
    else toast('💡 Por un momento ves dónde va.', 'info');
  },
};

/* =====================================================================
   C — CIENCIA: ciclo de 4 tiempos (juego de ritmo por observacion)
   ===================================================================== */
const TIEMPOS = ['Admisión', 'Compresión', 'Explosión', 'Escape'];
const ModC = {
  start() {
    showScreen('engine');
    $('hud-mission').textContent = 'Observa las válvulas, la chispa y el pistón. Di qué tiempo ocurre ANTES de que termine.';
    this.cv = $('eng-cv'); this.ctx = this.cv.getContext('2d');
    this.goal = easy() ? 12 : 20;
    this.theta = 0; this.w0 = easy() ? Math.PI / 3.2 : Math.PI / 1.8;   // v7.6.2: mas lento en facil (3.2 s por tiempo) this.w = 0; this.running = false;
    this.ok = 0; this.combo = 0; this.fails = 0; this.stroke = -1; this.answered = false; this.flash = 0; this.flashCol = ''; this.iny = null;
    const vb = $('eng-iny'); if (vb) vb.remove(); document.querySelector('.strokes').style.display = '';
    $('eng-tip').style.display = 'none';
    $('eng-start').disabled = false; $('eng-start').textContent = '🔑 Girar la llave';
    $('eng-start').onclick = () => { this.running = true; this.w = this.w0; this.theta = 0; this.stroke = -1; this.demo = 4; toast('👀 Primera vuelta de práctica: mira el nombre de cada tiempo. Después te toca a ti.', 'info', 4500); $('eng-start').disabled = true; $('eng-start').textContent = 'Motor en marcha…'; };
    // v7.6.3: tocar el motor (o la barra espaciadora) tambien gira la llave
    this.cv.style.cursor = 'pointer';
    this.cv.onclick = () => { if (this.iny) this.inyectar(); else if (!this.running) $('eng-start').click(); };
    document.querySelectorAll('.strokes button').forEach(b => b.onclick = () => this.answer(+b.dataset.s));
    this.key = (e) => { if (e.key === ' ' && this.iny) { e.preventDefault(); this.inyectar(); } else if (e.key >= '1' && e.key <= '4') this.answer(+e.key - 1); else if (e.key === ' ' && !this.running) { e.preventDefault(); $('eng-start').click(); } };
    addEventListener('keydown', this.key);
    let last = performance.now(), alive = true;
    const loop = (now) => { if (!alive) return; this.tick(Math.min(0.05, (now - last) / 1000)); last = now; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    Run.cleanup = () => { alive = false; removeEventListener('keydown', this.key); };
    this.updateHud();
  },
  answer(s) {
    if (!this.running) return toast('Primero gira la llave.', 'info');
    if (this.iny) return;
    if (this.answered) return;
    if (this.demo > 0) return toast('Todavía es la vuelta de práctica: solo observa 👀', 'info', 1500);
    this.answered = true;
    if (s === this.stroke) {
      this.ok++; this.combo++; this.fails = 0; addGood(50); this.w = Math.min(this.w * 1.08, this.w0 * 3.2);
      this.flash = 1; this.flashCol = '61,220,132'; beep(500 + this.combo * 30, 0.06);
      if (this.ok >= this.goal) this.iniciarInyeccion();   // v7.8: ronda final de inyectores
    } else { toast(`❌ Era <b>${TIEMPOS[this.stroke]}</b>`, 'bad', 1800); this.fail('wrong'); }
    this.updateHud();
  },
  fail(kind) {
    addErr(); this.combo = 0; this.fails++; this.w *= 0.85; this.flash = 1; this.flashCol = '255,84,104';
    if (kind === 'miss') toast(`⏱ Se te pasó: era <b>${TIEMPOS[this.lastStroke]}</b>`, 'bad', 1800);
    if (this.fails >= (easy() ? 5 : 3)) {
      this.running = false; this.fails = 0;
      $('eng-start').disabled = false; $('eng-start').textContent = '🔑 Se apagó… intenta otra vez';
      toast('💨 El motor se apagó. Fíjate qué válvula se abre y hacia dónde va el pistón.', 'bad', 4500);
    }
    this.updateHud();
  },
  destello(st) {
    if (!this._cssPista) { this._cssPista = true; const c = document.createElement('style'); c.textContent = '.strokes button.pista{background:#173d2a!important;border-color:#3ddc84!important;box-shadow:0 0 0 3px #3ddc8488,0 0 18px #3ddc84;transform:scale(1.04);transition:all .12s}'; document.head.appendChild(c); }
    const bs = document.querySelectorAll('.strokes button'); bs.forEach(b => b.classList.remove('pista'));
    const b = bs[st]; if (!b) return; b.classList.add('pista'); clearTimeout(this._tPista); this._tPista = setTimeout(() => b.classList.remove('pista'), 1000);
  },
  updateHud() {
    const rpm = this.running ? Math.round(this.w / this.w0 * 750) : 0;
    $('eng-rpm').textContent = rpm; $('eng-ok').textContent = this.ok; $('eng-combo').textContent = this.combo;
    $('eng-bar').style.width = (this.ok / this.goal * 100) + '%'; $('eng-goal').textContent = this.goal;
  },
  tick(dt) {
    if (this.running) {
      this.theta += this.w * dt;
      const st = Math.floor(this.theta / Math.PI) % 4;
      if (this.iny) this.tickIny(st, (this.theta % Math.PI) / Math.PI);
      else if (st !== this.stroke) {
        if (this.stroke !== -1 && this.demo > 0) this.demo--;
        else if (this.stroke !== -1 && !this.answered) { this.lastStroke = this.stroke; this.fail('miss'); }
        this.stroke = st; this.answered = false;
        if (this.demo <= 0 && easy()) this.destello(st);   // v7.6.4: pista rapida
      }
      this.updateHud();
    }
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.draw(); if (this.iny) this.drawIny();
  },
  /* v7.8 — RONDA DE INYECTORES: el motor sigue girando y en la ADMISION aparece «¡AHORA!». El alumno solo tiene que dar
     clic (o Espacio, o el boton) lo mas rapido posible. Es facil a proposito: no hay castigo por fallar, solo se espera la
     siguiente vuelta. Se mide el tiempo de reaccion de cada inyeccion. */
  iniciarInyeccion() {
    this.iny = { hits: 0, meta: 3, abierta: false, usada: false, t0: 0, mejor: Infinity };
    this.w = this.w0 * 1.6; this.answered = true; this.flash = 1; this.flashCol = '255,210,63';
    document.querySelector('.strokes').style.display = 'none';
    if (!$('eng-iny')) {
      const b = document.createElement('button'); b.id = 'eng-iny'; b.className = 'primary'; b.type = 'button';
      b.style.cssText = 'width:100%;padding:22px 8px;font-size:22px;font-weight:900;margin-top:8px;transition:transform .08s';
      b.textContent = '💉 Inyectar (clic o Espacio)'; b.onclick = () => this.inyectar();
      document.querySelector('.strokes').after(b);
    }
    $('hud-mission').textContent = 'Ronda final: cuando veas «¡AHORA!» en la admisión, da clic lo más rápido que puedas. 3 inyecciones.';
    toast('💉 <b>¡Ronda de inyectores!</b> Yo te aviso con «¡AHORA!». Tú solo sé rapidísimo.', 'info', 5000);
  },
  tickIny(st, local) {
    const I = this.iny, abrir = st === 0 && local < 0.55;
    if (abrir && !I.abierta && !I.usada) { I.abierta = true; I.t0 = performance.now(); const b = $('eng-iny'); if (b) { b.style.transform = 'scale(1.06)'; b.textContent = '💉 ¡AHORA!'; } beep(880, 0.05); }
    if (!abrir) {
      if (I.abierta) toast('⏱ Uy, se pasó. En la siguiente vuelta 😉', 'info', 1400);
      I.abierta = false; I.usada = false; const b = $('eng-iny'); if (b && b.textContent !== '💉 Inyectar (clic o Espacio)') { b.style.transform = ''; b.textContent = '💉 Inyectar (clic o Espacio)'; }
    }
    this.stroke = st;
  },
  inyectar() {
    const I = this.iny; if (!I) return;
    if (!I.abierta) return toast('Espera el «¡AHORA!» 👀', 'info', 1000);
    const ms = Math.round(performance.now() - I.t0); I.abierta = false; I.usada = true; I.hits++; I.mejor = Math.min(I.mejor, ms);
    addGood(ms < 400 ? 120 : 80); this.flash = 1; this.flashCol = '61,220,132'; beep(600 + I.hits * 120, 0.07);
    toast(`✅ ¡Inyectado en <b>${ms} ms</b>! ${ms < 350 ? '⚡ ¡Rapidísimo!' : ms < 600 ? '👍 ¡Bien!' : ''} (${I.hits}/${I.meta})`, 'ok', 1600);
    const b = $('eng-iny'); if (b) { b.style.transform = ''; b.textContent = '💉 Inyectar (clic o Espacio)'; }
    if (I.hits >= I.meta) {
      this.running = false; const mejor = I.mejor; this.iny = null; if (b) b.disabled = true;
      setTimeout(() => finishModule(starsFrom(Run.err, 2, 6), `El motor ruge: reconociste cada tiempo solo con observar válvulas, chispa y pistón, y la inyección directa quedó a tiempo (tu mejor reacción: ${mejor} ms). Los inyectores rocían la gasolina dentro del cilindro durante la admisión.`), 500);
    }
  },
  drawIny() {
    const I = this.iny, ctx = this.ctx, cx = 250, topY = 130;
    ctx.fillStyle = '#9aa6b8'; ctx.fillRect(cx - 62, topY - 72, 14, 44);                       // cuerpo del inyector
    if (I.abierta) {
      ctx.fillStyle = 'rgba(255,210,63,.85)'; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.moveTo(cx - 55, topY - 26); ctx.lineTo(cx - 70 + i * 9, topY + 40); ctx.lineTo(cx - 64 + i * 9, topY + 40); ctx.fill(); }
      ctx.font = '900 46px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 18;
      ctx.fillText('💉 ¡AHORA!', cx, 52); ctx.shadowBlur = 0;
    } else { ctx.font = '700 20px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#9fb3cc'; ctx.fillText(`Inyecciones: ${I.hits} de ${I.meta} · espera el aviso`, cx, 52); }
  },
  draw() {
    const cv = this.cv, ctx = this.ctx;
    const [W, H] = fitCanvas(cv);
    const k = Math.min(W / 500, H / 560); ctx.setTransform(k, 0, 0, k, (W - 500 * k) / 2, (H - 560 * k) / 2);
    ctx.fillStyle = '#0f151f'; ctx.fillRect(-1000, -1000, 3000, 3000);
    if (this.flash) { ctx.fillStyle = `rgba(${this.flashCol},${this.flash * 0.18})`; ctx.fillRect(-1000, -1000, 3000, 3000); }
    const th = this.theta, local = (th % Math.PI) / Math.PI, st = this.running ? Math.floor(th / Math.PI) % 4 : -1;
    const cx = 250, cy = 450, r = 50, L = 150;
    const pistonY = cy - (r * Math.cos(th) + Math.sqrt(L * L - Math.pow(r * Math.sin(th), 2)));
    const topY = 130, bore = 140;
    // gas en el cilindro
    let gas = 'rgba(80,90,110,0.25)';
    if (st === 0) gas = `rgba(74,168,255,${0.15 + 0.4 * local})`;
    if (st === 1) gas = `rgba(74,168,255,${0.55 + 0.3 * local})`;
    if (st === 2) gas = local < 0.35 ? `rgba(255,${160 - local * 200},40,0.9)` : `rgba(150,120,100,${0.8 - local * 0.3})`;
    if (st === 3) gas = `rgba(130,130,130,${0.55 - local * 0.45})`;
    ctx.fillStyle = gas; ctx.fillRect(cx - bore / 2, topY, bore, pistonY - 30 - topY);
    // cilindro
    ctx.strokeStyle = '#8a97ad'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(cx - bore / 2 - 3, topY - 3); ctx.lineTo(cx - bore / 2 - 3, 380); ctx.moveTo(cx + bore / 2 + 3, topY - 3); ctx.lineTo(cx + bore / 2 + 3, 380); ctx.stroke();
    // culata con puertos
    ctx.fillStyle = '#3b4659'; ctx.fillRect(cx - bore / 2 - 40, topY - 50, bore + 80, 46);
    const lift = (s) => (st === s ? Math.sin(local * Math.PI) : 0) * 18;
    const valve = (x, l, col) => {
      ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x, topY - 70); ctx.lineTo(x, topY - 4 + l); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, topY - 4 + l, 22, 6, 0, 0, 7); ctx.fill();
    };
    valve(cx - 40, lift(0), '#4aa8ff'); valve(cx + 40, lift(3), '#ff7a59');
    // flujo por valvulas
    if (st === 0) { ctx.fillStyle = 'rgba(74,168,255,.8)'; for (let i = 0; i < 6; i++) { const y = topY - 90 + ((local * 200 + i * 25) % 110); ctx.beginPath(); ctx.arc(cx - 90 + (y - topY + 90) * 0.4, y, 5, 0, 7); ctx.fill(); } }
    if (st === 3) { ctx.fillStyle = 'rgba(160,160,160,.8)'; for (let i = 0; i < 6; i++) { const y = topY + 10 - ((local * 200 + i * 25) % 110); ctx.beginPath(); ctx.arc(cx + 50 + (topY + 10 - y) * 0.4, y, 6, 0, 7); ctx.fill(); } }
    // bujia
    ctx.fillStyle = '#c9d2de'; ctx.fillRect(cx - 6, topY - 85, 12, 60);
    if (st === 2 && local < 0.12) { ctx.fillStyle = '#fff6a0'; for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(cx, topY - 22); const a = i * Math.PI / 4; ctx.lineTo(cx + Math.cos(a) * 26, topY - 10 + Math.sin(a) * 26); ctx.lineWidth = 3; ctx.strokeStyle = '#fff6a0'; ctx.stroke(); } }
    // piston
    ctx.fillStyle = '#b8c2d1'; ctx.fillRect(cx - bore / 2 + 2, pistonY - 30, bore - 4, 60);
    ctx.fillStyle = '#7c8799'; for (let i = 0; i < 3; i++) ctx.fillRect(cx - bore / 2 + 2, pistonY - 24 + i * 9, bore - 4, 3);
    // biela y cigueñal
    const px = cx + r * Math.sin(th), py = cy - r * Math.cos(th);
    ctx.strokeStyle = '#d8dee8'; ctx.lineWidth = 14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, pistonY); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = '#4a5568'; ctx.beginPath(); ctx.arc(cx, cy, r + 18, 0, 7); ctx.fill();
    ctx.strokeStyle = '#f4a228'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, 7); ctx.fill();
    ctx.fillStyle = '#93a3bb'; ctx.font = '14px Segoe UI'; ctx.textAlign = 'center';
    ctx.fillText(this.running ? '' : 'Motor apagado', cx, 30);
    if (!this.running) {   // v7.6.3: llamada a la accion imposible de no ver
      const pul = 1 + Math.sin(performance.now() / 300) * 0.04;
      ctx.save(); ctx.translate(cx, 300); ctx.scale(pul, pul);
      ctx.fillStyle = 'rgba(244,162,40,.95)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-170, -42, 340, 84, 20) : ctx.rect(-170, -42, 340, 84); ctx.fill();
      ctx.fillStyle = '#1b1406'; ctx.font = 'bold 28px Segoe UI'; ctx.fillText('🔑 Toca para encender', 0, 8);
      ctx.font = '14px Segoe UI'; ctx.fillText('(o presiona la barra espaciadora)', 0, 30); ctx.restore();
      ctx.fillStyle = '#93a3bb'; ctx.font = '14px Segoe UI';
    } else if (this.demo <= 0) {
      ctx.fillStyle = '#f4a228'; ctx.font = 'bold 18px Segoe UI'; ctx.fillText('¿Qué tiempo es? Usa los botones de la derecha → o las teclas 1-4', cx, 66);
      ctx.fillStyle = '#93a3bb'; ctx.font = '14px Segoe UI';
    }
    if (this.running && this.demo > 0 && st >= 0) { ctx.fillStyle = '#f4a228'; ctx.font = 'bold 30px Segoe UI'; ctx.fillText(TIEMPOS[st] + '  (práctica ' + (5 - this.demo) + '/4)', cx, 66); ctx.font = '14px Segoe UI'; ctx.fillStyle = '#93a3bb'; }
    ctx.fillText('válvula A', cx - 110, topY - 60); ctx.fillText('válvula B', cx + 110, topY - 60);
  },
  hint() {
    useHint();
    $('eng-tip').style.display = 'flex';
    $('eng-tip').innerHTML = '<b>💡 Pista</b>El pistón <b>baja</b> en dos tiempos y <b>sube</b> en dos. En uno de los que baja entra aire nuevo; en el otro, empuja una explosión. En uno de los que sube, todo está cerrado; en el otro, sale humo.';
  },
};

/* =====================================================================
   T — TECNOLOGIA: circuito de faros + serie vs paralelo
   ===================================================================== */
const ModT = {
  COMPS: [
    { k: 'f5', n: 'Fusible 5 A', type: 'fuse', amp: 5 },
    { k: 'f10', n: 'Fusible 10 A', type: 'fuse', amp: 10 },
    { k: 'f15', n: 'Fusible 15 A', type: 'fuse', amp: 15 },
    { k: 'f30', n: 'Fusible 30 A', type: 'fuse', amp: 30 },
    { k: 'sw', n: 'Interruptor de luces', type: 'switch' },
    { k: 'lamp', n: 'Faros (2 × 55 W)', type: 'lamp' },
    { k: 'wire', n: 'Cable directo', type: 'wire' },
    { k: 'horn', n: 'Claxon', type: 'horn' },
  ],
  start() {
    showScreen('circuit'); this.level = 1; this.slots = [null, null, null]; this.pick = null; this.lit = 0; this.smoke = false;
    $('hud-mission').textContent = 'Nivel 1: arma el circuito para que los faros enciendan sin quemar nada.';
    $('cir-data').innerHTML = '<b>Datos del taller</b><br>Batería: 12 V<br>Faros: 2 focos de 55 W cada uno<br>Un fusible se funde si pasa MÁS corriente que su número (en amperes).';
    this.renderBox(); this.draw();
    Run.cleanup = () => {};
  },
  renderBox() {
    if (this.level === 2) return this.renderLevel2();
    $('cir-box').innerHTML = '<h4>Componentes (elige uno y tócalo en un hueco)</h4><div class="comp">' +
      this.COMPS.map(c => `<button data-k="${c.k}" class="${this.pick === c.k ? 'sel' : ''}">${c.n}</button>`).join('') +
      '</div><button class="primary" id="cir-test">⚡ Probar circuito</button><button class="ghost" id="cir-clear">Vaciar</button>';
    document.querySelectorAll('#cir-box .comp button').forEach(b => b.onclick = () => { this.pick = b.dataset.k; sfx.click(); this.renderBox(); });
    $('cir-test').onclick = () => this.test();
    $('cir-clear').onclick = () => { this.slots = [null, null, null]; this.lit = 0; this.smoke = false; this.draw(); };
  },
  comp(k) { return this.COMPS.find(c => c.k === k); },
  draw(extra = '') {
    const sv = $('cir-svg');
    const slotX = [250, 430, 610], Y = 110;
    let h = `<rect width="800" height="480" fill="#0f151f"/>`;
    const wireCol = this.smoke ? '#ff5468' : (this.lit ? '#f4d03f' : '#7a8aa6');
    h += `<path d="M110 200 V${Y} H${slotX[0] - 60} M${slotX[0] + 60} ${Y} H${slotX[1] - 60} M${slotX[1] + 60} ${Y} H${slotX[2] - 60} M${slotX[2] + 60} ${Y} H730 V380 H110 V280" stroke="${wireCol}" stroke-width="5" fill="none"/>`;
    // bateria
    h += `<rect x="60" y="200" width="100" height="80" rx="10" fill="#2a3448" stroke="#8a97ad" stroke-width="3"/><text x="110" y="248" fill="#fff" font-size="20" text-anchor="middle" font-weight="700">12 V</text><text x="80" y="195" fill="#ff7a7a" font-size="22">+</text><text x="80" y="300" fill="#7ab8ff" font-size="22">−</text>`;
    h += `<text x="420" y="410" fill="#93a3bb" font-size="15" text-anchor="middle">tierra (chasis del auto)</text>`;
    this.slots.forEach((k, i) => {
      const x = slotX[i];
      h += `<g data-slot="${i}" style="cursor:pointer"><rect x="${x - 60}" y="${Y - 40}" width="120" height="80" rx="12" class="slot" ${k ? 'style="stroke:#f4a228;stroke-dasharray:none;fill:#1c2638"' : ''}/>`;
      if (k) {
        const c = this.comp(k);
        let icon = '';
        if (c.type === 'lamp') icon = `<circle cx="${x}" cy="${Y - 8}" r="18" fill="${this.lit ? '#fff3a0' : '#555'}" ${this.lit ? 'filter="url(#gl)"' : ''}/>`;
        if (c.type === 'fuse') icon = `<rect x="${x - 22}" y="${Y - 18}" width="44" height="18" rx="4" fill="${this.blown === i ? '#333' : '#e8b04a'}"/>`;
        if (c.type === 'switch') icon = `<line x1="${x - 22}" y1="${Y - 4}" x2="${x + 18}" y2="${Y - 22}" stroke="#ddd" stroke-width="4"/>`;
        if (c.type === 'horn') icon = `<path d="M${x - 18} ${Y - 18} L${x + 14} ${Y - 28} V${Y + 2} Z" fill="#aaa"/>`;
        if (c.type === 'wire') icon = `<line x1="${x - 30}" y1="${Y - 8}" x2="${x + 30}" y2="${Y - 8}" stroke="#ddd" stroke-width="4"/>`;
        h += icon + `<text x="${x}" y="${Y + 28}" fill="#eef3fb" font-size="13" text-anchor="middle">${c.n}</text>`;
      } else h += `<text x="${x}" y="${Y + 6}" fill="#4a5a78" font-size="26" text-anchor="middle">?</text>`;
      h += '</g>';
    });
    if (this.smoke) h += `<g opacity=".8"><circle cx="420" cy="380" r="40" fill="#555"/><circle cx="460" cy="350" r="30" fill="#666"/><circle cx="390" cy="340" r="26" fill="#777"/></g>`;
    h += `<defs><filter id="gl"><feGaussianBlur stdDeviation="6"/></filter></defs>` + extra;
    sv.innerHTML = h;
    sv.querySelectorAll('[data-slot]').forEach(g => g.onclick = () => {
      const i = +g.dataset.slot;
      if (this.slots[i] && !this.pick) this.slots[i] = null; else if (this.pick) { this.slots[i] = this.pick; this.pick = null; this.renderBox(); }
      this.lit = 0; this.smoke = false; this.blown = -1; sfx.click(); this.draw();
    });
  },
  test() {
    const cs = this.slots.map(k => k && this.comp(k));
    this.lit = 0; this.smoke = false; this.blown = -1;
    if (cs.some(c => !c)) { this.draw(); return toast('Hay huecos vacíos: la corriente no puede pasar por un circuito abierto.', 'bad'); }
    const types = cs.map(c => c.type);
    if (!types.includes('lamp')) {
      addErr(); this.smoke = types.every(t => t !== 'horn');
      this.draw();
      return toast(types.includes('horn') ? '📢 ¡PIIII! Sonó el claxon, pero los faros siguen apagados.' : '🔥 ¡Corto circuito! Sin algo que consuma la energía, la corriente se dispara y el cable se calienta.', 'bad', 5000);
    }
    if (types.includes('horn')) { addErr(); this.draw(); return toast('El claxon está en el camino: cada vez que prendes luces suena. ¡Así no!', 'bad', 4500); }
    if (!types.includes('fuse')) { addErr(); this.smoke = true; this.draw(); return toast('🔥 Funcionó… hasta que un cable se peló y tocó el chasis. Sin protección, el cable se derritió.', 'bad', 5500); }
    if (!types.includes('switch')) { addErr(); this.lit = 1; this.draw(); return toast('Los faros encienden… y NUNCA se apagan. Se acabó la batería en la noche.', 'bad', 5000); }
    if (types[0] !== 'fuse') { addErr(); this.smoke = true; this.draw(); return toast('🔥 El fusible protege solo lo que está DESPUÉS de él. El cable antes del fusible no tenía protección y se quemó.', 'bad', 6000); }
    const amp = cs[0].amp;
    if (amp === 5) { addErr(); this.blown = 0; this.draw(); return toast('💥 ¡Pop! El fusible se fundió al instante: los faros piden más corriente de la que aguanta.', 'bad', 5000); }
    if (amp === 10) { addErr(); this.blown = 0; this.lit = 0; this.draw(); return toast('💥 Prendieron un segundo y el fusible se fundió. Muy justo: un foco frío jala un poco más al encender.', 'bad', 5500); }
    if (amp === 30) { addErr(); this.lit = 1; this.draw(); return toast('Encienden… pero si hay un corto, 30 A tardan mucho en fundirse y el cable se quema primero. Elige un fusible más justo.', 'bad', 6000); }
    // 15 A correcto
    this.lit = 1; this.draw(); sfx.ok(); addGood(300);
    toast('💡 ¡Faros encendidos y protegidos! Los faros usan unos 9 A; el fusible de 15 A deja margen sin ser exagerado.', 'ok', 5500);
    setTimeout(() => { this.level = 2; this.series = true; this.burnt = false; $('hud-mission').textContent = 'Nivel 2: ¿cómo conectar dos faros? Experimenta antes de decidir.'; this.renderBox(); }, 2500);
  },
  renderLevel2() {
    $('cir-box').innerHTML = `<h4>Laboratorio de conexión</h4>
      <button id="l2-mode">Conexión: <b>${this.series ? 'Serie (uno tras otro)' : 'Paralelo (cada uno con su camino)'}</b></button>
      <button id="l2-burn">${this.burnt ? '🔧 Cambiar el foco fundido' : '💥 Fundir el foco izquierdo'}</button>
      <h4 style="margin-top:8px">Decide: ¿cómo debe ir en un auto real?</h4>
      <button class="primary" data-ans="s">Serie</button><button class="primary" data-ans="p">Paralelo</button>`;
    $('l2-mode').onclick = () => { this.series = !this.series; sfx.click(); this.renderLevel2(); };
    $('l2-burn').onclick = () => { this.burnt = !this.burnt; sfx.click(); this.renderLevel2(); };
    document.querySelectorAll('[data-ans]').forEach(b => b.onclick = () => {
      if (b.dataset.ans === 'p') addGood(200), finishModule(starsFrom(Run.err, 1, 3), 'Paralelo: cada faro recibe los 12 V completos y, si uno se funde, el otro sigue alumbrando. ¡Seguridad!');
      else { addErr(); toast('En serie cada foco recibe solo la mitad del voltaje (brilla poco) y si uno se funde… ¿qué le pasó al otro?', 'bad', 6000); }
    });
    this.drawLevel2();
  },
  drawLevel2() {
    const S = this.series, B = this.burnt;
    const leftOn = !B, rightOn = S ? !B : true;
    const glowR = S ? 22 : 40, a = S ? 0.45 : 1;
    const lamp = (x, y, on, broken) => `<circle cx="${x}" cy="${y}" r="26" fill="${broken ? '#222' : on ? `rgba(255,243,160,${a})` : '#555'}" stroke="#aaa" stroke-width="3"/>` +
      (on && !broken ? `<circle cx="${x}" cy="${y}" r="${glowR + 26}" fill="rgba(255,243,160,${a * 0.35})" filter="url(#gl)"/>` : '') +
      (broken ? `<text x="${x}" y="${y + 6}" fill="#ff5468" font-size="22" text-anchor="middle">✕</text>` : '');
    let h = `<rect width="800" height="480" fill="#0f151f"/><defs><filter id="gl"><feGaussianBlur stdDeviation="10"/></filter></defs>`;
    h += `<rect x="60" y="200" width="100" height="80" rx="10" fill="#2a3448" stroke="#8a97ad" stroke-width="3"/><text x="110" y="248" fill="#fff" font-size="20" text-anchor="middle" font-weight="700">12 V</text>`;
    const wc = '#7a8aa6';
    if (S) h += `<path d="M110 200 V100 H320 M380 100 H520 M580 100 H700 V380 H110 V280" stroke="${wc}" stroke-width="5" fill="none"/>` + lamp(350, 100, leftOn, B) + lamp(550, 100, rightOn && !B, false);
    else h += `<path d="M110 200 V100 H700 M110 380 H700 M350 100 V214 M350 266 V380 M550 100 V214 M550 266 V380 M110 380 V280" stroke="${wc}" stroke-width="5" fill="none"/>` + lamp(350, 240, leftOn, B) + lamp(550, 240, rightOn, false);
    h += `<text x="400" y="450" fill="#93a3bb" font-size="15" text-anchor="middle">Mira el brillo y qué pasa cuando un foco se funde.</text>`;
    $('cir-svg').innerHTML = h;
  },
  hint() {
    useHint();
    if (this.level === 1) toast('💡 Potencia = Voltaje × Corriente. Calcula cuántos amperes piden los faros y elige el fusible que esté un poco ARRIBA.', 'info', 7000);
    else toast('💡 Prueba ambas conexiones y funde un foco en cada una. ¿Cuál te dejaría ver de noche?', 'info', 6000);
  },
};

/* =====================================================================
   M — MATEMATICAS: frena justo antes del cono
   ===================================================================== */
const ModM = {
  ROUNDS: [
    { v: 50, mu: 0.8, piso: 'Seco', react: 0 },
    { v: 100, mu: 0.8, piso: 'Seco', react: 0 },
    { v: 80, mu: 0.5, piso: 'Mojado', react: 0 },
    { v: 60, mu: 0.4, piso: 'Grava', react: 1 },
  ],
  CONE: 150,
  start() {
    showScreen('brake'); this.r = 0; this.anim = null; this.log = [];
    $('hud-mission').textContent = 'Detente lo más cerca posible del cono SIN tocarlo.';
    $('brk-slider').oninput = () => { $('brk-val').textContent = $('brk-slider').value; this.draw(); };
    $('brk-go').onclick = () => this.go();
    $('brk-log').innerHTML = '';
    this.setupRound();
    let alive = true, last = performance.now();
    const loop = (now) => { if (!alive) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; if (this.anim) this.step(dt); this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    Run.cleanup = () => { alive = false; };
  },
  setupRound() {
    const R = this.ROUNDS[this.r];
    $('brk-round').textContent = `Ronda ${this.r + 1} / ${this.ROUNDS.length}`;
    $('brk-cond').innerHTML = `Velocidad: <b>${R.v} km/h</b><br>Piso: <b>${R.piso}</b> (agarre μ = ${R.mu})` +
      (R.react ? '<br>⚠️ <b>Conductor distraído:</b> tarda 1 segundo en mover el pie al freno.' : '');
    this.car = 0; this.skid = null; this.anim = null; $('brk-go').disabled = false;
  },
  go() {
    const R = this.ROUNDS[this.r];
    this.brakeAt = this.CONE - +$('brk-slider').value;
    this.skid = null;
    this.anim = { x: 0, v: R.v / 3.6, t: 0, phase: 'drive', reactLeft: R.react, skidFrom: null };
    $('brk-go').disabled = true;
  },
  step(dt) {
    const A = this.anim, R = this.ROUNDS[this.r];
    dt *= 1.4; // un poco mas rapido que el tiempo real
    if (A.phase === 'drive') { A.x += A.v * dt; if (A.x >= this.brakeAt) { A.phase = R.react ? 'react' : 'brake'; } }
    else if (A.phase === 'react') { A.x += A.v * dt; A.reactLeft -= dt; if (A.reactLeft <= 0) A.phase = 'brake'; }
    else if (A.phase === 'brake') {
      if (A.skidFrom === null) A.skidFrom = A.x;
      A.v -= R.mu * 9.81 * dt;
      if (A.v <= 0) { A.v = 0; this.result(); return; }
      A.x += A.v * dt;
    }
    if (A.x > this.CONE + 40) { A.v = 0; this.result(); }
  },
  result() {
    const A = this.anim, R = this.ROUNDS[this.r];
    this.anim = null; this.car = A.x; this.skid = [A.skidFrom ?? A.x, A.x];
    const gap = this.CONE - A.x, total = A.x - this.brakeAt;
    this.log.push(`<tr><td>${R.v}</td><td>${R.piso}</td><td>${(this.CONE - this.brakeAt).toFixed(1)} m</td><td><b>${total.toFixed(1)} m</b></td></tr>`);
    $('brk-log').innerHTML = this.log.join('');
    if (gap < 0) { addErr(); toast('💥 ¡Golpeaste el cono! Necesitabas frenar antes. Revisa cuántos metros recorriste frenando.', 'bad', 5000); }
    else if (gap > (easy() ? 12 : 6)) { addErr(); toast(`Te detuviste ${gap.toFixed(1)} m antes: demasiado pronto, el auto de atrás te alcanza.`, 'bad', 4500); }
    else {
      sfx.ok(); addGood(gap <= 3 ? 300 : 150);
      toast(gap <= 3 ? `🎯 ¡Perfecto! A ${gap.toFixed(1)} m del cono.` : `✔ Bien: quedaste a ${gap.toFixed(1)} m.`, 'ok', 3500);
      this.r++;
      if (this.r >= this.ROUNDS.length) return setTimeout(() => finishModule(starsFrom(Run.err, 2, 5), 'Descubriste que la velocidad pesa muchísimo: al doble de velocidad, la distancia de frenado no se duplica…'), 1200);
      setTimeout(() => this.setupRound(), 1600); return;
    }
    $('brk-go').disabled = false;
  },
  draw() {
    const cv = $('brk-cv'), ctx = cv.getContext('2d');
    const [W, H] = fitCanvas(cv);
    const pad = 40 * devicePixelRatio, sc = (W - pad * 2) / (this.CONE + 20), X = (m) => pad + m * sc, roadY = H * 0.55;
    ctx.fillStyle = '#0f151f'; ctx.fillRect(0, 0, W, H);
    const R = this.ROUNDS[Math.min(this.r, this.ROUNDS.length - 1)];
    ctx.fillStyle = { Seco: '#3a3f4a', Mojado: '#24364d', Grava: '#5a4c3a' }[R.piso];
    ctx.fillRect(0, roadY - 50 * devicePixelRatio, W, 100 * devicePixelRatio);
    ctx.strokeStyle = '#ddd'; ctx.setLineDash([30, 24]); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, roadY); ctx.lineTo(W, roadY); ctx.stroke(); ctx.setLineDash([]);
    // regla
    ctx.fillStyle = '#93a3bb'; ctx.font = `${12 * devicePixelRatio}px Segoe UI`; ctx.textAlign = 'center';
    for (let m = 0; m <= this.CONE; m += 10) { ctx.fillRect(X(m), roadY + 52 * devicePixelRatio, 1, 8 * devicePixelRatio); ctx.fillText(m, X(m), roadY + 76 * devicePixelRatio); }
    // bandera del punto de frenado elegido
    const bp = this.anim ? this.brakeAt : this.CONE - +$('brk-slider').value;
    ctx.strokeStyle = '#ff6b6b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(X(bp), roadY - 90 * devicePixelRatio); ctx.lineTo(X(bp), roadY - 50 * devicePixelRatio); ctx.stroke();
    ctx.fillStyle = '#ff6b6b'; ctx.fillRect(X(bp), roadY - 90 * devicePixelRatio, 26 * devicePixelRatio, 16 * devicePixelRatio);
    ctx.fillText('freno', X(bp), roadY - 96 * devicePixelRatio);
    // marcas de llanta
    if (this.anim && this.anim.skidFrom !== null) this.skid = [this.anim.skidFrom, this.anim.x];
    if (this.skid) { ctx.fillStyle = '#111'; ctx.fillRect(X(this.skid[0]), roadY - 22 * devicePixelRatio, (this.skid[1] - this.skid[0]) * sc, 6 * devicePixelRatio); ctx.fillRect(X(this.skid[0]), roadY + 16 * devicePixelRatio, (this.skid[1] - this.skid[0]) * sc, 6 * devicePixelRatio); }
    // cono
    const cx = X(this.CONE), hit = (this.anim ? this.anim.x : this.car) > this.CONE;
    ctx.save(); ctx.translate(cx, roadY); if (hit) ctx.rotate(1.2);
    ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.moveTo(-14 * devicePixelRatio, 20 * devicePixelRatio); ctx.lineTo(0, -30 * devicePixelRatio); ctx.lineTo(14 * devicePixelRatio, 20 * devicePixelRatio); ctx.fill(); ctx.restore();
    // auto
    const x = this.anim ? this.anim.x : this.car, d = devicePixelRatio;
    ctx.fillStyle = '#f4a228'; ctx.fillRect(X(x) - 46 * d, roadY - 18 * d, 46 * d, 36 * d);
    ctx.fillStyle = '#1b2a40'; ctx.fillRect(X(x) - 22 * d, roadY - 14 * d, 12 * d, 28 * d);
    if (this.anim && this.anim.phase === 'brake') { ctx.fillStyle = '#ff2040'; ctx.fillRect(X(x) - 50 * d, roadY - 16 * d, 5 * d, 10 * d); ctx.fillRect(X(x) - 50 * d, roadY + 6 * d, 5 * d, 10 * d); }
    if (this.anim) { ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = `${16 * d}px Segoe UI`; ctx.fillText(`${(this.anim.v * 3.6).toFixed(0)} km/h`, 16 * d, 28 * d); }
  },
  hint() {
    useHint();
    toast('💡 Distancia de frenado = v² ÷ (2 · μ · 9.81), con v en metros por segundo (km/h ÷ 3.6). Si hay distracción, súmale lo que avanzas en 1 s.', 'info', 9000);
  },
};

/* =====================================================================
   A — ARTE: taller de diseño con teoria del color
   ===================================================================== */
// v7.6.5: version sencilla: 4 encargos, cada uno con 4 codigos de color revueltos (solo 1 correcto) y una ⭐ en la rueda
const hexHSL = (h, sat = 0.85, l = 0.5) => '#' + new THREE.Color().setHSL(((h % 360) + 360) % 360 / 360, sat, l).getHexString();
const revolver = (a) => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
const ModA = {
  CH: [
    { k: 'comp', campo: 'c-rims', pieza: 'rines', t: '👤 Sofía: "Quiero los <b>rines</b> del color <b>complementario</b> a la carrocería."',
      expl: 'Dos colores son complementarios cuando, en la rueda, los separa media vuelta: si trazas una línea de uno al otro, pasa por el centro. Juntos generan el máximo contraste.',
      meta: (H) => H + 180, test: (b, r) => sat(b) && sat(r) && hueDiff(b, r) >= 150,
      fail: 'A Sofía no le convence: no hay suficiente contraste. Revisa la rueda: ¿qué tan separados quedaron C y R?' },
    { k: 'ana', campo: 'c-cal', pieza: 'cálipers', t: '👤 Luis: "Quiero los <b>cálipers</b> de un color <b>análogo</b> (vecino) a la carrocería."',
      expl: 'Los colores análogos comparten familia: están juntos en la rueda, separados apenas por un pequeño paso (menos de un sexto de vuelta), sin llegar a ser el mismo tono.',
      meta: (H) => H + 30, test: (b, r, c) => sat(b) && sat(c) && hueDiff(b, c) >= 15 && hueDiff(b, c) <= 50,
      fail: 'A Luis no le convence: o se parece demasiado a la carrocería o ya es de otra familia. Compara C y F en la rueda.' },
    { k: 'night', campo: 'c-body', pieza: 'carrocería', t: '👤 Don Beto: "Manejo de noche. Quiero una <b>carrocería clara</b> que se vea de lejos."',
      expl: 'De noche los faros de los demás son la única luz: un color se ve de lejos según cuánta luz <b>refleja</b>, no según qué tan llamativo sea su tono.', test: (b) => lum(b) >= 0.45, claro: true,
      fail: 'A Don Beto le da miedo: ese color absorbe casi toda la luz de los faros. Piensa en cuál refleja más.' },
    { k: 'aero', t: '👤 Equipo de carreras: "Vamos a una pista con curvas rápidas. Pónganle la pieza que pega el auto al piso."',
      expl: 'En curvas rápidas el aire tiende a levantar el auto. ¿Qué pieza de la parte trasera convierte ese aire en fuerza hacia abajo? Elige abajo y entrega.', piezas: true, test: () => ModA.wing,
      fail: 'El equipo no está contento: el auto se sigue despegando en las curvas. Revisa las piezas del panel.' },
  ],
  // v7.8: opcion multiple de 3 (antes 10 codigos): 1 cumple y 2 claramente no; asi siempre se puede pasar
  opciones(ch) {
    const H = hsl($('c-body').value).h * 360;
    if (ch.claro) return revolver(['#fff4c2', hexHSL(H + 200, 0.75, 0.16), hexHSL(H + 40, 0.7, 0.2)]);
    const malos = ch.k === 'comp' ? [10, 60] : [110, 180];
    return revolver([hexHSL(ch.meta(H)), ...malos.map(d => hexHSL(H + d, 0.75, 0.48))]);
  },
  async start() {
    showScreen('none'); show3D(true);
    $('hud-mission').textContent = 'Cumple los encargos de los clientes. Gira el auto para ver tu diseño.';
    $('paint').style.display = 'flex';
    this.done = {}; this.tries = {}; this.wing = true; this._ops = {};
    try { await ensure3D(); } catch (e) { return; }
    if (Run.mod !== 'A') return;
    G.pieces.forEach(p => { p.placed = true; setPieceOffset(p, new THREE.Vector3()); p.meshes.forEach(m => m.visible = true); });
    G.camera.position.set(5, 2.2, 6); G.controls.target.set(0, 0.6, 0); G.onClick = null; G.onFrame = null; G.dirty = true;
    ['c-body', 'c-rims', 'c-cal', 'c-tint'].forEach(id => $(id).oninput = () => { this.apply(); if (id === 'c-body') this.renderCh(); });
    $('c-wing').onclick = () => { this.wing = !this.wing; $('c-wing').textContent = this.wing ? 'Quitar' : 'Poner'; this.apply(); };
    $('c-photo').onclick = () => {
      G.renderer.render(G.scene, G.camera);
      const a = document.createElement('a'); a.download = 'mi_camaro.png'; a.href = G.renderer.domElement.toDataURL('image/png'); a.click();
      toast('📸 Foto guardada.', 'ok');
    };
    $('c-body').value = '#d01f1f'; $('c-rims').value = '#c0c0c0'; $('c-cal').value = '#555555';
    this.wing = false; $('c-wing').textContent = 'Poner'; // arranca sin aleron: hay que decidir
    this.apply(); this.renderCh();
    Run.cleanup = () => { $('paint').style.display = 'none'; $('thirds').style.display = 'none'; show3D(false); };
  },
  // evalua la composicion: centro del auto cerca de un cruce de tercios y tamano adecuado en pantalla
  photoCheck() {
    const b = new THREE.Box3(); G.pieces.forEach(p => b.union(p.box));
    const pts = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(new THREE.Vector3(x, y, z).project(G.camera));
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w = (Math.max(...xs) - Math.min(...xs)) / 2;
    if (w < 0.35) return 'El auto se ve muy chiquito. ¡Acércate!';
    if (w > 0.95 || Math.max(...xs) > 1.05 || Math.min(...xs) < -1.05) return 'El auto se sale de la foto. Aléjate un poco.';
    if (Math.abs(cx) < 0.15 && Math.abs(cy) < 0.15) return 'El auto quedó justo en el centro: es una foto "aburrida". Muévelo hacia una de las líneas guía.';
    const nearX = Math.abs(Math.abs(cx) - 1 / 3) < 0.17, nearY = Math.abs(Math.abs(cy) - 1 / 3) < 0.22 || Math.abs(cy) < 0.2;
    if (!nearX || !nearY) return 'Casi. Pon el centro del auto sobre una de las líneas guía verticales.';
    return '';
  },
  apply() {
    const body = $('c-body').value, rims = $('c-rims').value, cal = $('c-cal').value, tint = +$('c-tint').value / 100;
    G.meshes.forEach(m => {
      const n = m.name;
      mats(m).forEach(mt => {
        if (n.includes('carpaint')) { mt.color.set(body); mt.metalness = 0.6; mt.roughness = 0.3; }
        else if (n.includes('rims')) { mt.color.set(rims); mt.metalness = 0.8; mt.roughness = 0.25; }
        else if (n.includes('caliper')) mt.color.set(cal);
        else if (n.includes('glass')) { mt.transparent = true; mt.opacity = 0.25 + tint * 0.7; mt.color.set(0x111418); }
      });
      if (n.includes('detach_wing')) m.visible = this.wing;
    });
    this.drawWheel(body, rims, cal); G.dirty = true;
  },
  drawWheel(...cols) {
    const cv = $('wheel'), ctx = cv.getContext('2d'), c = 100, R = 90;
    ctx.clearRect(0, 0, 200, 200);
    for (let a = 0; a < 360; a++) { ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, R, (a - 90.5) * Math.PI / 180, (a - 89) * Math.PI / 180); ctx.fillStyle = `hsl(${a},90%,55%)`; ctx.fill(); }
    ctx.fillStyle = '#141b26'; ctx.beginPath(); ctx.arc(c, c, 52, 0, 7); ctx.fill();
    ['C', 'R', 'F'].forEach((lbl, i) => {
      const h = hsl(cols[i]).h * 360, a = (h - 90) * Math.PI / 180, rr = 70;
      ctx.fillStyle = cols[i]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 11, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#000'; ctx.font = 'bold 11px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText(lbl, c + Math.cos(a) * rr, c + Math.sin(a) * rr + 4);
    });
    const pend = this.CH && this.CH.find(x => !this.done[x.k]);
    if (false && pend && pend.meta) { const a = (pend.meta(hsl(cols[0]).h * 360) - 90) * Math.PI / 180; ctx.font = '22px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText('⭐', c + Math.cos(a) * 70, c + Math.sin(a) * 70 + 8); }
    ctx.fillStyle = '#93a3bb'; ctx.font = '11px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText('C carrocería', c, c - 6); ctx.fillText('R rines · F frenos', c, c + 10);
  },
  renderCh() {
    const actual = this.CH.find(c => !this.done[c.k]);
    this._ops = this._ops || {};
    $('challenges').innerHTML = this.CH.map(ch => {
      if (this.done[ch.k]) return `<div class="challenge done">${ch.t}<br><b style="color:var(--ok)">✔ Entregado</b></div>`;
      if (ch !== actual) return `<div class="challenge" style="opacity:.45">${ch.t}<br><i style="color:var(--sub)">🔒 Después</i></div>`;
      // v7.8: opcion multiple A/B/C; tocar una opcion la aplica y la entrega en el mismo paso
      if (!this._ops[ch.k] || this._ops[ch.k].body !== $('c-body').value) this._ops[ch.k] = { body: $('c-body').value, lista: ch.piezas ? revolver(['Alerón trasero', 'Faros LED', 'Polarizado oscuro']) : this.opciones(ch), tachadas: {} };
      const O = this._ops[ch.k];
      const cuerpo = (v, i) => ch.piezas ? `<b>${'ABC'[i]})</b> ${v}`
        : `<b>${'ABC'[i]})</b><span style="flex:1;height:30px;border-radius:8px;background:${v};border:2px solid #fff4"></span>`;
      return `<div class="challenge" style="border-color:#f4a228">${ch.t}<div style="font-size:12px;color:#ffd38a;margin-top:6px">💡 ${ch.expl}</div>
        <div style="font-size:12px;color:var(--sub);margin:8px 0 4px">Toca la opción correcta${ch.pieza ? ` para los <b>${ch.pieza}</b>` : ''}:</div>
        <div style="display:grid;gap:6px">${O.lista.map((v, i) => `<button data-op="${i}" ${O.tachadas[i] ? 'disabled' : ''} style="display:flex;align-items:center;gap:10px;padding:9px 10px;font-size:14px;text-align:left;${O.tachadas[i] ? 'opacity:.4;text-decoration:line-through' : ''}">${cuerpo(v, i)}${O.tachadas[i] ? ' ❌' : ''}</button>`).join('')}</div></div>`;
    }).join('');
    document.querySelectorAll('#challenges button[data-op]').forEach(b => b.onclick = () => this.elegir(actual, +b.dataset.op));
    this.apply();
  },
  /** v7.8: aplica la opcion (color o pieza) y la entrega. Si no cumple, explica y la tacha: no cuenta como error. */
  elegir(ch, i) {
    const O = this._ops[ch.k], v = O.lista[i];
    if (ch.piezas) { this.wing = v === 'Alerón trasero'; $('c-wing').textContent = this.wing ? 'Quitar' : 'Poner'; }
    else $(ch.campo).value = v;
    sfx.click(); this.apply();
    const ok = ch.test($('c-body').value, $('c-rims').value, $('c-cal').value);
    if (!ok) { O.tachadas[i] = true; toast(ch.fail + ' Prueba con otra opción 😉', 'info', 5000); return this.renderCh(); }
    this.deliver(ch.k);
  },
  deliver(k) {
    const ch = this.CH.find(c => c.k === k);
    if (ch.photo) {
      const why = this.photoCheck();
      if (why) { addErr(); return toast('📷 La revista la rechazó: ' + why + ' (Arrastra para girar, rueda para acercar y clic derecho para mover la cámara.)', 'bad', 7000); }
    } else {
      const ok = ch.test($('c-body').value, $('c-rims').value, $('c-cal').value);
      if (!ok) return toast(ch.fail, 'info', 5500);   // v7.8: sin castigo
    }
    this.done[k] = true; sfx.ok(); addGood(200);
    toast({ aero: '🏁 ¡El alerón les da agarre en las curvas!', photo: '📰 ¡Tu foto sale en la portada!', night: '🌙 ¡Ahora sí se ve de lejos!' }[k] || '😍 ¡Al cliente le encantó!', 'ok');
    this.renderCh();
    if (this.CH.every(c => this.done[c.k])) setTimeout(() => finishModule(starsFrom(Run.err, 2, 5), 'Usaste la rueda de color (complementarios y análogos), elegiste colores claros para la seguridad y pusiste el alerón para las curvas. ¡Eso es diseño de verdad!'), 800);
  },
  hint() {
    useHint();
    const next = this.CH.find(c => !this.done[c.k]);
    const H = { comp: 'Complementario = la flecha que cruza la rueda de C al otro lado (180°).', ana: 'Análogo = vecino de C, a unos 30° en la rueda.', triad: 'Tríada = 120° de separación entre cada uno de los 3 puntos.',
      night: 'Fíjate en lo CLARO del color, no en el tono: blanco, amarillo, plata o colores pastel reflejan más luz.', aero: '¿Qué pieza de la parte de atrás empuja el auto contra el piso?', photo: 'Imagina la foto dividida en 3 × 3 (las líneas guía). Pon el auto sobre una línea, no en el centro.' };
    toast('💡 ' + (next ? H[next.k] : 'Ya entregaste todo.'), 'info', 7000);
  },
};
function fitCanvas(cv) {
  const w = Math.round(cv.clientWidth * Math.min(devicePixelRatio, 1.5)), h = Math.round(cv.clientHeight * Math.min(devicePixelRatio, 1.5));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  return [w, h];
}
function lum(hex) { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }  // luminancia relativa (lineal)
function hsl(hex) { const o = {}; new THREE.Color(hex).getHSL(o); return o; }
function sat(hex) { const o = hsl(hex); return o.s > 0.25 && o.l > 0.12 && o.l < 0.9; }
function hueDiff(a, b) { const d = Math.abs(hsl(a).h - hsl(b).h) * 360; return Math.min(d, 360 - d); }

/* =====================================================================
   ⚡ GRAN PREMIO STEAM — ronda relampago de 60 s (se desbloquea al terminar las 5 misiones)
   Preguntas generadas con numeros aleatorios: no se pueden memorizar, hay que razonar.
   ===================================================================== */
const GP = {
  gen() {
    const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const mk = (L, q, right, wrongs) => { const o = [right, ...wrongs].sort(() => Math.random() - 0.5); return { L, q, o, a: o.indexOf(right) }; };
    const T = [
      () => { const w = pick([55, 60, 110, 120]), n = pick([1, 2, 4]); const I = (w * n / 12); return mk('T', `${n} foco(s) de ${w} W a 12 V. ¿Cuántos amperes?`, I.toFixed(1) + ' A', [(I * 2).toFixed(1) + ' A', (w * n * 12).toString() + ' A', (I / 2).toFixed(1) + ' A']); },
      () => { const rpm = pick([1200, 2000, 3000, 4800, 6000]); return mk('S', `Un cilindro a ${rpm} rpm. ¿Explosiones por minuto?`, String(rpm / 2), [String(rpm), String(rpm * 2), String(rpm / 4)]); },
      () => { const k = pick([2, 3]); return mk('M', `Si vas ${k} veces más rápido, la distancia de frenado es…`, `${k * k} veces mayor`, [`${k} veces mayor`, `${k * 2 + 1} veces mayor`, 'igual']); },
      () => { const h = R(0, 11) * 30; return mk('A', `Un color con tono ${h}°. ¿Su complementario?`, `${(h + 180) % 360}°`, [`${(h + 90) % 360}°`, `${(h + 30) % 360}°`, `${h}°`]); },
      () => { const h = R(0, 11) * 30; return mk('A', `Tríada con un color en ${h}°. ¿Cuál otro pertenece?`, `${(h + 120) % 360}°`, [`${(h + 90) % 360}°`, `${(h + 180) % 360}°`, `${(h + 45) % 360}°`]); },
      () => pick([
        mk('S', '¿En qué tiempo se abre la válvula de ADMISIÓN?', 'Admisión', ['Compresión', 'Explosión', 'Escape']),
        mk('S', '¿En qué tiempo NO hay ninguna válvula abierta y el pistón sube?', 'Compresión', ['Admisión', 'Escape', 'Explosión']),
        mk('E', '¿Qué va primero en el ensamble?', 'Volante', ['Parabrisas', 'Da igual', 'Alerón']),
        mk('E', '¿Qué va primero en el motor?', 'Cigüeñal', ['Culata', 'Bujías', 'Tapa de punterías']),
        mk('S', 'Los frenos más grandes van…', 'Adelante', ['Atrás', 'Iguales', 'Solo en una rueda']),
        mk('T', '¿Qué usa el turbo para girar?', 'Gases de escape', ['La batería', 'El volante', 'Aceite']),
        mk('E', 'Las tuercas de la rueda se aprietan en…', 'Estrella', ['Círculo', 'Cualquier orden', 'Solo 2 basta']),
        mk('T', '¿Dónde va el fusible?', 'Junto a la batería', ['Junto al foco', 'Al final', 'No hace falta']),
        mk('T', '¿Cómo se conectan los faros del auto?', 'En paralelo', ['En serie', 'Uno sí y otro no', 'Sin tierra']),
        mk('E', 'El alerón sirve para…', 'Empujar el auto al piso', ['Bajar el peso', 'Enfriar el motor', 'Solo decoración']),
        mk('S', '¿Qué piso tiene MENOS agarre?', 'Grava', ['Asfalto seco', 'Concreto', 'Pista de carreras']),
        mk('A', 'Para que el auto se vea de noche conviene un color…', 'Claro', ['Oscuro', 'Mate negro', 'Da igual']),
        mk('A', 'Regla de los tercios: el auto va…', 'Sobre una línea guía', ['Justo al centro', 'Fuera de la foto', 'En una esquina cortado']),
      ]),
      () => { const v = pick([36, 54, 72, 90, 108]); return mk('M', `${v} km/h son… m/s`, String(v / 3.6), [String(v * 3.6), String(v / 6), String(v / 2)]); },
    ];
    return pick(T)();
  },
  start() {
    let time = 60, score = 0, combo = 0, n = 0, alive = true;
    Music.start();
    const ask = () => {
      if (!alive) return;
      const Q = this.gen(); n++;
      modal(`<div style="display:flex;justify-content:space-between;align-items:center"><h2>⚡ Gran Premio STEAM</h2><div style="font-size:26px;font-weight:900" id="gp-t">${time}</div></div>
        <div class="meter"><div id="gp-bar" style="width:${time / 60 * 100}%"></div></div>
        <div style="display:flex;justify-content:space-between"><span>🏆 <b>${score}</b></span><span class="combo">${combo >= 2 ? '🔥 x' + combo : ''}</span><span style="color:var(--sub)">Pregunta ${n}</span></div>
        <div style="font-size:20px;min-height:56px"><b style="color:var(--${({ S: 'C', E: 'I' })[Q.L] || Q.L})">${Q.L}</b> · ${Q.q}</div>
        <div class="opts" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${Q.o.map((o, i) => `<button data-i="${i}" style="padding:16px;font-size:16px">${o}</button>`).join('')}</div>
        <button class="ghost" id="gp-quit">Salir</button>`);
      $('gp-quit').onclick = () => end(true);
      document.querySelectorAll('#modal-box .opts button').forEach(b => b.onclick = () => {
        if (+b.dataset.i === Q.a) { combo++; const g = 100 + combo * 20; score += g; sfx.ok(); b.classList.add('right'); popText('+' + g); }
        else { combo = 0; time = Math.max(0, time - 3); sfx.bad(); b.classList.add('wrong'); document.querySelectorAll('#modal-box .opts button')[Q.a].classList.add('right'); popText('−3 s', 'var(--bad)'); }
        document.querySelectorAll('#modal-box .opts button').forEach(x => x.disabled = true);
        setTimeout(ask, +b.dataset.i === Q.a ? 350 : 1100);
      });
    };
    const iv = setInterval(() => {
      time--; if ($('gp-t')) { $('gp-t').textContent = time; $('gp-bar').style.width = (time / 60 * 100) + '%'; }
      if (time <= 5 && time > 0) beep(880, 0.05);
      if (time <= 0) end(false);
    }, 1000);
    const end = (quit) => {
      if (!alive) return; alive = false; clearInterval(iv); Music.stop();
      if (quit) return closeModal();
      const best = Save.data.best.GP || 0, rec = score > best;
      if (rec) { Save.data.best.GP = score; Save.store(); confetti(); }
      sfx.win();
      modal(`<h2>🏁 ¡Bandera a cuadros!</h2><div class="big-stars">${score}</div><div class="explain" style="text-align:center">${rec ? '🏆 ¡NUEVO RÉCORD!' : 'Récord: ' + best}<br>Las preguntas cambian cada vez: ¡intenta superar tu marca!</div>
        <button class="primary" id="gp-again">Otra vez ⚡</button><button id="gp-close">Volver</button>`);
      $('gp-again').onclick = () => this.start(); $('gp-close').onclick = () => { closeModal(); renderMenu(); };
    };
    ask();
  },
};
$('btn-gp').onclick = () => {
  const ok = Save.data.teacher || MODULES.every(m => Save.data.stars[m.id]);
  if (!ok) { sfx.bad(); return toast('🔒 El Gran Premio se desbloquea al completar las 5 misiones (o con el Modo profesor).', 'bad', 4500); }
  GP.start();
};
