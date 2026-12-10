// b3/gltf.mjs — lector de modelos .glb / .gltf (glTF 2.0) que entrega objetos B3 (Group, Mesh, MeshStandardMaterial, Texture).
// Convenciones identicas a las del visor original: nombres de nodo sanitizados y unicos, extras -> userData, texturas sin invertir (flipY=false).
import { leerBinario, decodificarDataUri } from './archivos.mjs';
import { Vector3, Quaternion, Matrix4, Color, Vector2 } from './math.mjs';
import { BufferGeometry, BufferAttribute, Float32BufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute } from './geometry.mjs';
import { Group, Object3D, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, Texture, DoubleSide, RepeatWrapping, ClampToEdgeWrapping, MirroredRepeatWrapping, sRGBEncoding, LinearEncoding, LinearFilter, NearestFilter, LinearMipmapLinearFilter } from './scene.mjs';

const TYPED = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const sanitize = (n) => n.replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');
const WRAP = { 33071: ClampToEdgeWrapping, 33648: MirroredRepeatWrapping, 10497: RepeatWrapping };

export class GLTFLoader {
  constructor() { this.crossOrigin = 'anonymous'; }
  load(url, onLoad, onProgress, onError) {
    leerBinario(url, onProgress).then((buf) => this.parse(buf, url.replace(/[^/]*$/, ''))).then(onLoad).catch((e) => { if (onError) onError(e); else console.error(e); });
  }
  parse(data, base = '') { return new Parser(data, base).run(); }
}
class Parser {
  constructor(data, base) { this.data = data; this.base = base; this.names = {}; this.json = null; this.bin = null; this.cacheMesh = new Map(); this.cacheTex = new Map(); this.cacheMat = new Map(); this.buffers = []; this.views = []; }
  unique(orig) { const s = sanitize(orig || ''); let n = s; for (let i = 1; this.names[n]; ++i) n = s + '_' + i; this.names[n] = true; return n; }
  async run() {
    const d = this.data;
    if (d instanceof ArrayBuffer || ArrayBuffer.isView(d)) {
      const dv = new DataView(d.buffer || d, d.byteOffset || 0), ab = d.buffer || d, off = d.byteOffset || 0;
      if (dv.getUint32(0, true) === 0x46546c67) {                       // 'glTF'
        let p = 12; const total = dv.getUint32(8, true);
        while (p < total) { const len = dv.getUint32(p, true), type = dv.getUint32(p + 4, true); const chunk = new Uint8Array(ab, off + p + 8, len); if (type === 0x4e4f534a) this.json = JSON.parse(new TextDecoder().decode(chunk)); else if (type === 0x004e4942) this.bin = ab.slice(off + p + 8, off + p + 8 + len); p += 8 + len; }
      } else this.json = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, off)));
    } else this.json = typeof d === 'string' ? JSON.parse(d) : d;
    const j = this.json; if (!j || !j.asset || +j.asset.version < 2) throw new Error('glTF no valido');
    this.buffers = await Promise.all((j.buffers || []).map((b, i) => (b.uri ? this.loadUri(b.uri) : Promise.resolve(this.bin))));
    // los nombres se reservan en el mismo orden que el cargador original: mallas al cargarse, nodos al terminar de armarse
    const scenes = j.scenes || [{ nodes: [] }], sd = scenes[j.scene || 0], scene = new Group(); scene.name = sd.name || ''; if (sd.extras) scene.userData = JSON.parse(JSON.stringify(sd.extras));
    this.nodeCache = new Map(); this.meshRefs = new Map();
    for (const ni of sd.nodes || []) scene.add(this.node(ni));
    return { scene, scenes: [scene], animations: [], cameras: [], asset: j.asset, parser: this };
  }
  async loadUri(uri) { return /^data:/.test(uri) ? decodificarDataUri(uri) : leerBinario(this.base + uri); }
  // ---------------------------------------------------------------- accesores
  accessor(i) {
    const a = this.json.accessors[i], n = NCOMP[a.type], T = TYPED[a.componentType], out = new T((a.count || 0) * n);
    if (a.bufferView !== undefined) {
      const bv = this.json.bufferViews[a.bufferView], buf = this.buffers[bv.buffer], bo = (bv.byteOffset || 0) + (a.byteOffset || 0), es = T.BYTES_PER_ELEMENT, stride = bv.byteStride && bv.byteStride !== n * es ? bv.byteStride : 0;
      if (!stride) out.set(new T(buf, bo, a.count * n)); else { const dv = new DataView(buf); for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const o = bo + k * stride + c * es; out[k * n + c] = a.componentType === 5126 ? dv.getFloat32(o, true) : a.componentType === 5125 ? dv.getUint32(o, true) : a.componentType === 5123 ? dv.getUint16(o, true) : a.componentType === 5121 ? dv.getUint8(o) : a.componentType === 5122 ? dv.getInt16(o, true) : dv.getInt8(o); } }
    }
    return { array: out, itemSize: n, count: a.count, normalized: !!a.normalized };
  }
  // ---------------------------------------------------------------- texturas
  texture(ref, srgb) {
    if (!ref) return null; const j = this.json, td = j.textures[ref.index], key = ref.index + ':' + (srgb ? 1 : 0); if (this.cacheTex.has(key)) return this.cacheTex.get(key);
    const im = j.images[td.source], smp = td.sampler !== undefined ? j.samplers[td.sampler] : {}; let src, mime = im.mimeType || 'image/png';
    if (im.bufferView !== undefined) { const bv = j.bufferViews[im.bufferView], blob = new Blob([new Uint8Array(this.buffers[bv.buffer], bv.byteOffset || 0, bv.byteLength)], { type: mime }); src = URL.createObjectURL(blob); } else src = /^data:/.test(im.uri) ? im.uri : this.base + im.uri;
    const t = new Texture({ src, mimeType: mime, width: 0, height: 0, isGLTF: true }); t.flipY = false; t.encoding = srgb ? sRGBEncoding : LinearEncoding; t.wrapS = WRAP[smp.wrapS] || RepeatWrapping; t.wrapT = WRAP[smp.wrapT] || RepeatWrapping;
    t.magFilter = smp.magFilter === 9728 ? NearestFilter : LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.name = im.name || ''; t.needsUpdate = false; this.cacheTex.set(key, t); return t;
  }
  material(i) {
    if (i === undefined) return new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 });
    if (this.cacheMat.has(i)) return this.cacheMat.get(i); const md = this.json.materials[i], pbr = md.pbrMetallicRoughness || {}, ext = md.extensions || {};
    const m = ext.KHR_materials_transmission ? new MeshPhysicalMaterial() : new MeshStandardMaterial(); m.color.setRGB(1, 1, 1);
    if (pbr.baseColorFactor) { m.color.setRGB(pbr.baseColorFactor[0], pbr.baseColorFactor[1], pbr.baseColorFactor[2]); m.opacity = pbr.baseColorFactor[3]; }
    m.metalness = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 1; m.roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 1;
    if (pbr.baseColorTexture) m.map = this.texture(pbr.baseColorTexture, true);
    if (pbr.metallicRoughnessTexture) m.metalnessMap = m.roughnessMap = this.texture(pbr.metallicRoughnessTexture, false);
    if (md.normalTexture) { m.normalMap = this.texture(md.normalTexture, false); const s = md.normalTexture.scale !== undefined ? md.normalTexture.scale : 1; m.normalScale = new Vector2(s, s); }
    if (md.occlusionTexture) { m.aoMap = this.texture(md.occlusionTexture, false); if (md.occlusionTexture.strength !== undefined) m.aoMapIntensity = md.occlusionTexture.strength; }
    if (md.emissiveFactor) m.emissive.setRGB(md.emissiveFactor[0], md.emissiveFactor[1], md.emissiveFactor[2]); if (md.emissiveTexture) m.emissiveMap = this.texture(md.emissiveTexture, true);
    m.side = md.doubleSided ? DoubleSide : 0; if (md.alphaMode === 'BLEND') { m.transparent = true; m.depthWrite = false; } else if (md.alphaMode === 'MASK') { m.alphaTest = md.alphaCutoff !== undefined ? md.alphaCutoff : 0.5; }
    if (ext.KHR_materials_transmission) m.transmission = ext.KHR_materials_transmission.transmissionFactor !== undefined ? ext.KHR_materials_transmission.transmissionFactor : 0;
    if (md.name) m.name = md.name; if (md.extras) m.userData = JSON.parse(JSON.stringify(md.extras)); this.cacheMat.set(i, m); return m;
  }
  // ---------------------------------------------------------------- mallas
  mesh(mi) {
    if (this.cacheMesh.has(mi)) return this.cacheMesh.get(mi); const md = this.json.meshes[mi], meshes = [];
    md.primitives.forEach((p, k) => {
      if (p.mode !== undefined && p.mode !== 4) throw new Error('Solo se admiten triangulos en el .glb');
      const g = new BufferGeometry();
      for (const name in p.attributes) {
        const a = this.accessor(p.attributes[name]), map = { POSITION: 'position', NORMAL: 'normal', TANGENT: 'tangent', TEXCOORD_0: 'uv', TEXCOORD_1: 'uv2', COLOR_0: 'color' }[name]; if (!map) continue;
        let arr = a.array; if (a.normalized && !(arr instanceof Float32Array)) { const f = new Float32Array(arr.length), div = arr instanceof Uint8Array ? 255 : arr instanceof Uint16Array ? 65535 : arr instanceof Int8Array ? 127 : 32767; for (let q = 0; q < arr.length; q++) f[q] = Math.max(arr[q] / div, -1); arr = f; }
        g.setAttribute(map, new BufferAttribute(arr, a.itemSize));
      }
      if (p.indices !== undefined) { const a = this.accessor(p.indices), mx = a.array.reduce((s, v) => (v > s ? v : s), 0); g.index = mx > 65535 ? new Uint32BufferAttribute(a.array, 1) : new Uint16BufferAttribute(a.array, 1); }
      if (!g.attributes.normal) g.computeVertexNormals();
      const mat = this.material(p.material);
      if (mat.aoMap && !g.attributes.uv2 && g.attributes.uv) g.setAttribute('uv2', g.attributes.uv.clone());
      const mesh = new Mesh(g, mat); mesh.name = this.unique(md.name || 'mesh_' + mi); if (md.primitives.length > 1) mesh.name += '_' + k; if (md.extras) mesh.userData = JSON.parse(JSON.stringify(md.extras));
      g.computeBoundingBox(); g.computeBoundingSphere(); meshes.push(mesh);
    });
    let obj; if (meshes.length === 1) obj = meshes[0]; else { obj = new Group(); meshes.forEach((m) => obj.add(m)); }
    this.cacheMesh.set(mi, obj); return obj;
  }
  node(ni) {
    const nd = this.json.nodes[ni]; let node;
    if (nd.mesh !== undefined) {
      const base = this.mesh(nd.mesh), used = this.meshRefs.get(nd.mesh) || 0; this.meshRefs.set(nd.mesh, used + 1); node = used === 0 ? base : base.clone();
    } else node = new Object3D();
    if (nd.matrix) { const m = new Matrix4().fromArray(nd.matrix); m.decompose(node.position, node.quaternion, node.scale); }
    else { if (nd.translation) node.position.fromArray(nd.translation); if (nd.rotation) node.quaternion.fromArray(nd.rotation); if (nd.scale) node.scale.fromArray(nd.scale); }
    if (nd.name) { node.userData.name = nd.name; node.name = this.unique(nd.name); }
    if (nd.extras) Object.assign(node.userData, JSON.parse(JSON.stringify(nd.extras)));
    for (const c of nd.children || []) node.add(this.node(c));
    return node;
  }
}
