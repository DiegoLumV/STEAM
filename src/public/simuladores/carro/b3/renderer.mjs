// b3/renderer.mjs — dibuja el grafo de escena B3 con Babylon.js (>= 9.1, cargado por CDN).
// La logica del simulador (fisica, piezas, camara) vive en B3; aqui cada objeto B3 se refleja en un nodo de Babylon.
import { Vector3 } from './math.mjs';
import { ACESFilmicToneMapping, NoToneMapping, MultiplyBlending } from './scene.mjs';
import { syncMaterial, realizeMaterial, getTexture } from './materials.mjs';
import { EnvCube } from './env.mjs';

const BJS = () => { const b = globalThis.BABYLON; if (!b) throw new Error('Babylon.js no esta cargado (CDN)'); return b; };
export const MIN_BABYLON = '9.1.0';
const verOk = (v) => { const a = String(v).split('.').map(Number), b = MIN_BABYLON.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) > b[i]) return true; if ((a[i] || 0) < b[i]) return false; } return true; };
// Calibracion de intensidades: Babylon PBR y el visor original (r128, luces no fisicas) no usan la misma unidad.
export const CAL = { dir: Math.PI * 1.03, hemi: 1.03, point: Math.PI * 1.03, spot: Math.PI * 1.03, env: 1.0, exposurePost: 1.0, exposureDirect: 1 / 0.6, rangeK: 0.75, bloomK: 1.6, bloomThr: 0.9, vignetteK: 1, shadowBias: 20, shadowNormalBias: 0.02, lodScale: 0.5 };
// Parametros de rendimiento (equipos lentos): no cambian el aspecto a distancia normal
export const PERF = { minCasterR: 0.15, cullPxHide: 0.7, cullPxShow: 1.1, cullEvery: 4, maxAdaptive: 0.5 };


class ShadowMapProxy { constructor() { this.enabled = false; this.type = 2; this.autoUpdate = true; this.needsUpdate = false; } }

export class WebGLRenderer {
  constructor(opts = {}) {
    const B = BJS(); this.babylonVersion = B.Engine.Version; if (!verOk(this.babylonVersion)) console.warn('[B3] Se requiere Babylon.js >= ' + MIN_BABYLON + ' (cargado ' + this.babylonVersion + ')');
    this.domElement = opts.canvas || document.createElement('canvas'); this._pr = 1; this._w = 300; this._h = 150;
    this.engine = new B.Engine(this.domElement, !!opts.antialias, { alpha: !!opts.alpha, powerPreference: opts.powerPreference || 'high-performance', preserveDrawingBuffer: false, stencil: false, antialias: !!opts.antialias, premultipliedAlpha: false, disableWebGL2Support: false }, false);
    this.engine.setHardwareScalingLevel(1); this.isWebGL2 = this.engine.webGLVersion >= 2;
    B.RenderingManager.MAX_RENDERINGGROUPS = 4;
    const sc = this.scene = new B.Scene(this.engine); sc.useRightHandedSystem = true; sc.detachControl && sc.detachControl(); sc.skipPointerMovePicking = true; sc.autoClear = true; sc.clearColor = new B.Color4(0, 0, 0, 1); sc.setRenderingAutoClearDepthStencil(1, false);
    sc.skipFrustumClipping = false; sc.blockMaterialDirtyMechanism = false; sc.environmentIntensity = 1;
    this.toneMapping = NoToneMapping; this.toneMappingExposure = 1; this.outputEncoding = 3001; this.shadowMap = new ShadowMapProxy();
    this.capabilities = { isWebGL2: this.isWebGL2, getMaxAnisotropy: () => (this.engine.getCaps().maxAnisotropy || 4) };
    this.extensions = { get: (n) => (n === 'EXT_color_buffer_float' ? (this.engine.getCaps().textureFloatRender || this.engine.getCaps().colorBufferFloat ? {} : null) : (this.engine.getCaps()[n] ? {} : null)) };
    this.info = { render: { calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 } };
    const white = new Uint8Array([255, 255, 255, 255]);
    this.ctx = { noPool: typeof location !== 'undefined' && /[?&]sinpool\b/.test(location.search), scene: sc, maxLights: 6, camPos: new B.Vector3(), fog: null, white: B.RawTexture.CreateRGBATexture(white, 1, 1, sc, false, false), v3: new B.Vector3(), v2: new B.Vector2(), shadowLight: null, camera3: null };
    this.camera = new B.FreeCamera('b3cam', new B.Vector3(0, 0, 0), sc); this.camera.minZ = 0.1; this.camera.maxZ = 1000; sc.activeCamera = this.camera; this.camera.inputs.clear();
    this._frame = 0; this._objs = new Set(); this._lights = []; this._moved = 0; this._firma = NaN; this._ultimoDibujo = -1e9; this.idleSkip = false; this._sg = null; this._sgLight = null; this._casters = new Set(); this._pipeline = null; this._post = { enabled: false, bloom: { strength: 0.25, radius: 0.45, threshold: 1.1 }, vignette: 0.35, samples: 4 };
    this._env = null; this._envKey = 0; this._lastFog = ''; this.autoClear = true; this._ad = 1; this._meshObjs = []; this._cullOn = false; this.perf = { walkMs: 0, renderMs: 0, active: 0, culled: 0, casters: 0, adaptive: 1 };
    this.setSize(this._w, this._h);
  }
  // ------------------------------------------------------------------ tamano y modo
  setPixelRatio(v) { this._pr = v; this._applySize(); } getPixelRatio() { return this._pr; }
  setSize(w, h, upd = true) { this._w = w; this._h = h; if (upd !== false) { this.domElement.style.width = w + 'px'; this.domElement.style.height = h + 'px'; } this._applySize(); }
  /** Obliga a dibujar todos los cuadros durante `ms` milisegundos (el usuario esta moviendo la camara, arrastrando, etc.). */
  poke(ms = 400) { const t = performance.now() + ms; if (t > (this._forzarHasta || 0)) this._forzarHasta = t; }
  _applySize() { const k = this._pr * this._ad; this.engine.setSize(Math.max(1, Math.round(this._w * k)), Math.max(1, Math.round(this._h * k))); }
  /** Resolucion dinamica: f en [PERF.maxAdaptive, 1]; multiplica la resolucion de dibujo (el lienzo conserva su tamano en pantalla) */
  setAdaptiveScale(f) { f = Math.min(1, Math.max(PERF.maxAdaptive, f)); if (Math.abs(f - this._ad) < 1e-3) return this._ad; this._ad = f; this.perf.adaptive = f; this._applySize(); return f; }
  getAdaptiveScale() { return this._ad; }
  getSize(t) { t.x = this._w; t.y = this._h; return t; }
  setClearColor() {}
  dispose() { this.scene.dispose(); this.engine.dispose(); }
  /** Post-proceso HDR (bloom + ACES + vineta). cfg = { enabled, bloom:{strength,radius,threshold}, samples } */
  setPostProcess(cfg) { Object.assign(this._post, cfg); this._postDirty = true; }
  get postProcessActive() { return !!this._pipeline; }
  _applyPost() {
    const B = BJS(), P = this._post, sc = this.scene, ipc = sc.imageProcessingConfiguration; this._postDirty = false;
    ipc.toneMappingEnabled = true; ipc.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES; ipc.contrast = 1;
    if (P.enabled && this.isWebGL2) {
      if (!this._pipeline) { const p = this._pipeline = new B.DefaultRenderingPipeline('b3post', true, sc, [this.camera]); p.fxaaEnabled = false; p.imageProcessingEnabled = true; p.bloomKernel = 64; p.bloomScale = 0.5; }
      const p = this._pipeline; p.samples = P.samples || 1; p.fxaaEnabled = p.samples <= 1; p.bloomEnabled = P.bloom.strength > 0; p.bloomThreshold = P.bloom.threshold * CAL.bloomThr; p.bloomWeight = P.bloom.strength * CAL.bloomK; p.bloomKernel = Math.min(40, 16 + 40 * P.bloom.radius); p.bloomScale = 0.5;   // kernel de desenfoque mas corto: mismo halo, menos lecturas de textura
      ipc.exposure = (P.exposure !== undefined ? P.exposure : this.toneMappingExposure) * CAL.exposurePost; ipc.vignetteEnabled = P.vignette > 0; ipc.vignetteBlendMode = B.ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY; ipc.vignetteColor = new B.Color4(0, 0, 0, 0); ipc.vignetteStretch = 0.5; ipc.vignetteCentreX = 0; ipc.vignetteCentreY = 0; ipc.vignetteCameraFov = 0.8; ipc.vignetteWeight = P.vignette * CAL.vignetteK;
    } else {
      if (this._pipeline) { this._pipeline.dispose(); this._pipeline = null; }
      ipc.vignetteEnabled = false; ipc.exposure = this.toneMapping === ACESFilmicToneMapping ? this.toneMappingExposure * CAL.exposureDirect : this.toneMappingExposure;
      ipc.toneMappingEnabled = this.toneMapping === ACESFilmicToneMapping; ipc.isEnabled = true;
    }
    this._lastExp = this.toneMappingExposure; this._lastTM = this.toneMapping;
  }
  // ------------------------------------------------------------------ nodos
  _node(o, parentBn) {
    const B = BJS(); let bn = o._bn;
    if (!bn) {
      if (o.isMesh || o.isPoints) bn = this._makeMesh(o);
      else if (o.isSprite) { bn = B.MeshBuilder.CreatePlane('sprite' + o.id, { size: 1 }, this.scene); bn.billboardMode = B.Mesh.BILLBOARDMODE_ALL; }
      else if (o.isGridHelper) bn = this._makeGrid(o);
      else if (o.isLight) bn = null;
      else { bn = new B.TransformNode(o.name || 'n' + o.id, this.scene); }
      if (bn) { bn.rotationQuaternion = new B.Quaternion(); o._bn = bn; o._bc = new Float64Array(10).fill(NaN); /* Float64: con Float32 los decimales no coincidian nunca y ~250 nodos se 're-movian' cada cuadro */ bn.parent = parentBn || null; o._bp = parentBn || null; this._objs.add(o); }
    } else if (o._bp !== (parentBn || null)) { bn.parent = parentBn || null; o._bp = parentBn || null; }
    return bn;
  }
  _makeGrid(o) {
    const B = BJS(), h = o.size / 2, n = o.divisions, lines = [], cols = []; const c1 = o.color1, c2 = o.color2;
    for (let i = 0; i <= n; i++) { const t = -h + (o.size * i) / n, c = i === n / 2 ? c1 : c2, cc = new B.Color4(c.r, c.g, c.b, 1); lines.push([new B.Vector3(-h, 0, t), new B.Vector3(h, 0, t)], [new B.Vector3(t, 0, -h), new B.Vector3(t, 0, h)]); cols.push([cc, cc], [cc, cc]); }
    const ls = B.MeshBuilder.CreateLineSystem('grid' + o.id, { lines, colors: cols }, this.scene); ls.isPickable = false; ls.fogEnabled = true; return ls;
  }
  _geo(g) {
    if (g._bg && g._bgv === g.version) return g._bg; const B = BJS();
    if (g._bg) { try { g._bg.dispose(); } catch (e) { /* */ } }
    const p = g.attributes.position, geo = new B.Geometry('g' + g.id, this.scene, undefined, false); g._bgv = g.version;
    const vd = new B.VertexData(); vd.positions = p.array; if (g.attributes.normal) vd.normals = g.attributes.normal.array; if (g.attributes.uv) vd.uvs = g.attributes.uv.array;
    if (g.attributes.color) { const c = g.attributes.color, n = c.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = c.getX(i); a[i * 4 + 1] = c.getY(i); a[i * 4 + 2] = c.getZ(i); a[i * 4 + 3] = c.itemSize > 3 ? c.getW(i) : 1; } vd.colors = a; }
    if (g.index) vd.indices = g.index.array; else if (g.groups.length) { const n = p.count, ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; vd.indices = ix; }
    const isDyn = !!(g.dynamic || g.isDynamic || g._isDynamic);
    vd.applyToGeometry(geo, isDyn);
    for (const k in g.attributes) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.setVerticesData(k, g.attributes[k].array, isDyn, g.attributes[k].itemSize);
    g._bg = geo; g._bgu = {}; g._bgUnindexed = !g.index && !g.groups.length; return geo;
  }
  _makeMesh(o) {
    const B = BJS(), g = o.geometry, geo = this._geo(g), mesh = new B.Mesh(o.name || 'm' + o.id, this.scene);
    geo.applyToMesh(mesh); if (g._bgUnindexed) mesh.isUnIndexed = true; mesh.isPickable = false; mesh.doNotSyncBoundingInfo = false; mesh.cullingStrategy = B.AbstractMesh.CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY; if (!o.isInstancedMesh && !o.isPoints) this._meshObjs.push(o);
    mesh.useVertexColors = !!(o.material && o.material.vertexColors) && !!g.attributes.color; mesh.hasVertexAlpha = false;
    if (o.isPoints) { mesh.overrideRenderingFillMode = 2; if (mesh.material) mesh.material.pointsCloud = true; }
    o._bgeo = g; if (o.isInstancedMesh) { mesh.alwaysSelectAsActiveMesh = true; o._bic = -1; }
    if (g.groups.length && Array.isArray(o.material)) { mesh.subMeshes = []; const nv = mesh.getTotalVertices(); for (const gr of g.groups) new B.SubMesh(gr.materialIndex, 0, nv, gr.start, gr.count, mesh); mesh.material = new B.MultiMaterial('mm' + o.id, this.scene); }
    return mesh;
  }
  _syncGeometry(o, bn) {
    const g = o.geometry; if (!g) return;
    if (o._bgeo !== g) { // geometria sustituida (refinado del interior, deformaciones...)
      if (o.castShadow) this._moved++; const geo = this._geo(g); geo.applyToMesh(bn); bn.isUnIndexed = !!g._bgUnindexed; o._bgeo = g; return;
    }
    if (g._bgv !== g.version) { if (o.castShadow) this._moved++; this._geo(g).applyToMesh(bn); return; }
    const geo = g._bg; if (!geo) return;
    for (const k in g.attributes) {
      const a = g.attributes[k]; if (!a.needsUpdate) continue; a.needsUpdate = false; if (o.castShadow) this._moved++;
      const kind = k === 'color' ? 'color' : k; let arr = a.array;
      if (k === 'color') { const n = a.count; arr = new Float32Array(n * 4); for (let i = 0; i < n; i++) { arr[i * 4] = a.getX(i); arr[i * 4 + 1] = a.getY(i); arr[i * 4 + 2] = a.getZ(i); arr[i * 4 + 3] = 1; } }
      const bkind = k === 'uv' ? 'uv' : kind, vb = geo.getVertexBuffer(bkind);
      if (vb && vb.isUpdatable()) geo.updateVerticesData(bkind, arr, k === 'position'); else geo.setVerticesData(bkind, arr, true, k === 'color' ? 4 : a.itemSize);
    }
    if (g.index && g.index.needsUpdate) { if (o.castShadow) this._moved++; g.index.needsUpdate = false; geo.setIndices(g.index.array, null, true); }
  }
  _syncInstances(o, bn) {
    const a = o.instanceMatrix, n = o.count; if (!o._bit || a.needsUpdate || o._bm0 !== a.array || o._bic !== n || (o.instanceColor && o.instanceColor.needsUpdate)) this._moved++;
    if (!o._bit) { bn.thinInstanceSetBuffer('matrix', a.array, 16, false); o._bit = true; o._bic = n; bn.thinInstanceCount = n; a.needsUpdate = false; o._bm0 = a.array; }
    else { if (a.needsUpdate || o._bm0 !== a.array) { a.needsUpdate = false; if (o._bm0 !== a.array) { bn.thinInstanceSetBuffer('matrix', a.array, 16, false); o._bm0 = a.array; } else bn.thinInstanceBufferUpdated('matrix'); } if (o._bic !== n) { o._bic = n; bn.thinInstanceCount = n; } }
    if (o.instanceColor) { const c = o.instanceColor; if (!o._bcc) { const arr = new Float32Array(o._max * 4); o._bcc = arr; bn.thinInstanceSetBuffer('instanceColor', arr, 4, false); c.needsUpdate = true; } if (c.needsUpdate) { c.needsUpdate = false; for (let i = 0; i < o._max; i++) { o._bcc[i * 4] = c.array[i * 3]; o._bcc[i * 4 + 1] = c.array[i * 3 + 1]; o._bcc[i * 4 + 2] = c.array[i * 3 + 2]; o._bcc[i * 4 + 3] = 1; } bn.thinInstanceBufferUpdated('instanceColor'); } }
  }
  _syncMaterial(o, bn) {
    const m = o.material; if (!m) return;
    if (Array.isArray(m)) { if (o.renderOrder !== 0 || o._bro !== undefined) { const ro = o.renderOrder; if (o._bro !== ro) { o._bro = ro; bn.renderingGroupId = ro < 0 ? 0 : ro >= 100 ? 2 : 1; bn.alphaIndex = ro; } }   // orden de dibujo también en mallas multimaterial (herramientas de la bandeja)
      const mm = bn.material; if (mm && mm.subMaterials) { for (let i = 0; i < m.length; i++) { const sm = syncMaterial(this.ctx, m[i]); if (mm.subMaterials[i] !== sm) mm.subMaterials[i] = sm; } } return; }
    const bm = syncMaterial(this.ctx, m); if (bn.material !== bm) bn.material = bm;
    if (o.isPoints) { bn.overrideRenderingFillMode = 2; if (bn.material) bn.material.pointsCloud = true; }
    if (o._bmv !== m.vertexColors) { o._bmv = m.vertexColors; bn.useVertexColors = !!m.vertexColors && !!(o.geometry && o.geometry.attributes.color); }
    const ro = o.renderOrder; if (o._bro !== ro) { o._bro = ro; bn.renderingGroupId = ro < 0 ? 0 : ro >= 100 ? 2 : 1; bn.alphaIndex = ro; }
    if (m.isShadowMaterial) bn.receiveShadows = true;
  }
  _syncObject(o, bn, visibleChain) {
    const c = o._bc, p = o.position, q = o.quaternion, s = o.scale;
    if (c[0] !== p.x || c[1] !== p.y || c[2] !== p.z || c[3] !== q._x || c[4] !== q._y || c[5] !== q._z || c[6] !== q._w || c[7] !== s.x || c[8] !== s.y || c[9] !== s.z) {
      c[0] = p.x; c[1] = p.y; c[2] = p.z; c[3] = q._x; c[4] = q._y; c[5] = q._z; c[6] = q._w; c[7] = s.x; c[8] = s.y; c[9] = s.z;
      bn.position.set(p.x, p.y, p.z); bn.rotationQuaternion.set(q._x, q._y, q._z, q._w); bn.scaling.set(s.x, s.y, s.z); this._moved++;
    }
    const vis = o.visible !== false && !(o.material && !Array.isArray(o.material) && o.material.visible === false); if (o._bvis !== vis) { o._bvis = vis; bn.setEnabled(vis); this._moved++; }
  }
  _hideBranch(o) {
    if (o._bhid) return;   // la rama ya estaba oculta: no se recorre de nuevo cada cuadro (miles de nodos del motor/cabina en conduccion)
    o._bhid = true;
    if (o._bn) {
      if (o._bvis !== false) { o._bvis = false; o._bn.setEnabled(false); }
      if (this._casters.has(o._bn)) { this._setCaster(o._bn, false); o._bcs = false; }
    }
    const ch = o.children;
    if (ch) for (let i = 0; i < ch.length; i++) this._hideBranch(ch[i]);
  }
  _walk(o, parentBn) {
    if (o.isLight) { this._lightList.push(o); if (o.target && o.target.isObject3D && !o.target.parent) { /* objetivo suelto */ } return; }
    const bn = this._node(o, parentBn); if (!bn) return;
    o._seen = this._frame; this._syncObject(o, bn);
    if (o.visible === false) { this._hideBranch(o); return; }
    o._bhid = false;
    if (o.isMesh || o.isPoints) {
      if (o.geometry) { this._syncGeometry(o, bn); if (o.isInstancedMesh) this._syncInstances(o, bn); }
      this._syncMaterial(o, bn);
      const cs = !!o.castShadow && this._casterWorthy(o); if (o._bcs !== cs) { o._bcs = cs; this._setCaster(bn, cs); } if (o._brs !== !!o.receiveShadow && !(o.material && o.material.isShadowMaterial)) { o._brs = !!o.receiveShadow; bn.receiveShadows = o._brs; }
      if (o._bfc !== o.frustumCulled) { o._bfc = o.frustumCulled; bn.alwaysSelectAsActiveMesh = !o.frustumCulled || !!o.isInstancedMesh; }
    } else if (o.isSprite) { this._syncMaterial(o, bn); }
    const ch = o.children; for (let i = 0; i < ch.length; i++) this._walk(ch[i], bn);
  }
  /** Una pieza minuscula no aporta a la sombra proyectada en el piso: se excluye del mapa de sombras (menos draw calls). */
  _casterWorthy(o) {
    if (o._bcw !== undefined) return o._bcw;
    if (o.isInstancedMesh || !o.geometry) return (o._bcw = true);
    const g = o.geometry; if (!g.boundingSphere && g.computeBoundingSphere) g.computeBoundingSphere(); const r = g.boundingSphere ? g.boundingSphere.radius : 1;
    o.updateWorldMatrix && o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements;
    const k = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])) || 1;
    return (o._bcw = r * k >= PERF.minCasterR);
  }
  /** Descarta piezas cuyo tamano en pantalla es < ~1 px (histeresis para que no parpadeen). Se ejecuta cada PERF.cullEvery cuadros. */
  _cullSmall() {
    const cam = this.camera, H = this.engine.getRenderHeight(true) || 1, k = 0.5 * H / Math.tan(cam.fov / 2), cp = cam.globalPosition || cam.position; let n = 0;
    const list = this._meshObjs;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], bn = o._bn; if (!bn || !bn.isEnabled()) continue;
      const bs = bn.getBoundingInfo().boundingSphere, dx = bs.centerWorld.x - cp.x, dy = bs.centerWorld.y - cp.y, dz = bs.centerWorld.z - cp.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3, px = bs.radiusWorld * k / d;
      if (bn.isVisible) { if (px < PERF.cullPxHide && d > bs.radiusWorld * 1.5) { bn.isVisible = false; o._bcull = true; } }
      else if (o._bcull && (px > PERF.cullPxShow || d <= bs.radiusWorld * 1.5)) { bn.isVisible = true; o._bcull = false; }
      if (o._bcull) n++;
    }
    this.perf.culled = n;
  }
  /** Oclusion por consultas de GPU (optimista) en piezas medianas/grandes. Evaluada: sin ganancia medible en el banco de pruebas, por eso queda apagada por defecto. */
  setOcclusion(on) { const B = BJS(); for (const o of this._meshObjs) { const bn = o._bn; if (!bn) continue; const g = o.geometry, r = g && g.boundingSphere ? g.boundingSphere.radius : 0; bn.occlusionType = on && r > 0.12 ? B.AbstractMesh.OCCLUSION_TYPE_OPTIMISTIC : B.AbstractMesh.OCCLUSION_TYPE_NONE; if (on) bn.occlusionQueryAlgorithmType = B.AbstractMesh.OCCLUSION_QUERY_ALGORITHM_TYPE_CONSERVATIVE; } }
  _setCaster(bn, on) {
    if (on) { this._casters.add(bn); if (this._sg) this._sg.addShadowCaster(bn, false); } else { this._casters.delete(bn); if (this._sg) this._sg.removeShadowCaster(bn, false); }
  }
  // ------------------------------------------------------------------ luces
  _syncLights() {
    const B = BJS(), list = this._lightList, used = new Set(); let prio = 200, ls = 0; this.ctx.shadowLight = null;
    for (const l of list) {
      let bl = l._bl;
      if (!bl) {
        if (l.isDirectionalLight) bl = new B.DirectionalLight('dl' + l.id, new B.Vector3(0, -1, 0), this.scene);
        else if (l.isSpotLight) bl = new B.SpotLight('sl' + l.id, new B.Vector3(), new B.Vector3(0, -1, 0), l.angle * 2, 1, this.scene);
        else if (l.isPointLight) bl = new B.PointLight('pl' + l.id, new B.Vector3(), this.scene);
        else if (l.isHemisphereLight) bl = new B.HemisphericLight('hl' + l.id, new B.Vector3(0, 1, 0), this.scene);
        else if (l.isAmbientLight) { bl = new B.HemisphericLight('al' + l.id, new B.Vector3(0, 1, 0), this.scene); }
        if (!bl) continue; l._bl = bl; bl.specular = l.isHemisphereLight || l.isAmbientLight ? new B.Color3(0, 0, 0) : new B.Color3(1, 1, 1); bl.renderPriority = prio; if (l.isPointLight || l.isSpotLight) bl.falloffType = B.Light.FALLOFF_STANDARD; l._bset = false;
      }
      const soloEn = l.userData && l.userData.soloEn;
      if (soloEn && (l._bsoloN === undefined || this._frame % 120 === 0)) {   // lista de mallas afectadas (se revisa cada 2 s por si se crean piezas nuevas)
        const arr = []; soloEn.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o._bn) arr.push(o._bn); });
        if (arr.length !== l._bsoloN) { l._bsoloN = arr.length; bl.includedOnlyMeshes = arr; }
      }
      used.add(l); bl.renderPriority = prio--; l.updateWorldMatrix(true, false);
      const e = l.matrixWorld.elements, c = l.color, k = l.intensity; ls += (k + c.r * 2 + c.g * 3 + c.b * 5 + e[12] * 7 + e[13] * 11 + e[14] * 13 + (l.visible === false ? 17 : 0) + (l.angle || 0) * 19 + (l.distance || 0) * 23) * (prio - 180.5);
      // OPTIMIZACION: una luz NUNCA se deshabilita en Babylon (setEnabled cambia el numero de luces de cada material y obliga a
      // RECOMPILAR los shaders de cientos de materiales: tiron de 100-500 ms al frenar, poner reversa, parpadear las direccionales,
      // abrir el cofre o pasar a P). Una luz "apagada" queda encendida con intensidad 0: el conjunto de luces es constante y
      // los shaders se compilan una sola vez en la pantalla de carga.
      const on = l.visible !== false && k > 1e-4 && this._chainVisible(l); if (l._bon !== true) { l._bon = true; bl.setEnabled(true); } if (!on) { if (bl.intensity !== 0) bl.intensity = 0; continue; }
      if (l.isAmbientLight) { bl.diffuse.set(c.r, c.g, c.b); bl.groundColor.set(c.r, c.g, c.b); bl.intensity = k * CAL.hemi; continue; }
      if (l.isHemisphereLight) {
        const up = this.ctx.v3.copyFromFloats(e[12], e[13], e[14]); if (up.lengthSquared() < 1e-8) up.copyFromFloats(0, 1, 0); up.normalize(); bl.direction.copyFrom(up);
        bl.diffuse.set(c.r, c.g, c.b); bl.groundColor.set(l.groundColor.r, l.groundColor.g, l.groundColor.b); bl.intensity = k * CAL.hemi; continue;
      }
      bl.position.set(e[12], e[13], e[14]); bl.diffuse.set(c.r, c.g, c.b);
      if (l.isDirectionalLight || l.isSpotLight) {
        const t = l.target; let tx = 0, ty = 0, tz = 0; if (t) { t.updateWorldMatrix(true, false); const te = t.matrixWorld.elements; tx = te[12]; ty = te[13]; tz = te[14]; }
        let dx = tx - e[12], dy = ty - e[13], dz = tz - e[14]; const dl = Math.hypot(dx, dy, dz) || 1; bl.direction.set(dx / dl, dy / dl, dz / dl);
      }
      if (l.isDirectionalLight) {
        bl.intensity = k * CAL.dir;
        if (l.castShadow && l.shadow) { this._shadowFor(l, bl); }
      } else if (l.isSpotLight) {
        bl.angle = l.angle * 2; bl.innerAngle = l.angle * 2 * (1 - l.penumbra); bl.exponent = 1; bl.range = l.distance > 0 ? l.distance * (l.decay >= 2 ? CAL.rangeK : 1) : 1e5; bl.intensity = k * CAL.spot;
      } else if (l.isPointLight) { bl.range = l.distance > 0 ? l.distance * (l.decay >= 2 ? CAL.rangeK : 1) : 1e5; bl.intensity = k * CAL.point; }
    }
    this._lightSig = ls + list.length * 0.123;
    for (const l of this._lights) if (!used.has(l) && l._bl) { l._bl.dispose(); l._bl = null; }
    this._lights = list.filter((l) => l._bl);
  }
  _chainVisible(o) { for (let p = o.parent; p; p = p.parent) if (p.visible === false) return false; return true; }
  _shadowFor(l, bl) {
    const B = BJS(), sh = l.shadow, cam = sh.camera;
    if (!this.shadowMap.enabled) return;
    if (!this._sg || this._sgLight !== bl) {
      if (this._sg) this._sg.dispose(); const sz = sh.mapSize.x || 1024; this._sgLight = bl; const sg = this._sg = new B.ShadowGenerator(sz, bl, true);
      sg.usePercentageCloserFiltering = true; sg.filteringQuality = B.ShadowGenerator.QUALITY_LOW; sg.transparencyShadow = false; sg.useKernelBlur = false; sg.setDarkness(0);
      bl.autoUpdateExtends = false; bl.autoCalcShadowZBounds = false; for (const bn of this._casters) sg.addShadowCaster(bn, false);
      sg.getShadowMap().refreshRate = 0; this.shadowMap.needsUpdate = true;
    }
    bl.orthoLeft = cam.left; bl.orthoRight = cam.right; bl.orthoTop = cam.top; bl.orthoBottom = cam.bottom; bl.shadowMinZ = cam.near; bl.shadowMaxZ = cam.far;
    this._sg.bias = Math.abs(sh.bias || 0.0005) * CAL.shadowBias; this._sg.normalBias = (sh.normalBias || 0) + CAL.shadowNormalBias; this.ctx.shadowLight = bl;
  }
  _syncShadowRefresh() {
    if (!this._sg) return; const sm = this._sg.getShadowMap(), B = BJS();
    if (this.shadowMap.autoUpdate) { if (sm.refreshRate !== 1) sm.refreshRate = 1; } else { if (sm.refreshRate === 1) sm.refreshRate = 0; if (this.shadowMap.needsUpdate) { sm.refreshRate = 0; } }
    this.shadowMap.needsUpdate = false;
  }
  // ------------------------------------------------------------------ entorno
  _syncEnvironment(sc) {
    const B = BJS(), env = sc.environment;
    if (!env) { if (this._envObj) { this.scene.environmentTexture = null; this._envObj = null; } return; }
    if (this._envObj === env) return; this._envObj = env;
    if (env.isEnvCube) {
      const tex = new B.RawCubeTexture(this.scene, env.faces, env.size, B.Constants.TEXTUREFORMAT_RGBA, B.Constants.TEXTURETYPE_FLOAT, true, false, B.Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
      tex.gammaSpace = false; tex.lodGenerationScale = CAL.lodScale; env._bt = tex;
      this.scene.environmentTexture = tex; this.scene.environmentIntensity = CAL.env;
      try { const f = new B.HDRFiltering(this.engine, { hdrScale: 1, quality: B.Constants.TEXTURE_FILTERING_QUALITY_MEDIUM }); Promise.resolve(f.prefilter(tex)).then(() => { tex.lodGenerationScale = CAL.lodScale; env._ready = true; }).catch((e) => { console.warn('[B3] prefiltrado del entorno no disponible', e); }); } catch (e) { console.warn('[B3] HDRFiltering no disponible', e); }
    }
  }
  // ------------------------------------------------------------------ cuadro
  _syncFog(sc) {
    const B = BJS(), f = sc.fog, s = this.scene;
    if (!f) { if (s.fogMode !== 0) s.fogMode = 0; this.ctx.fog = null; return; }
    s.fogMode = B.Scene.FOGMODE_LINEAR; s.fogStart = f.near; s.fogEnd = f.far; s.fogColor.set(f.color.r, f.color.g, f.color.b); this.ctx.fog = f;
  }
  _syncCamera(cam) {
    cam.updateMatrixWorld(true); const B = BJS(), e = cam.matrixWorld.elements, bc = this.camera;
    cam.matrixWorld.decompose(_p, _q, _s);
    if (isFinite(_p.x) && isFinite(_p.y) && isFinite(_p.z)) bc.position.set(_p.x, _p.y, _p.z);
    if (!bc.rotationQuaternion) bc.rotationQuaternion = new B.Quaternion();
    if (isFinite(_q._x) && isFinite(_q._y) && isFinite(_q._z) && isFinite(_q._w)) bc.rotationQuaternion.set(_q._x, _q._y, _q._z, _q._w);
    const fov = isFinite(cam.fov) && cam.fov > 1 ? cam.fov : 60;
    bc.fov = fov * Math.PI / 180 / (cam.zoom || 1); bc.minZ = cam.near || 0.1; bc.maxZ = cam.far || 1000;
    this.ctx.camPos.set(bc.position.x, bc.position.y, bc.position.z); this.ctx.camera3 = cam;
    if (this.scene.activeCamera !== bc) this.scene.activeCamera = bc;
  }
  render(sc, cam) {
    const B = BJS(); this._frame++; this.ctx.scene = this.scene; this.ctx.frame = this._frame; this._moved = 0;
    const postCambio = this._postDirty || this._lastExp !== this.toneMappingExposure || this._lastTM !== this.toneMapping; if (postCambio) this._applyPost();
    this.ctx.dirty = 0; this.ctx.uSum = 0; const sombraPedida = !!this.shadowMap.needsUpdate || !!this.shadowMap.autoUpdate;
    sc.updateMatrixWorld(false); this._syncCamera(cam);   // solo las ramas que cambiaron (ver Object3D.updateMatrix): las piezas quietas no se recalculan
    const bg = sc.background; if (bg && bg.isColor) this.scene.clearColor.set(bg.r, bg.g, bg.b, 1); else this.scene.clearColor.set(0, 0, 0, 1);
    const t0 = performance.now();
    this._syncFog(sc); this._lightList = []; this._walk(sc, null); this._syncLights(); if (this.ctx.shadowLight && this.ctx.shadowMats) for (const sm of this.ctx.shadowMats) if (sm.activeLight !== this.ctx.shadowLight) sm.activeLight = this.ctx.shadowLight; this._syncEnvironment(sc); this._syncShadowRefresh();
    if (this._frame % 120 === 0) this._sweep();
    if (this._cullOn && this._frame % PERF.cullEvery === 0) this._cullSmall();
    const t1 = performance.now();
    // REPOSO: si nada cambio desde el ultimo cuadro dibujado (ni piezas, ni camara, ni luces, ni materiales, ni sombras) y el usuario
    // no esta interactuando, la imagen seria identica: no se le pide nada a la GPU y el lienzo conserva el ultimo cuadro.
    // Asi, con el auto quieto, la GPU descansa y la pagina (paneles, botones) responde sin tirones. Cada 15 cuadros se dibuja
    // de todos modos por seguridad (texturas que terminan de cargar en segundo plano, etc.). Se desactiva con ?sinreposo.
    const e = cam.matrixWorld.elements, f = sc.fog, bgc = this.scene.clearColor;
    const firma = e[0] + e[1] * 2 + e[2] * 3 + e[4] * 5 + e[5] * 7 + e[6] * 11 + e[8] * 13 + e[9] * 17 + e[10] * 19 + e[12] * 23 + e[13] * 29 + e[14] * 31 + (cam.fov || 0) * 37 + (cam.zoom || 1) * 41 + (cam.aspect || 0) * 43
      + (this._lightSig || 0) * 1.0001 + (this.ctx.uSum || 0) * 1.0003 + (f ? f.near * 47 + f.far * 53 + f.color.r + f.color.g * 2 + f.color.b * 3 : 0) + bgc.r * 59 + bgc.g * 61 + bgc.b * 67 + this.engine.getRenderWidth() * 71 + this.engine.getRenderHeight() * 73 + this.toneMappingExposure * 79;
    const dibujar = !this.idleSkip || this._moved > 0 || (this.ctx.dirty || 0) > 0 || firma !== this._firma || sombraPedida || postCambio || this._frame - this._ultimoDibujo >= 15 || performance.now() < (this._forzarHasta || 0);
    this._firma = firma; this.perf.skipped = dibujar ? 0 : (this.perf.skipped || 0) + 1;
    if (dibujar) { this._ultimoDibujo = this._frame; this.engine.beginFrame(); this.scene.render(); this.engine.endFrame(); }
    const t2 = performance.now(), P = this.perf; P.walkMs += ((t1 - t0) - P.walkMs) * 0.1; P.renderMs += ((t2 - t1) - P.renderMs) * 0.1; P.casters = this._casters.size; P.moved = this._moved;
    const inf = this.engine._drawCalls; this.info.render.calls = inf ? inf.current : 0; this.info.render.frame = this._frame;
  }
  _sweep() {
    for (const o of this._objs) if (o._seen < this._frame - 100 && (o._removed || !this._attached(o))) { if (o._bn) { o._bn.dispose(false, false); o._bn = null; } this._objs.delete(o); this._casters.delete(o._bn); }
  }
  _attached(o) { let p = o; while (p.parent) p = p.parent; return p.isScene; }
  /** crea los materiales y compila los programas antes del primer cuadro (pantalla de carga) */
  async compileAsync(sc, cam) {
    this._frame++; this._lightList = []; sc.updateMatrixWorld(true); this._syncCamera(cam); this._syncFog(sc); this._walk(sc, null); this._syncLights(); if (this.ctx.shadowLight && this.ctx.shadowMats) for (const sm of this.ctx.shadowMats) if (sm.activeLight !== this.ctx.shadowLight) sm.activeLight = this.ctx.shadowLight; this._syncEnvironment(sc);
    if (this._postDirty) this._applyPost(); try { await this.scene.whenReadyAsync(); } catch (e) { /* sigue */ }
  }
  compile(sc, cam) { this._frame++; this._lightList = []; sc.updateMatrixWorld(true); this._syncCamera(cam); this._syncFog(sc); this._walk(sc, null); this._syncLights(); if (this.ctx.shadowLight && this.ctx.shadowMats) for (const sm of this.ctx.shadowMats) if (sm.activeLight !== this.ctx.shadowLight) sm.activeLight = this.ctx.shadowLight; this._syncEnvironment(sc); }
  /** lee un pixel (pruebas) */
  async readPixels() { return this.engine.readPixels(0, 0, this.engine.getRenderWidth(), this.engine.getRenderHeight()); }
}
const _p = new Vector3(), _s = new Vector3(); import { Quaternion } from './math.mjs'; const _q = new Quaternion();
