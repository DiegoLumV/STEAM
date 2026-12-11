// Vista previa del techo (solo dibujo SVG, sin Babylon): proyección isométrica real del techo
// con las mismas orientaciones que buildRoofGeometry en casa.js:
//  · dos aguas: cumbrera a lo largo de Z (vertientes hacia −X y +X)
//  · cuatro aguas: cumbrera sobre el eje más largo
//  · una agua: alto atrás (Z−), bajo al frente (Z+)
// Coordenadas centradas: x ∈ [−w/2, w/2], z ∈ [−d/2, d/2], y hacia arriba.

const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
const HACIA_VISTA = norm([1, 1, 1]);        // la proyección mira desde el frente-derecha y arriba
const LUZ = norm([-0.45, 1, 0.7]);

function norm(v) { const l = Math.hypot(...v) || 1; return v.map(c => c / l); }
const resta = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const centro = ps => ps.reduce((s, p) => [s[0] + p[0] / ps.length, s[1] + p[1] / ps.length, s[2] + p[2] / ps.length], [0, 0, 0]);
// Normal de Newell: robusta aunque la cara repita un vértice (pirámide de cuatro aguas con base cuadrada).
function normal(ps) {
  const n = [0, 0, 0];
  ps.forEach((a, i) => {
    const b = ps[(i + 1) % ps.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  });
  return norm(n);
}
const iso = ([x, y, z]) => [(x - z) * C30, (x + z) * S30 - y];

function rgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
function tono(hex, f) {                      // f < 1 oscurece, f > 1 aclara hacia blanco
  return 'rgb(' + rgb(hex).map(c => Math.round(f <= 1 ? c * f : c + (255 - c) * (f - 1))).join(',') + ')';
}

// Sólido del techo: lista de caras (polígonos 3D). `cubierta` marca las caras que llevan el material.
function solido(forma, w, d, h) {
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  if (forma === 'plano') {
    const t = Math.max(0.25, Math.min(w, d) * 0.035);
    const A = [x0, 0, z0], B = [x1, 0, z0], C = [x1, 0, z1], D = [x0, 0, z1];
    const At = [x0, t, z0], Bt = [x1, t, z0], Ct = [x1, t, z1], Dt = [x0, t, z1];
    return [
      { ps: [At, Bt, Ct, Dt], cubierta: true },
      { ps: [D, C, Ct, Dt] }, { ps: [A, B, Bt, At] },
      { ps: [B, C, Ct, Bt] }, { ps: [A, D, Dt, At] }
    ];
  }
  if (forma === 'dos_aguas') {
    const Rf = [0, h, z1], Rb = [0, h, z0];
    return [
      { ps: [[x0, 0, z0], [x0, 0, z1], Rf, Rb], cubierta: true },
      { ps: [[x1, 0, z0], Rb, Rf, [x1, 0, z1]], cubierta: true },
      { ps: [[x0, 0, z1], [x1, 0, z1], Rf] },
      { ps: [[x0, 0, z0], Rb, [x1, 0, z0]] }
    ];
  }
  if (forma === 'cuatro_aguas') {
    const largoX = w >= d, r = (largoX ? d : w) / 2;
    const R1 = largoX ? [x0 + r, h, 0] : [0, h, z0 + r];
    const R2 = largoX ? [x1 - r, h, 0] : [0, h, z1 - r];
    const A = [x0, 0, z0], B = [x1, 0, z0], C = [x1, 0, z1], D = [x0, 0, z1];
    return largoX ? [
      { ps: [A, B, R2, R1], cubierta: true }, { ps: [D, R1, R2, C], cubierta: true },
      { ps: [A, R1, D], cubierta: true }, { ps: [B, C, R2], cubierta: true }
    ] : [
      { ps: [A, R1, R2, D], cubierta: true }, { ps: [B, C, R2, R1], cubierta: true },
      { ps: [A, B, R1], cubierta: true }, { ps: [D, R2, C], cubierta: true }
    ];
  }
  // una_agua
  const Ah = [x0, h, z0], Bh = [x1, h, z0];
  return [
    { ps: [Ah, Bh, [x1, 0, z1], [x0, 0, z1]], cubierta: true },
    { ps: [[x0, 0, z0], [x1, 0, z0], Bh, Ah] },
    { ps: [[x0, 0, z0], Ah, [x0, 0, z1]] },
    { ps: [[x1, 0, z0], [x1, 0, z1], Bh] }
  ];
}

// Corte de un polígono convexo con el plano f(p) = c → segmento (o null).
function corte(ps, f, c) {
  const out = [];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i], b = ps[(i + 1) % ps.length], fa = f(a) - c, fb = f(b) - c;
    if ((fa < 0) !== (fb < 0) && fa !== fb) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out.length >= 2 ? [out[0], out[1]] : null;
}

// Líneas del material sobre una cara de cubierta, en 3D (siguen la pendiente).
function texturaCara(ps, n, mat) {
  if (mat === 'concreto') return [];
  const llano = Math.abs(n[1]) > 0.995;
  // dirección del alero (horizontal dentro de la cara) y dirección de la pendiente
  let alero = llano ? [1, 0, 0] : norm(cruz(n, [0, 1, 0]));
  const subida = norm(cruz(alero, n));
  const filas = mat === 'lamina' ? alero : subida;   // la lámina lleva costillas a lo largo de la pendiente
  const f = p => punto(p, filas);
  const vals = ps.map(f), lo = Math.min(...vals), hi = Math.max(...vals);
  const paso = mat === 'teja' ? 0.45 : mat === 'madera' ? 0.6 : 0.7;
  const segs = [];
  for (let c = lo + paso; c < hi - paso * 0.3; c += paso) {
    const s = corte(ps, f, c);
    if (s) segs.push(s);
  }
  return segs;
}

function cota(a, b, texto, clase, desplaz) {
  const [ax, ay] = a, [bx, by] = b;
  const mx = (ax + bx) / 2 + desplaz[0], my = (ay + by) / 2 + desplaz[1];
  const ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
  const rot = Math.abs(ang) > 90 ? ang + 180 : ang;
  return `<g class="tv-cota ${clase}">
    <line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" marker-start="url(#tv-flecha)" marker-end="url(#tv-flecha)"/>
    <text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" transform="rotate(${rot.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)})" text-anchor="middle">${texto}</text>
  </g>`;
}

/**
 * Devuelve el contenido SVG (sin la etiqueta <svg>) y el viewBox para la vista previa del techo.
 * @param {{w:number,d:number,h:number,forma:string,color:string,mat:string,rotulo:string}} o
 */
export function svgVistaTecho({ w, d, h, forma, color, mat, rotulo }) {
  const caras = solido(forma, w, d, h);
  const cen = centro(caras.flatMap(c => c.ps));
  const visibles = [];
  for (const c of caras) {
    let n = normal(c.ps);
    if (punto(n, resta(centro(c.ps), cen)) < 0) n = n.map(v => -v);
    const vis = punto(n, HACIA_VISTA);
    if (vis > 1e-4) visibles.push({ ...c, n, prof: punto(centro(c.ps), HACIA_VISTA) });
  }
  visibles.sort((a, b) => a.prof - b.prof);

  // Cotas en 3D, separadas del sólido
  const o = Math.max(w, d) * 0.09;
  const conAltura = forma !== 'plano';
  const cotas3d = [
    { a: [-w / 2, 0, d / 2 + o], b: [w / 2, 0, d / 2 + o], txt: `${w.toFixed(1)} m`, cls: 'ancho' },
    { a: [w / 2 + o, 0, d / 2], b: [w / 2 + o, 0, -d / 2], txt: `${d.toFixed(1)} m`, cls: 'largo' }
  ];
  let guia = null;                           // línea de referencia desde la cumbrera hasta la cota de altura
  if (conAltura) {
    if (forma === 'una_agua') {                // borde alto atrás: la cota va detrás de la esquina derecha
      const zc = -d / 2 - o;
      guia = [[w / 2, h, -d / 2], [w / 2, h, zc - o * 0.25]];
      cotas3d.push({ a: [w / 2, 0, zc], b: [w / 2, h, zc], txt: `h ${h.toFixed(1)} m`, cls: 'alto' });
    } else {                                  // cumbrera: la cota va a la izquierda, fuera del techo
      const zc = forma === 'dos_aguas' ? d / 2 : 0;
      const xc = -w / 2 - o;
      const cima = forma === 'dos_aguas' ? [0, h, zc] : (w >= d ? [-w / 2 + d / 2, h, 0] : [0, h, -d / 2 + w / 2]);
      guia = [cima, [xc - o * 0.25, h, zc]];
      cotas3d.push({ a: [xc, 0, zc], b: [xc, h, zc], txt: `h ${h.toFixed(1)} m`, cls: 'alto' });
    }
  }

  // Encaje: todos los puntos proyectados dentro del lienzo
  const W = 260, H = 150, PIE = 22, M = 18;
  const todos = [...caras.flatMap(c => c.ps), ...cotas3d.flatMap(c => [c.a, c.b]), ...(guia || [])].map(iso);
  const xs = todos.map(p => p[0]), ys = todos.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const k = Math.min((W - 2 * M) / (maxX - minX || 1), (H - PIE - 2 * M) / (maxY - minY || 1));
  const ox = (W - (maxX - minX) * k) / 2 - minX * k, oy = M + (H - PIE - 2 * M - (maxY - minY) * k) / 2 - minY * k;
  const P = p => { const [x, y] = iso(p); return [x * k + ox, y * k + oy]; };
  const pts = ps => ps.map(p => P(p).map(v => v.toFixed(1)).join(',')).join(' ');

  // Sombra en el suelo (huella del techo)
  const huella = [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0, d / 2], [-w / 2, 0, d / 2]];
  let s = `<defs>
    <marker id="tv-flecha" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M0,0 L6,3 L0,6 z" class="tv-flecha"/>
    </marker>
    <filter id="tv-difuso" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
  </defs>
  <polygon class="tv-sombra" points="${pts(huella)}" transform="translate(4 5)" filter="url(#tv-difuso)"/>
  <polygon class="tv-huella" points="${pts(huella)}"/>`;

  s += '<g class="tv-solido">';
  for (const c of visibles) {
    const luz = 0.62 + 0.5 * Math.max(0, punto(c.n, LUZ));
    const relleno = c.cubierta ? tono(color, luz) : tono(color, luz * 0.78);
    s += `<polygon class="tv-cara${c.cubierta ? ' cubierta' : ''}" points="${pts(c.ps)}" fill="${relleno}"/>`;
    if (c.cubierta) {
      for (const [a, b] of texturaCara(c.ps, c.n, mat)) {
        const [ax, ay] = P(a), [bx, by] = P(b);
        s += `<line class="tv-textura ${mat}" x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}"/>`;
      }
    }
  }
  s += '</g>';

  // Cumbrera resaltada
  if (forma === 'dos_aguas') s += `<polyline class="tv-cumbrera" points="${pts([[0, h, -d / 2], [0, h, d / 2]])}"/>`;
  if (forma === 'cuatro_aguas') {
    const r = Math.min(w, d) / 2;
    const seg = w >= d ? [[-w / 2 + r, h, 0], [w / 2 - r, h, 0]] : [[0, h, -d / 2 + r], [0, h, d / 2 - r]];
    s += `<polyline class="tv-cumbrera" points="${pts(seg)}"/>`;
  }

  if (guia) s += `<polyline class="tv-guia" points="${pts(guia)}"/>`;
  for (const c of cotas3d) {
    const a = P(c.a), b = P(c.b);
    const dsp = c.cls === 'ancho' ? [-6, 12] : c.cls === 'largo' ? [6, 12] : [forma === 'una_agua' ? 12 : -5, 0];
    s += cota(a, b, c.txt, c.cls, dsp);
  }
  s += `<text class="tv-rotulo" x="${W / 2}" y="${H - 7}" text-anchor="middle">${rotulo}</text>`;
  return { viewBox: `0 0 ${W} ${H}`, contenido: s };
}
