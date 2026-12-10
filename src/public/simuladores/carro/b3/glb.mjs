// b3/glb.mjs — escritor de modelos .glb (glTF 2.0 binario) a partir de mallas B3.
// Sirve para convertir las piezas generadas por código (herramientas, motor LTG) en archivos reales de /assets/models/
// que el visor vuelve a cargar con b3/gltf.mjs (GLTFLoader) -> Babylon. Sin dependencias, funciona en Node y en el navegador.

const srgbALineal = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Rellena `buf` con los bytes de `view` y devuelve el offset alineado a 4 bytes. */
class Almacen {
  constructor() { this.partes = []; this.largo = 0; this.vistas = []; this.accesores = []; }
  vista(typed, target) {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength), pad = (4 - (this.largo % 4)) % 4;
    if (pad) { this.partes.push(new Uint8Array(pad)); this.largo += pad; }
    const v = { buffer: 0, byteOffset: this.largo, byteLength: bytes.byteLength }; if (target) v.target = target;
    this.partes.push(bytes); this.largo += bytes.byteLength; this.vistas.push(v); return this.vistas.length - 1;
  }
  accesor(typed, tipo, componente, target, minmax) {
    const bv = this.vista(typed, target), a = { bufferView: bv, componentType: componente, count: typed.length / ({ SCALAR: 1, VEC2: 2, VEC3: 3 }[tipo]), type: tipo };
    if (minmax) { const n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[tipo], mn = new Array(n).fill(Infinity), mx = new Array(n).fill(-Infinity); for (let i = 0; i < typed.length; i += n) for (let k = 0; k < n; k++) { mn[k] = Math.min(mn[k], typed[i + k]); mx[k] = Math.max(mx[k], typed[i + k]); } a.min = mn; a.max = mx; }
    this.accesores.push(a); return this.accesores.length - 1;
  }
  binario() { const out = new Uint8Array(this.largo + ((4 - (this.largo % 4)) % 4)); let p = 0; for (const b of this.partes) { out.set(b, p); p += b.byteLength; } return out; }
}

/**
 * items: [{ nombre, geometry: B3.BufferGeometry, material: B3.Material | [B3.Material], matrix?: number[16] (columna-mayor), extras?: object }]
 * opciones: { nombre: 'escena', generador: 'Carro desde Cero' }
 * Devuelve Uint8Array con el .glb.
 */
export function escribirGLB(items, opciones = {}) {
  const A = new Almacen(), json = { asset: { version: '2.0', generator: opciones.generador || 'Carro desde Cero · b3/glb.mjs' }, scene: 0, scenes: [{ name: opciones.nombre || 'escena', nodes: [] }], nodes: [], meshes: [], materials: [], accessors: null, bufferViews: null, buffers: null };
  const matIdx = new Map();
  const material = (m) => {
    if (!m) m = {}; if (matIdx.has(m)) return matIdx.get(m);
    const c = m.color || { r: 0.8, g: 0.8, b: 0.8 }, e = m.emissive, op = m.transparent && m.opacity !== undefined ? m.opacity : 1;
    const md = { name: m.name || 'material' + json.materials.length, pbrMetallicRoughness: { baseColorFactor: [srgbALineal(c.r), srgbALineal(c.g), srgbALineal(c.b), op], metallicFactor: Math.min(1, Math.max(0, m.metalness ?? 0)), roughnessFactor: Math.min(1, Math.max(0, m.roughness ?? 0.6)) } };
    if (e && (e.r || e.g || e.b) && (m.emissiveIntensity ?? 1) > 0) md.emissiveFactor = [Math.min(1, srgbALineal(e.r) * (m.emissiveIntensity ?? 1)), Math.min(1, srgbALineal(e.g) * (m.emissiveIntensity ?? 1)), Math.min(1, srgbALineal(e.b) * (m.emissiveIntensity ?? 1))];
    if (op < 1) md.alphaMode = 'BLEND'; if (m.side === 2) md.doubleSided = true;
    json.materials.push(md); matIdx.set(m, json.materials.length - 1); return json.materials.length - 1;
  };
  for (const it of items) {
    const g = it.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv; if (!pos || !pos.count) continue;
    const mats = Array.isArray(it.material) ? it.material : [it.material];
    const P = new Float32Array(pos.array.slice(0, pos.count * 3)), accP = A.accesor(P, 'VEC3', 5126, 34962, true);
    let accN = null, accU = null;
    if (nor && nor.count === pos.count) accN = A.accesor(new Float32Array(nor.array.slice(0, nor.count * 3)), 'VEC3', 5126, 34962, false);
    if (uv && uv.count === pos.count) accU = A.accesor(new Float32Array(uv.array.slice(0, uv.count * 2)), 'VEC2', 5126, 34962, false);
    const indice = g.index ? g.index.array : null, total = indice ? indice.length : pos.count;
    const grupos = g.groups && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const prims = [];
    for (const gr of grupos) {
      const n = Math.min(gr.count, total - gr.start); if (n <= 0) continue; const ind = new Uint32Array(n);
      for (let k = 0; k < n; k++) ind[k] = indice ? indice[gr.start + k] : gr.start + k;
      const attr = { POSITION: accP }; if (accN !== null) attr.NORMAL = accN; if (accU !== null) attr.TEXCOORD_0 = accU;
      prims.push({ attributes: attr, indices: A.accesor(ind, 'SCALAR', 5125, 34963, false), material: material(mats[gr.materialIndex || 0] || mats[0]), mode: 4 });
    }
    json.meshes.push({ name: it.nombre, primitives: prims });
    const nodo = { name: it.nombre, mesh: json.meshes.length - 1 }; if (it.matrix) nodo.matrix = Array.from(it.matrix).map((x) => (Math.abs(x) < 1e-12 ? 0 : x)); if (it.extras) nodo.extras = it.extras;
    json.nodes.push(nodo); json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  const bin = A.binario(); json.accessors = A.accesores; json.bufferViews = A.vistas; json.buffers = [{ byteLength: bin.byteLength }];
  if (!json.materials.length) delete json.materials; for (const k of ['accessors', 'bufferViews']) if (!json[k].length) delete json[k];
  let js = new TextEncoder().encode(JSON.stringify(json)); const padJ = (4 - (js.length % 4)) % 4; if (padJ) { const t = new Uint8Array(js.length + padJ).fill(0x20); t.set(js); js = t; }
  const total = 12 + 8 + js.length + (bin.length ? 8 + bin.length : 0), out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20);
  if (bin.length) { const o = 20 + js.length; dv.setUint32(o, bin.length, true); dv.setUint32(o + 4, 0x004e4942, true); out.set(bin, o + 8); }
  return out;
}
