// Canasta para adjuntar la captura de un reporte de soporte (paso 3 de «Nuevo reporte», scripts/soporte.js).
// El archivo elegido aparece en la esquina; se jala hacia abajo (guía de puntos) y al soltarlo sale disparado al aro.
// Si entra, la red se estira, el aro brilla y se llama a encestar(archivo): ahí queda adjunto al reporte.
// La subida real sigue siendo al enviar el reporte (subirAdjunto). Alternativas sin puntería: «Lanzar por mí»,
// Enter/Espacio con la cancha enfocada, y con «reducir movimiento» el archivo se adjunta directo.
// La física es la del diseño original, adaptada a una cancha dentro del panel (canvas propio, no de pantalla completa).

const G = 0.5;              // gravedad por cuadro
const POTENCIA = 0.24;      // cuanto más lejos jalas, más fuerte sale
const JALON_MAX = 95;       // distancia máxima del jalón (px)
const REBOTE_PISO = 0.45;
const MW = 18, MH = 23;     // mitad del documento (36 × 46)
const ARO = 40;             // mitad del ancho del aro
const ARO_RY = 10;          // perspectiva del aro (radio vertical de la elipse)
const NARANJA = '#e8642c';

const NS = 'http://www.w3.org/2000/svg';
function icono(d) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}
function nodo(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
}
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const extension = (nombre) => {
  const i = nombre.lastIndexOf('.');
  return i > 0 && i < nombre.length - 1 ? nombre.slice(i + 1).slice(0, 4).toUpperCase() : 'ARCH';
};
const colorEtiqueta = (f) => (f.type === 'application/pdf' ? '#d6365c' : f.type.startsWith('video/') ? '#5d6fe6' : f.type.startsWith('image/') ? '#2e915f' : '#5b6b82');
const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function paleta() {
  return document.documentElement.dataset.tema === 'oscuro'
    ? { tablero: ['#34443d', '#232f2a'], tableroBorde: '#46584f', tableroSombra: 'rgba(0,0,0,.35)', redFrente: 'rgba(205,220,212,.75)', redAtras: 'rgba(150,170,160,.32)', texto: '#cfdcd5', fantasma: 'rgba(95,200,145,.6)', sombra: 'rgba(0,0,0,.32)', piso: 'rgba(255,255,255,.07)' }
    : { tablero: ['#ffffff', '#e2e8e4'], tableroBorde: '#cbd5d0', tableroSombra: 'rgba(40,60,50,.16)', redFrente: 'rgba(70,85,78,.78)', redAtras: 'rgba(150,165,158,.45)', texto: '#3a4a43', fantasma: 'rgba(46,145,95,.55)', sombra: 'rgba(0,0,0,.12)', piso: 'rgba(30,60,48,.08)' };
}

/**
 * @param {{ elegir: () => void, recibir: (f: File) => void, encestar: (f: File) => void }} o
 *   elegir: abre el selector de archivos · recibir: archivo soltado aquí (lo valida soporte.js y llama a cargar)
 *   encestar: el archivo entró al aro
 */
export function crearCanasta({ elegir, recibir, encestar }) {
  /* ── Estructura ── */
  const raiz = nodo('div', 'sp-cancha');
  raiz.tabIndex = 0;
  raiz.setAttribute('role', 'group');
  const lienzo = nodo('canvas', 'sp-cancha-lienzo');
  lienzo.setAttribute('aria-hidden', 'true');
  const ctx = lienzo.getContext('2d');
  const texto = nodo('div', 'sp-cancha-texto');
  const tTitulo = nodo('strong');
  const tAyuda = nodo('small');
  const tLimite = nodo('small', 'sp-cancha-limite', 'Imagen o PDF hasta 20 MB · video hasta 25 MB');
  texto.append(tTitulo, tAyuda, tLimite);
  const acciones = nodo('div', 'sp-cancha-acciones');
  const bLanzar = nodo('button', 'sp-cancha-btn principal');
  bLanzar.type = 'button';
  bLanzar.append(icono('M5 19 19 5M9 5h10v10'), nodo('span', null, 'Lanzar por mí'));
  const bQuitar = nodo('button', 'sp-cancha-btn');
  bQuitar.type = 'button';
  bQuitar.setAttribute('aria-label', 'Quitar archivo');
  bQuitar.title = 'Quitar archivo';
  bQuitar.append(icono('M18 6 6 18M6 6l12 12'));
  acciones.append(bLanzar, bQuitar);
  raiz.append(lienzo, texto, acciones);

  /* ── Estado ── */
  let W = 0, H = 0, DPR = 1, piso = 0, aroX = 0, aroY = 0, reposo = { x: 0, y: 0 };
  let archivo = null, ext = '', tinta = '#5b6b82';
  const bola = { x: 0, y: 0, vx: 0, vy: 0, giro: 0, vgiro: 0, alfa: 1 };
  let estado = 'vacio';     // vacio | espera | arrastre | vuelo | canasta | regreso
  let agarre = { x: 0, y: 0 }, vueloF = 0, canastaF = 0, huboArrastre = false;
  let estela = [], letreros = [], chispas = [];
  let brillo = 0, sacudida = 0, redT = 0;
  let raf = 0, ultimo = 0;

  function pintarTexto() {
    const hay = !!archivo;
    tTitulo.textContent = hay ? '¡Lánzalo al aro!' : 'Encesta tu archivo';
    tAyuda.textContent = hay ? 'Jala el archivo hacia abajo y suéltalo. Toca otra parte para cambiarlo.' : 'Arrastra, pega (Ctrl+V) o haz clic para elegirlo';
    tLimite.hidden = hay;
    acciones.hidden = !hay || estado === 'vuelo' || estado === 'canasta';
    raiz.classList.toggle('con-pendiente', hay);
    raiz.setAttribute('aria-label', hay
      ? `Archivo ${archivo.name} listo. Pulsa Enter para lanzarlo al aro y adjuntarlo.`
      : 'Captura o video opcional. Pulsa Enter para elegir un archivo.');
  }

  /* ── Medidas ── */
  function medir() {
    const r = raiz.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    lienzo.width = Math.round(W * DPR); lienzo.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    aroX = Math.round(W * 0.72);
    aroY = Math.round(H * 0.44);
    piso = H - 10;
    reposo = { x: 62, y: H - 108 };   // con espacio abajo y a la izquierda para jalar
    if (estado === 'vacio' || estado === 'espera') { bola.x = reposo.x; bola.y = reposo.y; }
    return true;
  }

  /* ── Bucle: solo corre mientras algo se mueve ── */
  function despertar() {
    if (raf) return;
    ultimo = performance.now();
    raf = requestAnimationFrame(cuadro);
  }
  const animando = () => ['arrastre', 'vuelo', 'canasta', 'regreso'].includes(estado) || chispas.length || letreros.length || brillo > 0 || sacudida > 0;

  /* ── Física ── */
  function chocarPunta(px, py) {
    const R = 4;
    const cx = limitar(px, bola.x - MW, bola.x + MW), cy = limitar(py, bola.y - MH, bola.y + MH);
    const d = Math.hypot(cx - px, cy - py);
    if (d >= R) return;
    let nx, ny, empuje;
    if (d < 1e-6) {
      const izq = px - (bola.x - MW), der = bola.x + MW - px, arr = py - (bola.y - MH), aba = bola.y + MH - py;
      const m = Math.min(izq, der, arr, aba);
      [nx, ny] = m === izq ? [1, 0] : m === der ? [-1, 0] : m === arr ? [0, 1] : [0, -1];
      empuje = m + R;
    } else { nx = (cx - px) / d; ny = (cy - py) / d; empuje = R - d; }
    bola.x += nx * empuje; bola.y += ny * empuje;
    const vn = bola.vx * nx + bola.vy * ny;
    if (vn < 0) { bola.vx -= 1.5 * vn * nx; bola.vy -= 1.5 * vn * ny; }
  }
  function anotar() {
    estado = 'canasta';
    canastaF = 0;
    brillo = 1; sacudida = 1;
    letreros.push({ t: 0 });
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI * (0.1 + Math.random() * 0.8), v = 2 + Math.random() * 3.2;
      chispas.push({ x: aroX + (Math.random() - 0.5) * ARO, y: aroY, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 0.7 });
    }
    pintarTexto();
    encestar(archivo);
  }
  function subpaso(f) {
    const yAntes = bola.y;
    bola.vy += G * f;
    bola.x += bola.vx * f;
    bola.y += bola.vy * f;
    if (bola.x < MW) { bola.x = MW; bola.vx = Math.abs(bola.vx) * 0.6; }
    if (bola.x > W - MW) { bola.x = W - MW; bola.vx = -Math.abs(bola.vx) * 0.6; }
    if (estado === 'vuelo') {
      // Si el centro cruza el aro entre las orillas, entra (se revisa antes de rebotar en las puntas)
      if (yAntes < aroY && bola.y >= aroY && bola.vy > 0 && Math.abs(bola.x - aroX) < ARO) anotar();
      else { chocarPunta(aroX - ARO, aroY); chocarPunta(aroX + ARO, aroY); }
    }
    if (bola.y > piso - MH) {
      bola.y = piso - MH;
      if (bola.vy > 0) bola.vy *= -REBOTE_PISO;
      bola.vx *= 0.8;
      if (Math.abs(bola.vy) < 1.2) bola.vy = 0;
      if (Math.abs(bola.vx) < 0.3) bola.vx = 0;
    }
  }
  function paso(f) {
    const n = Math.max(1, Math.ceil(Math.hypot(bola.vx, bola.vy) / 10));
    for (let i = 0; i < n; i++) subpaso(f / n);
  }

  function cuadro(t) {
    raf = 0;
    if (!raiz.isConnected) return;
    const dt = Math.min(0.05, (t - ultimo) / 1000);
    ultimo = t;
    const f = dt * 60;
    if (estado === 'vuelo') {
      vueloF += f;
      paso(f);
      bola.giro += bola.vgiro * f;
      bola.vgiro *= Math.pow(0.99, f);
      const quieto = bola.y >= piso - MH - 0.5 && bola.vy === 0 && Math.abs(bola.vx) < 0.3;
      if (quieto || vueloF > 600) { estado = 'regreso'; pintarTexto(); }
    } else if (estado === 'canasta') {
      // Entró: cae por la red y se desvanece; la cancha queda lista para otro archivo
      canastaF += f;
      paso(f);
      bola.giro += bola.vgiro * f;
      bola.alfa = limitar(1 - (canastaF - 34) / 22, 0, 1);
      if (canastaF >= 56) {
        archivo = null;
        estado = 'vacio';
        Object.assign(bola, { x: reposo.x, y: reposo.y, vx: 0, vy: 0, giro: 0, alfa: 1 });
        estela = [];
        pintarTexto();
      }
    } else if (estado === 'regreso') {
      const k = Math.min(1, 0.12 * f);
      bola.x += (reposo.x - bola.x) * k;
      bola.y += (reposo.y - bola.y) * k;
      bola.giro += (0 - bola.giro) * k;
      if (Math.hypot(reposo.x - bola.x, reposo.y - bola.y) < 0.5) {
        Object.assign(bola, { x: reposo.x, y: reposo.y, vx: 0, vy: 0, giro: 0 });
        estado = 'espera';
      }
    }
    if (estado === 'vuelo' || estado === 'canasta') estela.push({ x: bola.x, y: bola.y, a: 0.9 });
    for (const p of estela) p.a *= Math.pow(0.93, f);
    estela = estela.filter((p) => p.a > 0.04).slice(-36);
    brillo = Math.max(0, brillo - dt * 2.5);
    sacudida = Math.max(0, sacudida - dt * 1.8);
    redT += dt;
    for (const c of chispas) { c.x += c.vx * f; c.y += c.vy * f; c.vy += 0.15 * f; c.vida -= dt; }
    chispas = chispas.filter((c) => c.vida > 0);
    for (const l of letreros) l.t += dt;
    letreros = letreros.filter((l) => l.t < 0.9);
    dibujar();
    if (animando()) raf = requestAnimationFrame(cuadro);
  }

  /* ── Dibujo ── */
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function tablero(c) {
    const bw = 96, bh = 52, bx = aroX - bw / 2, by = aroY - 62;
    rr(bx + 5, by + 5, bw, bh, 7);
    ctx.fillStyle = c.tableroSombra; ctx.fill();
    const g = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    g.addColorStop(0, c.tablero[0]); g.addColorStop(1, c.tablero[1]);
    rr(bx, by, bw, bh, 7);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = c.tableroBorde; ctx.lineWidth = 1; ctx.stroke();
    rr(aroX - 21, by + 13, 42, 25, 3);
    ctx.strokeStyle = NARANJA; ctx.lineWidth = 2; ctx.stroke();
    // poste que baja hasta el piso, detrás de todo
    ctx.fillStyle = c.tableroSombra;
    ctx.fillRect(aroX + bw / 2 - 4, by + bh, 4, piso - (by + bh));
  }
  function red(c, frente) {
    const hondo = 42 + sacudida * 14;
    const brx = ARO * 0.42, bry = brx * 0.3;
    const vaiven = sacudida * Math.sin(redT * 16) * 5;
    ctx.lineWidth = frente ? 1.2 : 0.9;
    ctx.strokeStyle = frente ? c.redFrente : c.redAtras;
    const N = 12;
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2, s = Math.sin(th);
      if ((s > 0) !== frente) continue;
      ctx.beginPath();
      ctx.moveTo(aroX + ARO * Math.cos(th), aroY + ARO_RY * s);
      ctx.lineTo(aroX + brx * Math.cos(th) + vaiven, aroY + hondo + bry * s);
      ctx.stroke();
    }
    for (const t of [0.35, 0.7]) {
      const cy = aroY + hondo * t;
      const rx = ARO + (brx - ARO) * t + vaiven * t, ry = ARO_RY + (bry - ARO_RY) * t;
      ctx.beginPath();
      if (frente) ctx.ellipse(aroX, cy, rx, ry, 0, 0, Math.PI);
      else ctx.ellipse(aroX, cy, rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
  }
  function aro(frente) {
    ctx.lineCap = 'round';
    if (brillo > 0.01) { ctx.shadowColor = `rgba(255,190,110,${brillo})`; ctx.shadowBlur = 18 * brillo; }
    ctx.strokeStyle = frente ? NARANJA : '#c4541e';
    ctx.lineWidth = frente ? 4.5 : 3.2;
    ctx.beginPath();
    if (frente) ctx.ellipse(aroX, aroY, ARO, ARO_RY, 0, 0, Math.PI);
    else ctx.ellipse(aroX, aroY, ARO, ARO_RY, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    if (frente) {
      ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.ellipse(aroX, aroY - 1.3, ARO - 3, ARO_RY - 2, 0, 0.3, Math.PI - 0.3); ctx.stroke();
    }
  }
  // Guía de puntos: la trayectoria que tendría el tiro si lo sueltas ahora
  function guia() {
    let x = bola.x, y = bola.y;
    let vx = (reposo.x - bola.x) * POTENCIA, vy = (reposo.y - bola.y) * POTENCIA;
    ctx.fillStyle = 'rgba(232,100,44,.6)';
    for (let i = 1; i <= 200; i++) {
      vy += G; x += vx; y += vy;
      if (y > piso - MH || x < 0 || x > W) break;
      if (i % 4 === 0) { ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  function formaDoc(w, h) {
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2 - 11, -h / 2); ctx.lineTo(w / 2, -h / 2 + 11);
    ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.closePath();
  }
  function documento(x, y, rot) {
    const w = MW * 2, h = MH * 2;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot);
    formaDoc(w, h);
    ctx.shadowColor = 'rgba(0,0,0,.2)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#d5d9e0'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#e3e6ec';
    for (let i = 0; i < 3; i++) ctx.fillRect(-w / 2 + 7, -h / 2 + 13 + i * 6, i === 2 ? 15 : w - 14, 2.5);
    ctx.fillStyle = tinta;
    ctx.fillRect(-w / 2 + 5, h / 2 - 15, 26, 10);
    ctx.fillStyle = '#fff'; ctx.font = '700 7px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ext, -w / 2 + 18, h / 2 - 9.6);
    ctx.restore();
  }
  // Sin archivo: silueta punteada en la esquina, para que se entienda dónde aparecerá
  function fantasma(c) {
    ctx.save();
    ctx.translate(reposo.x, reposo.y);
    formaDoc(MW * 2, MH * 2);
    ctx.setLineDash([4, 4]); ctx.strokeStyle = c.fantasma; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -8); ctx.moveTo(-6, -2); ctx.lineTo(0, -8); ctx.lineTo(6, -2); ctx.stroke();
    ctx.restore();
  }
  function pelota(c) {
    const { x, y } = bola;
    ctx.globalAlpha = bola.alfa;
    if (y < piso - MH - 4) {
      const s = limitar(1 - (piso - MH - y) / 400, 0.3, 1);
      ctx.fillStyle = c.sombra;
      ctx.beginPath(); ctx.ellipse(x, piso, 20 * s, 3.5 * s, 0, 0, Math.PI * 2); ctx.fill();
    }
    documento(x, y, bola.giro);
    if (estado === 'espera' || estado === 'regreso') {
      const nombre = archivo.name.length > 22 ? `${archivo.name.slice(0, 20)}…` : archivo.name;
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = c.texto;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      const ancho = ctx.measureText(nombre).width;
      ctx.fillText(nombre, limitar(x - ancho / 2, 8, W - ancho - 8), y + MH + 6);
    }
    ctx.globalAlpha = 1;
  }
  function dibujar() {
    if (!W || !H) return;
    const c = paleta();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = c.piso;
    ctx.fillRect(0, piso, W, H - piso);
    tablero(c);
    red(c, false);
    aro(false);
    if (archivo && estado === 'arrastre') guia();
    for (const p of estela) {
      ctx.fillStyle = `rgba(232,100,44,${p.a * 0.7})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.3, 0, Math.PI * 2); ctx.fill();
    }
    if (archivo) pelota(c); else fantasma(c);
    red(c, true);
    aro(true);
    for (const ch of chispas) {
      ctx.globalAlpha = Math.max(0, ch.vida / 0.7);
      ctx.fillStyle = '#ff9a4d';
      ctx.beginPath(); ctx.arc(ch.x, ch.y, 2, 0, Math.PI * 2); ctx.fill();
    }
    for (const l of letreros) {
      const k = l.t / 0.9;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = NARANJA;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillText('¡Canasta!', aroX, Math.max(12, aroY - 78 - 18 * k));
    }
    ctx.globalAlpha = 1;
  }

  /* ── Lanzamientos ── */
  function soltar() {
    if (estado !== 'arrastre') return;
    raiz.classList.remove('agarrando');
    const dx = bola.x - reposo.x, dy = bola.y - reposo.y;
    if (Math.hypot(dx, dy) < 12) { estado = 'regreso'; despertar(); return; }
    bola.vx = -dx * POTENCIA;
    bola.vy = -dy * POTENCIA;
    bola.vgiro = bola.vx * 0.04;
    vueloF = 0;
    estado = 'vuelo';
    pintarTexto();
    despertar();
  }
  // Tiro calculado que siempre entra: sale de la esquina y cae en el centro del aro en T cuadros
  function lanzarSolo() {
    if (!archivo || estado === 'vuelo' || estado === 'canasta') return;
    if (sinMovimiento()) { const f = archivo; vaciar(); encestar(f); return; }
    const T = 42;
    Object.assign(bola, { x: reposo.x, y: reposo.y, giro: 0, alfa: 1 });
    bola.vx = (aroX - reposo.x) / T;
    bola.vy = (aroY - reposo.y - (G * T * T) / 2) / T;
    bola.vgiro = bola.vx * 0.04;
    vueloF = 0;
    estado = 'vuelo';
    pintarTexto();
    despertar();
  }

  /* ── Eventos ── */
  const punto = (e) => { const r = raiz.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const cerca = (p) => Math.hypot(p.x - bola.x, p.y - bola.y) < 34;
  const sePuedeAgarrar = () => archivo && (estado === 'espera' || estado === 'regreso');

  raiz.addEventListener('pointerdown', (e) => {
    huboArrastre = false;
    if (e.button > 0 || e.target.closest('button')) return;
    const p = punto(e);
    if (!sePuedeAgarrar() || !cerca(p)) return;
    estado = 'arrastre';
    huboArrastre = true;
    agarre = { x: bola.x - p.x, y: bola.y - p.y };
    bola.vgiro = 0;
    raiz.classList.add('agarrando');
    raiz.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    despertar();
  });
  raiz.addEventListener('pointermove', (e) => {
    const p = punto(e);
    if (estado === 'arrastre') {
      let dx = p.x + agarre.x - reposo.x, dy = p.y + agarre.y - reposo.y;
      const d = Math.hypot(dx, dy);
      if (d > JALON_MAX) { dx *= JALON_MAX / d; dy *= JALON_MAX / d; }
      bola.x = limitar(reposo.x + dx, MW, W - MW);
      bola.y = limitar(reposo.y + dy, MH, piso - MH);
      return;
    }
    raiz.classList.toggle('sobre-archivo', !!sePuedeAgarrar() && cerca(p));
  });
  raiz.addEventListener('pointerup', soltar);
  raiz.addEventListener('pointercancel', soltar);
  raiz.addEventListener('lostpointercapture', soltar);
  raiz.addEventListener('pointerleave', () => raiz.classList.remove('sobre-archivo'));
  // Clic fuera del archivo: elegir otro (no después de un jalón ni con un tiro en el aire)
  raiz.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    if (huboArrastre) { huboArrastre = false; return; }
    if (estado === 'vuelo' || estado === 'canasta') return;
    elegir();
  });
  raiz.addEventListener('keydown', (e) => {
    if (e.target !== raiz || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (archivo && estado !== 'vuelo' && estado !== 'canasta') lanzarSolo();
    else if (!archivo) elegir();
  });
  bLanzar.addEventListener('click', lanzarSolo);
  bQuitar.addEventListener('click', () => { vaciar(); raiz.focus(); });
  raiz.addEventListener('dragover', (e) => { e.preventDefault(); raiz.classList.add('arrastrando'); });
  raiz.addEventListener('dragleave', (e) => { if (!raiz.contains(e.relatedTarget)) raiz.classList.remove('arrastrando'); });
  raiz.addEventListener('drop', (e) => {
    e.preventDefault();
    raiz.classList.remove('arrastrando');
    const f = e.dataTransfer?.files?.[0];
    if (f) recibir(f);
  });

  // Tamaño y tema: se vuelve a dibujar; los observadores se sueltan cuando la cancha sale de la página
  const alCambiar = () => {
    if (!raiz.isConnected) { ro?.disconnect(); mo.disconnect(); return; }
    if (medir()) dibujar();
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(alCambiar) : null;
  ro?.observe(raiz);
  const mo = new MutationObserver(alCambiar);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  /* ── API ── */
  function cargar(f) {
    if (sinMovimiento()) { vaciar(); encestar(f); return; }
    archivo = f;
    ext = extension(f.name);
    tinta = colorEtiqueta(f);
    estela = [];
    Object.assign(bola, { x: reposo.x, y: reposo.y, vx: 0, vy: 0, giro: 0, vgiro: 0, alfa: 1 });
    estado = 'espera';
    pintarTexto();
    medir();
    dibujar();
  }
  function vaciar() {
    archivo = null;
    estado = 'vacio';
    estela = [];
    Object.assign(bola, { x: reposo.x, y: reposo.y, vx: 0, vy: 0, giro: 0, alfa: 1 });
    raiz.classList.remove('sobre-archivo', 'agarrando');
    pintarTexto();
    dibujar();
  }

  pintarTexto();
  return { el: raiz, cargar, vaciar };
}
