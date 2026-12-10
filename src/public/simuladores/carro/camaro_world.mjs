// =====================================================================================
// camaro_world.mjs - Mundo de conduccion (v7.7): carretera recta infinita con paisaje mejorado, humo y huellas de llanta.
//
// DISENO: el Camaro permanece en el ORIGEN de la escena (asi no se tocan sombras, luces ni piezas 3D) y se mueve el MUNDO:
//   coordenadas del vehiculo (X adelante, Y izquierda, psi) -> escena (x = Y, z = X). Para que el auto quede en el origen mirando +Z,
//   el grupo `world` se gira rotation.y = -psi y se traslada por -R(-psi)*(Y,0,X). Todo lo que viva en `world` usa coordenadas
//   locales (Y, h, X) = (lateral izquierdo, altura, longitudinal) del plano de la fisica.
//
// v7.7 - PAISAJE BONITO Y LIGERO (sin trafico, sin rivales, sin pistas extra):
//   · Cada especie (pino, arbol frondoso, arbol de otono, arbusto, matas con flores, nube, cerro, montana) es UNA malla
//     instanciada con colores por vertice horneados (tronco, copa, sombra falsa en la base): 1 llamada de dibujo por especie.
//   · Nada del paisaje proyecta ni recibe sombra dinamica; la "sombra" de cada arbol es un disco oscuro horneado en su base.
//   · Los objetos se RECICLAN alrededor del auto por celdas: el costo no crece con la distancia recorrida.
//   · Sin cubos sueltos: todo se agrupa por especie (antes habia cientos de cajas y daba lag).
// =====================================================================================
const B3 = window.B3;

export const LANE_W = 3.7, QUARTER_MILE_M = 402.336;

// ------------------------------------------------------------------------------------------ texturas
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new B3.CanvasTexture(c); t.encoding = B3.sRGBEncoding; t.anisotropy = 8; t.wrapS = t.wrapT = B3.RepeatWrapping; if (repeat) t.repeat.set(repeat[0], repeat[1]); return t;
}
function noise(g, w, h, base, amp, n, sizeMax = 2.2) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = Math.random(); const a = (v - 0.5) * amp; g.fillStyle = `rgba(${a > 0 ? 255 : 0},${a > 0 ? 255 : 0},${a > 0 ? 255 : 0},${Math.abs(a) / 255})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * sizeMax, 1 + Math.random() * sizeMax); }
}
/** manchas suaves que se repiten sin costura (se dibujan 9 veces desplazadas) */
function blobs(g, w, h, n, colors, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = rMin + Math.random() * (rMax - rMin), col = colors[i % colors.length];
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); }
  }
}
const PERIOD = 12;      // m: longitud del patron de la carretera (rayas discontinuas)
function roadTexture() {
  // 512 x 512: super ligero en VRAM y GPU, 100% opaco para optimizar el Early-Z buffer
  const W = 14.8;
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#35373b'; g.fillRect(0, 0, w, h);
    blobs(g, w, h, 10, ['rgba(20,20,22,0.22)', 'rgba(70,70,74,0.18)'], 30, 90);   // parches de asfalto viejo/nuevo
    noise(g, w, h, 'rgba(0,0,0,0)', 40, 14000, 2.0);
    // rodadas de neumaticos tenues
    for (const cx of [-3.7, 0, 3.7]) for (const dx of [-0.85, 0.85]) {
      const x = (cx + dx + W / 2) / W * w; const gr = g.createLinearGradient(x - 16, 0, x + 16, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - 16, 0, 32, h);
    }
    const mx = (m) => (m + W / 2) / W * w, lw = Math.max(3, 0.15 / W * w);
    g.fillStyle = '#e8e8e0'; for (const m of [-5.55, 5.55]) g.fillRect(mx(m) - lw / 2, 0, lw, h);           // bordes continuos
    for (const m of [-1.85, 1.85]) { g.fillRect(mx(m) - lw / 2, h * 0.04, lw, h * 0.3); g.fillRect(mx(m) - lw / 2, h * 0.54, lw, h * 0.3); }   // carriles
    // vibradores (bandas sonoras) junto al borde
    g.fillStyle = 'rgba(255,255,255,0.10)'; for (let y = 0; y < h; y += 16) for (const m of [-6.3, 6.3]) g.fillRect(mx(m) - 6, y, 12, 6);
  });
}
function grassTexture(rep) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#4a6b33'; g.fillRect(0, 0, w, h);
    blobs(g, w, h, 26, ['rgba(110,140,60,0.35)', 'rgba(40,70,30,0.35)', 'rgba(140,135,70,0.22)'], 40, 130);   // zonas mas secas / mas verdes
    noise(g, w, h, 'rgba(0,0,0,0)', 70, 40000, 2.6);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${90 + Math.random() * 50},${115 + Math.random() * 50},${45},0.28)`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 5 + Math.random() * 8); }
  }, rep);
}
function gravelTexture(rep) {
  return canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#7d6c52'; g.fillRect(0, 0, w, h); blobs(g, w, h, 8, ['rgba(70,95,45,0.4)', 'rgba(140,128,105,0.3)'], 20, 60); noise(g, w, h, 'rgba(0,0,0,0)', 110, 14000, 2.5); }, rep);
}
function railTexture() { return canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a8086'; g.fillRect(0, h * 0.18, w, 3); g.fillRect(0, h * 0.82, w, 3); g.fillStyle = '#3b3f44'; g.fillRect(w * 0.48, 0, 8, h); }); }
function smokeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 12; i++) { const x = 30 + Math.random() * 68, y = 30 + Math.random() * 68, r = 14 + Math.random() * 22, g2 = g.createRadialGradient(x, y, 0, x, y, r); g2.addColorStop(0, 'rgba(255,255,255,0.22)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = g2; g.fillRect(0, 0, 128, 128); }
  const t = new B3.CanvasTexture(c); return t;
}
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ------------------------------------------------------------------------------------------ geometria horneada (colores por vertice)
/**
 * Fusiona piezas en UNA geometria con color por vertice. parts: [{ g, c: 0xRRGGBB, ao: [abajo, arriba] }]
 * `ao` oscurece la parte baja de cada pieza (oclusion ambiental falsa): da volumen sin luces ni sombras extra.
 */
function bake(parts) {
  let nv = 0, ni = 0; for (const p of parts) { nv += p.g.attributes.position.count; ni += p.g.index ? p.g.index.count : p.g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni); let ov = 0, oi = 0;
  const col = new B3.Color();
  for (const { g, c, ao = [0.7, 1.05] } of parts) {
    const pa = g.attributes.position, na = g.attributes.normal, n = pa.count; let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { const y = pa.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
    col.setHex(c);
    for (let i = 0; i < n; i++) {
      const k = (ov + i) * 3, y = pa.getY(i), t = y1 > y0 ? (y - y0) / (y1 - y0) : 1, f = ao[0] + (ao[1] - ao[0]) * t;
      P[k] = pa.getX(i); P[k + 1] = y; P[k + 2] = pa.getZ(i); N[k] = na.getX(i); N[k + 1] = na.getY(i); N[k + 2] = na.getZ(i);
      C[k] = Math.min(1, col.r * f); C[k + 1] = Math.min(1, col.g * f); C[k + 2] = Math.min(1, col.b * f);
    }
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) I[oi + i] = a[i] + ov; oi += a.length; } else { for (let i = 0; i < n; i++) I[oi + i] = ov + i; oi += n; }
    ov += n; g.dispose && g.dispose();
  }
  const G = new B3.BufferGeometry(); G.setAttribute('position', new B3.BufferAttribute(P, 3)); G.setAttribute('normal', new B3.BufferAttribute(N, 3)); G.setAttribute('color', new B3.BufferAttribute(C, 3)); G.setIndex(new B3.BufferAttribute(I, 1));
  G.computeBoundingSphere && G.computeBoundingSphere(); return G;
}
const at = (g, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) => { if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
const sombra = (r) => ({ g: at(new B3.CircleGeometry(r, 12).rotateX(-Math.PI / 2), 0, 0.03, 0), c: 0x24331a, ao: [1, 1] });   // "sombra" pintada en el pasto
function geoPino() {
  return bake([sombra(1.7),
    { g: at(new B3.CylinderGeometry(0.11, 0.2, 1.6, 6), 0, 0.8, 0), c: 0x5a3c26 },
    { g: at(new B3.ConeGeometry(1.55, 2.5, 8), 0, 2.15, 0), c: 0x1e4a2a, ao: [0.55, 1.0] },
    { g: at(new B3.ConeGeometry(1.18, 2.1, 8), 0, 3.25, 0, 1, 1, 1, 0.4), c: 0x245a33, ao: [0.6, 1.05] },
    { g: at(new B3.ConeGeometry(0.78, 1.7, 8), 0, 4.3, 0, 1, 1, 1, 0.8), c: 0x2d6b3e, ao: [0.65, 1.15] }]);
}
function geoFrondoso(c1, c2, c3) {
  return bake([sombra(2.0),
    { g: at(new B3.CylinderGeometry(0.13, 0.24, 2.4, 6), 0, 1.2, 0), c: 0x5b4130 },
    { g: at(new B3.CylinderGeometry(0.05, 0.09, 1.2, 5).rotateZ(-0.6), 0.4, 2.2, 0), c: 0x5b4130 },
    { g: at(new B3.SphereGeometry(1.45, 9, 6), 0, 3.0, 0, 1, 0.85, 1), c: c1, ao: [0.6, 1.05] },
    { g: at(new B3.SphereGeometry(1.05, 8, 6), 0.95, 2.75, 0.35, 1, 0.85, 1), c: c2, ao: [0.6, 1.05] },
    { g: at(new B3.SphereGeometry(1.0, 8, 6), -0.85, 2.85, -0.4, 1, 0.85, 1), c: c2, ao: [0.6, 1.05] },
    { g: at(new B3.SphereGeometry(0.95, 8, 6), 0.1, 3.85, 0.1, 1, 0.85, 1), c: c3, ao: [0.75, 1.15] }]);
}
function geoArbusto() {
  return bake([sombra(0.9),
    { g: at(new B3.SphereGeometry(0.62, 8, 5), 0, 0.42, 0, 1, 0.75, 1), c: 0x3a6a2a, ao: [0.55, 1.05] },
    { g: at(new B3.SphereGeometry(0.48, 7, 5), 0.5, 0.34, 0.15, 1, 0.75, 1), c: 0x447a30, ao: [0.55, 1.05] },
    { g: at(new B3.SphereGeometry(0.44, 7, 5), -0.45, 0.32, -0.12, 1, 0.75, 1), c: 0x35612a, ao: [0.55, 1.05] }]);
}
function geoMata() {   // matas de pasto alto con flores silvestres (amarillas, blancas y moradas)
  const p = [];
  for (let i = 0; i < 5; i++) { const a = i * 1.26; p.push({ g: at(new B3.ConeGeometry(0.05, 0.55 + (i % 3) * 0.12, 3), Math.cos(a) * 0.12, 0.3, Math.sin(a) * 0.12), c: 0x5f8a36, ao: [0.6, 1.1] }); }
  [[0xf2d23a, 0.2, 0.62, 0.05], [0xffffff, -0.15, 0.55, 0.12], [0xa96ad6, 0.05, 0.7, -0.16]].forEach(([c, x, y, z]) => p.push({ g: at(new B3.SphereGeometry(0.06, 5, 3), x, y, z), c, ao: [1, 1] }));
  return bake(p);
}
function geoNube() {
  return bake([[0, 0, 0, 1], [1.1, -0.15, 0.2, 0.75], [-1.05, -0.2, -0.1, 0.7], [0.4, 0.4, -0.2, 0.7], [-0.4, 0.3, 0.3, 0.6]].map(([x, y, z, r]) => ({ g: at(new B3.SphereGeometry(r, 9, 6), x, y, z), c: 0xffffff, ao: [0.78, 1.0] })));
}
function geoCerro(cBase, cTop, nieve) {
  const g = new B3.ConeGeometry(1, 1, 9, 3); const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); if (y > -0.49 && y < 0.49) { const k = 1 + (hash(i * 3.1) - 0.5) * 0.35; pa.setX(i, pa.getX(i) * k); pa.setZ(i, pa.getZ(i) * k); } }   // ladera irregular
  g.computeVertexNormals();
  const G = bake([{ g, c: cBase, ao: [0.75, 1.0] }]);
  // degradado de altura (base -> cima) y cima nevada en las montanas lejanas
  const P = G.attributes.position, C = G.attributes.color, a = new B3.Color(cBase), b = new B3.Color(cTop), w = new B3.Color(0xf2f5f8);
  for (let i = 0; i < P.count; i++) { const t = P.getY(i) + 0.5, c = a.clone().lerp(b, t); if (nieve && t > 0.78) c.lerp(w, Math.min(1, (t - 0.78) / 0.12)); C.setXYZ(i, c.r, c.g, c.b); }
  return G;
}
const matVC = (extra = {}) => new B3.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, ...extra });

// ------------------------------------------------------------------------------------------ MUNDO
export class DriveWorld {
  constructor(scene) {
    this.scene = scene; this.root = new B3.Group(); this.root.name = 'drive-world'; this.root.visible = false; scene.add(this.root);
    this.world = new B3.Group(); this.root.add(this.world);           // se mueve/gira con el vehiculo
    this.mode = 'highway'; this.pose = { X: 0, Y: 0, psi: 0 }; this.tod = 'day';
    this.traffic = []; this.opps = []; this.debris = []; this.trafficOn = false; this.near = 0; this.hits = 0;
    this._ejeY = new B3.Vector3(0, 1, 0); this._tPos = new B3.Vector3();
    this._m = new B3.Matrix4(); this._q = new B3.Quaternion(); this._s = new B3.Vector3(); this._p = new B3.Vector3();
    this._build();
  }
  // ---------------------------------------------------------------- construccion
  _build() {
    const W = this.world;
    // suelo infinito: pasto con manchas (sin sombras)
    this.grassTex = grassTexture([180, 180]); this.ground = new B3.Mesh(new B3.PlaneGeometry(1600, 1600), new B3.MeshStandardMaterial({ map: this.grassTex, roughness: 1, metalness: 0 })); this.ground.rotation.x = -Math.PI / 2; this.ground.position.y = -0.02; W.add(this.ground);
    // acotamiento de grava bajo la carretera (20 m de ancho)
    this.gravelTex = gravelTexture([6, 600 / 6]); this.shoulder = new B3.Mesh(new B3.PlaneGeometry(21, 600), new B3.MeshStandardMaterial({ map: this.gravelTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    this.shoulder.rotation.x = -Math.PI / 2; this.shoulder.position.y = 0.0; this.shoulderGroup = new B3.Group(); this.shoulderGroup.add(this.shoulder); W.add(this.shoulderGroup);
    // carretera
    this.roadTex = roadTexture(); this.roadTex.repeat.set(1, 600 / PERIOD); this.roadTex.wrapS = B3.ClampToEdgeWrapping;
    this.roadMat = new B3.MeshStandardMaterial({ map: this.roadTex, roughness: 0.9, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.road = new B3.Mesh(new B3.PlaneGeometry(14.8, 600), this.roadMat); this.road.rotation.x = -Math.PI / 2; this.road.position.y = 0.005; this.road.frustumCulled = false;
    this.roadGroup = new B3.Group(); this.roadGroup.add(this.road); W.add(this.roadGroup);
    // guardarrieles (largos que siguen al auto) + postes instanciados
    this.railTex = railTexture(); this.railTex.repeat.set(600 / 4, 1);
    const railMat = new B3.MeshStandardMaterial({ map: this.railTex, metalness: 0.6, roughness: 0.45 }); this.rails = [];
    for (const sx of [-1, 1]) { const r = new B3.Mesh(new B3.BoxGeometry(0.14, 0.34, 600), railMat); r.position.set(sx * 7.65, 0.58, 0); W.add(r); this.rails.push(r); const posts = new B3.InstancedMesh(new B3.BoxGeometry(0.1, 0.62, 0.1), new B3.MeshStandardMaterial({ color: 0x555a60 }), 150); posts.userData.side = sx; W.add(posts); this.rails.push(posts); }
    // cerca de madera del rancho (2 travesanos largos por lado + postes instanciados)
    const wood = new B3.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.95 }); this.fence = [];
    for (const sx of [-1, 1]) for (const y of [0.55, 0.95]) { const r = new B3.Mesh(new B3.BoxGeometry(0.06, 0.1, 600), wood); r.position.set(sx * 13.5, y, 0); W.add(r); this.fence.push(r); }
    this.fencePosts = new B3.InstancedMesh(new B3.CylinderGeometry(0.06, 0.07, 1.2, 5), wood, 200); W.add(this.fencePosts);
    // postes de luz (de noche iluminan la via con su cabeza emisiva)
    this.NL = 22; const poleM = new B3.MeshStandardMaterial({ color: 0x777c82, metalness: 0.7, roughness: 0.4 }), headM = new B3.MeshBasicMaterial({ color: 0xffe9b0 });
    this.poles = new B3.InstancedMesh(new B3.CylinderGeometry(0.07, 0.1, 9, 8), poleM, this.NL); W.add(this.poles);
    this.arms = new B3.InstancedMesh(new B3.BoxGeometry(2.4, 0.1, 0.14), poleM, this.NL); W.add(this.arms);
    this.lampHeads = new B3.InstancedMesh(new B3.BoxGeometry(0.7, 0.1, 0.3), headM, this.NL); W.add(this.lampHeads);
    this.kmSigns = new B3.InstancedMesh(new B3.BoxGeometry(0.9, 0.55, 0.08), new B3.MeshStandardMaterial({ color: 0x1b7a3c, roughness: 0.5 }), 12); W.add(this.kmSigns);
    this.kmPosts = new B3.InstancedMesh(new B3.CylinderGeometry(0.04, 0.04, 2, 6), poleM, 12); W.add(this.kmPosts);
    // vegetacion: una malla instanciada por especie (colores horneados)
    const veg = matVC();
    // n: instancias; cell: metros por celda; near/far: distancia lateral desde el centro de la via; back: celdas detras del auto; skip: claros
    this.species = [
      { key: 'pino', geo: geoPino(), n: 64, cell: 19, near: 15, far: 85, back: 6, s0: 0.85, s1: 1.6, skip: 0.18 },
      { key: 'frondoso', geo: geoFrondoso(0x3f7a2e, 0x4b8a35, 0x5d9e40), n: 52, cell: 23, near: 16, far: 90, back: 5, s0: 0.8, s1: 1.5, skip: 0.2 },
      { key: 'otono', geo: geoFrondoso(0xc0702a, 0xd48f34, 0xe2b24a), n: 18, cell: 64, near: 18, far: 70, back: 2, s0: 0.9, s1: 1.4, skip: 0.1 },
      { key: 'arbusto', geo: geoArbusto(), n: 80, cell: 15, near: 10.5, far: 40, back: 8, s0: 0.7, s1: 1.5, skip: 0.15 },
      { key: 'mata', geo: geoMata(), n: 150, cell: 5.5, near: 9.2, far: 22, back: 12, s0: 0.8, s1: 1.4, skip: 0.1 },
    ];
    for (const sp of this.species) { sp.mesh = new B3.InstancedMesh(sp.geo, veg, sp.n); sp.mesh.name = 'veg_' + sp.key; W.add(sp.mesh); }
    // cerros verdes (medio) y montanas azuladas con nieve (fondo)
    this.NM = 14; this.hills = new B3.InstancedMesh(geoCerro(0x3f5a30, 0x7d9658, false), matVC(), this.NM); W.add(this.hills);
    this.NF = 10; this.mountains = new B3.InstancedMesh(geoCerro(0x4d5d72, 0x8d9db2, true), matVC(), this.NF); W.add(this.mountains);
    // nubes: sin niebla para que se vean contra el cielo
    this.NC = 16; this.cloudMat = matVC({ fog: false, emissive: new B3.Color(0x6f7a88), roughness: 1 }); this.clouds = new B3.InstancedMesh(geoNube(), this.cloudMat, this.NC); this.clouds.frustumCulled = false; W.add(this.clouds); this._cloudDrift = 0;
    // humo + huellas
    this.smoke = new Smoke(); W.add(this.smoke.points); this.skids = new Skids(); W.add(this.skids.mesh);
    // objetos sueltos en el camino (ponchaduras)
    this._debrisMesh = new B3.InstancedMesh(new B3.BoxGeometry(0.34, 0.07, 0.07), new B3.MeshStandardMaterial({ color: 0x777777, metalness: 0.7, roughness: 0.5 }), 24); this._debrisMesh.count = 0; W.add(this._debrisMesh);
    this.W = W; this.setMode('highway');
  }
  // ---------------------------------------------------------------- compatibilidad (v7.7: ya no hay arrancon, pista 360, trafico ni rivales)
  treeLights() { }
  initTraffic() { }
  addOpponent() { return null; }
  clearOpponents() { }
  setMode(m) { this.mode = 'highway'; this.skids.clear(); this._lastCell = null; }
  resetTraffic(carX) { this.near = 0; this.hits = 0; this._spawnDebris(carX); this._lastCell = null; }
  _spawnDebris(carX) { this.debris = []; for (let i = 0; i < 16; i++) this.debris.push({ X: carX + 250 + i * 180 + hash(i + 9) * 80, Y: (Math.floor(hash(i + 20) * 3) - 1) * LANE_W + (hash(i) - 0.5) * 2.4, a: hash(i + 5) * 6.28, hit: false }); }
  collisions() { return null; }
  // ---------------------------------------------------------------- actualizacion
  /** pose del jugador (coordenadas de la fisica) -> mueve el mundo; recicla objetos */
  update(dt, pose, vehicle, opts = {}) {
    this.pose = pose; const { X, Y, psi } = pose;
    this.world.rotation.y = -psi; const t = this._tPos.set(Y, 0, X).applyAxisAngle(this._ejeY, -psi).negate(); this.world.position.copy(t);
    const snap = (v, p) => Math.round(v / p) * p;
    this.roadGroup.position.set(0, 0, snap(X, PERIOD)); this.shoulderGroup.position.set(0, 0, snap(X, 6));
    this.ground.position.set(snap(Y, 20), -0.02, snap(X, 20));
    for (const r of this.rails) { if (r.isInstancedMesh) continue; r.position.z = snap(X, 4); }
    for (const r of this.fence) r.position.z = snap(X, 3);
    // nubes: avanzan despacio con el viento (se reacomodan cada 2 s, no cada cuadro)
    this._cloudDrift += dt * 2.2; this._cloudT = (this._cloudT || 0) + dt; if (this._cloudT > 2 || !this._cloudsOk) { this._cloudT = 0; this._placeClouds(X); }
    const night = !!opts.night; if (this._night !== night) { this._night = night; this.cloudMat.emissive.setHex(night ? 0x0a0d14 : 0x6f7a88); }
    this._recycle(X, Y);
    this.smoke.update(dt); this.skids.update();
  }
  _spinWheels() { }
  _placeClouds(X) {
    const m = this._m, q = this._q, s = this._s, p = this._p, c0 = Math.floor(X / 160);
    for (let i = 0; i < this.NC; i++) {
      const gi = c0 + (i >> 1) - 2, side = i & 1 ? 1 : -1, h = hash(gi * 7 + i), sc = 14 + h * 22;
      q.setFromAxisAngle(this._ejeY, hash(gi + i) * 3);
      m.compose(p.set(side * (60 + hash(gi * 3 + i) * 380), 95 + hash(gi * 5 + i) * 70, gi * 160 + hash(gi * 11) * 120 + this._cloudDrift), q, s.set(sc, sc * 0.42, sc * 0.8)); this.clouds.setMatrixAt(i, m);
    }
    this.clouds.instanceMatrix.needsUpdate = true; this._cloudsOk = true;
  }
  _recycle(X, Y) {
    // cuantizado a celdas de 25 m: solo se recalcula cuando el auto cambia de celda
    const cell = Math.floor(X / 25); if (cell === this._lastCell) return; this._lastCell = cell;
    const m = this._m, q = this._q, s = this._s, p = this._p, up = this._ejeY;
    // postes de luz cada 50 m, alternando lados
    const p0 = Math.floor(X / 50) * 50;
    for (let i = 0; i < this.NL; i++) { const x = p0 + (i - 8) * 50, side = i % 2 ? 1 : -1; q.identity();
      m.compose(p.set(side * 8.6, 4.5, x), q, s.set(1, 1, 1)); this.poles.setMatrixAt(i, m);
      q.setFromAxisAngle(up, Math.PI / 2); m.compose(p.set(side * 7.4, 9.0, x), q, s.set(1, 1, 1)); this.arms.setMatrixAt(i, m); this.lampHeads.setMatrixAt(i, m.compose(p.set(side * 6.4, 8.9, x), q, s.set(1, 1, 1))); }
    [this.poles, this.arms, this.lampHeads].forEach((o) => (o.instanceMatrix.needsUpdate = true));
    // postes del guardarriel cada 4 m y de la cerca cada 3 m
    const r0 = Math.floor(X / 4) * 4;
    for (const r of this.rails) if (r.isInstancedMesh) { for (let i = 0; i < 150; i++) { m.compose(p.set(r.userData.side * 7.65, 0.31, r0 + (i - 50) * 4), q.identity(), s.set(1, 1, 1)); r.setMatrixAt(i, m); } r.instanceMatrix.needsUpdate = true; }
    const f0 = Math.floor(X / 3) * 3;
    for (let i = 0; i < 200; i++) { m.compose(p.set((i & 1 ? 1 : -1) * 13.5, 0.6, f0 + ((i >> 1) - 30) * 3), q.identity(), s.set(1, 1, 1)); this.fencePosts.setMatrixAt(i, m); } this.fencePosts.instanceMatrix.needsUpdate = true;
    // vegetacion por especie: posicion, giro, escala y claros deterministas segun la celda global (siempre igual al regresar)
    for (const sp of this.species) {
      const t0 = Math.floor(X / sp.cell), seed = sp.key.length * 13.7;
      for (let i = 0; i < sp.n; i++) {
        const gi = t0 + (i >> 1) - sp.back, side = i & 1 ? 1 : -1, hx = hash(gi * 2.3 + side + seed), hz = hash(gi * 5.1 + side * 3 + seed), hs = hash(gi * 7.7 + side * 5 + seed);
        // bosquecitos: la densidad sube y baja a lo largo del camino (ruido lento)
        const dens = 0.5 + 0.5 * Math.sin(gi * sp.cell / 90 + side * 1.7 + seed);
        if (hash(gi * 9.3 + side * 7 + seed) < sp.skip + (1 - dens) * 0.35) { m.compose(p.set(0, -60, 0), q.identity(), s.set(0.001, 0.001, 0.001)); sp.mesh.setMatrixAt(i, m); continue; }
        const off = sp.near + Math.pow(hx, 1.6) * (sp.far - sp.near), z = gi * sp.cell + hz * sp.cell, sc = sp.s0 + hs * (sp.s1 - sp.s0);
        // no plantar sobre la cerca ni sobre el guardarriel
        const offOk = Math.abs(off - 13.5) < 0.8 ? off + 1.6 : off;
        q.setFromAxisAngle(up, hs * 6.283); m.compose(p.set(side * offOk, 0, z), q, s.set(sc, sc * (0.9 + hz * 0.25), sc)); sp.mesh.setMatrixAt(i, m);
      }
      sp.mesh.instanceMatrix.needsUpdate = true;
    }
    // cerros (medio) y montanas (fondo)
    const h0 = Math.floor(X / 220);
    for (let i = 0; i < this.NM; i++) { const gi = h0 + (i >> 1) - 3, side = i & 1 ? 1 : -1, hh = 35 + hash(gi * 5 + i) * 55, w = 90 + hash(gi * 2 + i) * 90; /* la base (radio w) nunca toca la carretera */ m.compose(p.set(side * (w + 30 + hash(gi + i) * 120), hh / 2 - 1, gi * 220 + hash(gi * 9) * 120), q.setFromAxisAngle(up, hash(gi) * 3), s.set(w, hh, w * 0.8)); this.hills.setMatrixAt(i, m); } this.hills.instanceMatrix.needsUpdate = true;
    const m0 = Math.floor(X / 300);
    for (let i = 0; i < this.NF; i++) { const gi = m0 + (i >> 1) - 1, side = i & 1 ? 1 : -1, hh = 110 + hash(gi * 3 + i) * 120, w = 220 + hash(gi * 4 + i) * 160; m.compose(p.set(side * (w + 160 + hash(gi * 6 + i) * 120), hh / 2 - 2, gi * 300 + hash(gi * 8 + i) * 150), q.setFromAxisAngle(up, hash(gi + 2) * 3), s.set(w, hh, w * 0.7)); this.mountains.setMatrixAt(i, m); } this.mountains.instanceMatrix.needsUpdate = true;
    // letreros de kilometraje cada 500 m
    const k0 = Math.floor(X / 1000) * 1000;
    for (let i = 0; i < 12; i++) { const x = k0 + (i - 2) * 500; m.compose(p.set(-8.4, 2.1, x), q.setFromAxisAngle(up, Math.PI / 2), s.set(1, 1, 1)); this.kmSigns.setMatrixAt(i, m); m.compose(p.set(-8.4, 1, x), q.identity(), s.set(1, 1, 1)); this.kmPosts.setMatrixAt(i, m); }
    this.kmSigns.instanceMatrix.needsUpdate = this.kmPosts.instanceMatrix.needsUpdate = true;
    // escombros
    let n = 0; for (const d of this.debris) { if (d.hit || d.X < X - 40 || n >= 24) continue; m.compose(p.set(d.Y, 0.05, d.X), q.setFromAxisAngle(up, d.a), s.set(1, 1, 1)); this._debrisMesh.setMatrixAt(n++, m); } this._debrisMesh.count = n; this._debrisMesh.instanceMatrix.needsUpdate = true;
  }
  /** escombros bajo las ruedas: devuelve indices de rueda (0 FL,1 FR,2 RL,3 RR) que pasaron sobre alguno */
  debrisUnder(pose, wheelPos) {
    const out = []; const c = Math.cos(pose.psi), s = Math.sin(pose.psi);
    for (const d of this.debris) { if (d.hit || Math.abs(d.X - pose.X) > 4) continue; for (let i = 0; i < 4; i++) { const [px, py] = wheelPos[i]; const wx = pose.X + px * c - py * s, wy = pose.Y + px * s + py * c; if (Math.hypot(wx - d.X, wy - d.Y) < 0.28) { d.hit = true; out.push(i); this._lastCell = null; break; } } }
    return out;
  }
  dispose() { this.scene.remove(this.root); }
}

// ------------------------------------------------------------------------------------------ humo de llanta (GPU Points)
class Smoke {
  constructor(N = 80) {
    this.N = N; this.i = 0; const g = new B3.BufferGeometry(); g.dynamic = true;
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.size0 = new Float32Array(N); this.alpha0 = new Float32Array(N); this.tint = new Float32Array(N);
    this.aSize = new Float32Array(N); this.aAlpha = new Float32Array(N); this.aTint = new Float32Array(N);
    g.setAttribute('position', new B3.BufferAttribute(this.pos, 3)); g.setAttribute('aSize', new B3.BufferAttribute(this.aSize, 1)); g.setAttribute('aAlpha', new B3.BufferAttribute(this.aAlpha, 1)); g.setAttribute('aTint', new B3.BufferAttribute(this.aTint, 1));
    const mat = new B3.ShaderMaterial({
      uniforms: { map: { value: smokeTexture() }, scale: { value: 700 }, sunk: { value: 1 } }, transparent: true, depthWrite: false, depthTest: true,
      vertexShader: `attribute float aSize; attribute float aAlpha; attribute float aTint; varying float vA; varying float vT; uniform float scale;
        void main(){
          if (aAlpha <= 0.001 || aSize <= 0.001) { gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = clamp(aSize * scale / max(0.8, -mv.z), 1.0, 48.0); gl_Position = projectionMatrix * mv; vA = aAlpha; vT = aTint;
        }`,
      fragmentShader: `uniform sampler2D map; uniform float sunk; varying float vA; varying float vT;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); vec3 col = mix(vec3(0.78,0.78,0.80), vec3(0.28,0.28,0.30), vT) * sunk; gl_FragColor = vec4(col, t.a * vA); if (gl_FragColor.a < 0.004) discard; }`,
    });
    mat.pointsCloud = true; this.mat = mat; this.points = new B3.Points(g, mat); this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.castShadow = false; this.g = g;
    for (let k = 0; k < N; k++) this.pos[k * 3 + 1] = -100;
  }
  clear() {
    this.life.fill(0); this.aAlpha.fill(0); this.aSize.fill(0);
    for (let k = 0; k < this.N; k++) this.pos[k * 3 + 1] = -100;
    this.g.attributes.position.needsUpdate = true;
    this.g.attributes.aSize.needsUpdate = true;
    this.g.attributes.aAlpha.needsUpdate = true;
    this.g.attributes.aTint.needsUpdate = true;
    this._dirty = false;
  }
  /** emite una bocanada en (x,y,z) del mundo con intensidad 0..1, velocidad del auto (vx,vz) */
  emit(x, y, z, intensity, vx, vz, burnout = false) {
    const n = Math.min(2, Math.max(1, Math.round(intensity * (burnout ? 2 : 1))));
    for (let k = 0; k < n; k++) {
      const i = this.i; this.i = (this.i + 1) % this.N; const r = Math.random;
      this.pos[i * 3] = x + (r() - 0.5) * 0.25; this.pos[i * 3 + 1] = y + 0.04 + r() * 0.08; this.pos[i * 3 + 2] = z + (r() - 0.5) * 0.25;
      this.vel[i * 3] = vx * 0.28 + (r() - 0.5) * 0.9; this.vel[i * 3 + 1] = 0.45 + r() * 0.9 * (0.5 + intensity); this.vel[i * 3 + 2] = vz * 0.28 + (r() - 0.5) * 0.9;
      this.max[i] = this.life[i] = 0.6 + r() * 0.4 * (0.5 + intensity); this.size0[i] = 0.35 + r() * 0.25; this.alpha0[i] = (0.12 + 0.22 * intensity) * (0.7 + 0.3 * r()); this.tint[i] = Math.min(1, 0.15 + intensity * 0.35 + (burnout ? 0.25 : 0));
    }
  }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { this.aAlpha[i] = 0; this.aSize[i] = 0; continue; } any = true; this.life[i] -= dt; const k = 1 - this.life[i] / this.max[i];
      this.vel[i * 3] *= 1 - 0.8 * dt; this.vel[i * 3 + 2] *= 1 - 0.8 * dt; this.vel[i * 3 + 1] = Math.max(0.12, this.vel[i * 3 + 1] - dt * 0.35);
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.aSize[i] = this.size0[i] * (1 + 4.5 * k); this.aAlpha[i] = this.alpha0[i] * (k < 0.08 ? k / 0.08 : 1) * (1 - k) * (1 - k * 0.4); this.aTint[i] = this.tint[i] * (1 - 0.6 * k);
      if (this.life[i] <= 0) { this.aAlpha[i] = 0; this.aSize[i] = 0; this.pos[i * 3 + 1] = -100; }
    }
    if (any || this._dirty) { this.g.attributes.position.needsUpdate = true; this.g.attributes.aSize.needsUpdate = true; this.g.attributes.aAlpha.needsUpdate = true; this.g.attributes.aTint.needsUpdate = true; } this._dirty = any;
  }
  setDay(f) { this.mat.uniforms.sunk.value = 0.25 + 0.75 * f; }
}

// ------------------------------------------------------------------------------------------ huellas de llanta
class Skids {
  constructor(N = 600) {
    this.N = N; this.i = 0; this.pos = new Float32Array(N * 4 * 3); this.al = new Float32Array(N * 4); const idx = new Uint32Array(N * 6);
    for (let k = 0; k < N; k++) { const b = k * 4; idx.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], k * 6); }
    const g = new B3.BufferGeometry(); g.dynamic = true; g.setAttribute('position', new B3.BufferAttribute(this.pos, 3)); g.setAttribute('aA', new B3.BufferAttribute(this.al, 1)); g.setIndex(new B3.BufferAttribute(idx, 1));
    const mat = new B3.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA=aA; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(0.02,0.02,0.02,vA*0.62);}' });
    this.mesh = new B3.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.castShadow = false; this.g = g; this.last = [null, null, null, null]; this.dirty = false; for (let k = 0; k < this.pos.length; k += 3) this.pos[k + 1] = -100;
  }
  clear() { this.al.fill(0); this.last = [null, null, null, null]; this.dirty = true; }
  /** w: indice de rueda; (x,z) centro de contacto en el mundo local (x=Y, z=X); intensidad 0..1; psi: rumbo del auto */
  add(w, x, z, psi, intensity, halfW = 0.12) {
    const L = this.last[w];
    if (intensity < 0.05) { this.last[w] = null; return; }
    if (!L || Math.hypot(x - L.x, z - L.z) > 3) { this.last[w] = { x, z, psi, a: intensity }; return; }
    if (Math.hypot(x - L.x, z - L.z) < 0.12) return;
    const i = this.i, b = i * 12, y = 0.02, p = this.pos; this.i = (this.i + 1) % this.N;
    const px0 = Math.cos(L.psi) * halfW, pz0 = -Math.sin(L.psi) * halfW, px1 = Math.cos(psi) * halfW, pz1 = -Math.sin(psi) * halfW;     // perpendicular al rumbo
    p[b] = L.x - px0; p[b + 1] = y; p[b + 2] = L.z - pz0; p[b + 3] = L.x + px0; p[b + 4] = y; p[b + 5] = L.z + pz0;
    p[b + 6] = x - px1; p[b + 7] = y; p[b + 8] = z - pz1; p[b + 9] = x + px1; p[b + 10] = y; p[b + 11] = z + pz1;
    const a = Math.min(1, intensity); this.al[i * 4] = this.al[i * 4 + 1] = L.a; this.al[i * 4 + 2] = this.al[i * 4 + 3] = a;
    this.last[w] = { x, z, psi, a }; this.dirty = true;
  }
  update() { if (!this.dirty) return; this.g.attributes.position.needsUpdate = true; this.g.attributes.aA.needsUpdate = true; this.dirty = false; }
}
