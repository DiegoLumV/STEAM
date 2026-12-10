// b3/scene.mjs — grafo de escena (Object3D/Group/Mesh/...), materiales y texturas como DATOS. El puente con Babylon.js esta en babylon_bridge.mjs.
import { Vector3, Matrix4, Quaternion, Euler, Color, Vector2, Matrix3, Box3 } from './math.mjs';
import { BufferAttribute, BufferGeometry } from './geometry.mjs';
let _id = 1;
export const FrontSide = 0, BackSide = 1, DoubleSide = 2;
export const NoBlending = 0, NormalBlending = 1, AdditiveBlending = 2, SubtractiveBlending = 3, MultiplyBlending = 4;
export const LinearEncoding = 3000, sRGBEncoding = 3001;
export const RepeatWrapping = 1000, ClampToEdgeWrapping = 1001, MirroredRepeatWrapping = 1002;
export const LinearFilter = 1006, NearestFilter = 1003, LinearMipmapLinearFilter = 1008, LinearMipmapNearestFilter = 1007;
export const NoToneMapping = 0, ACESFilmicToneMapping = 4, LinearToneMapping = 1;
export const PCFSoftShadowMap = 2, PCFShadowMap = 1, BasicShadowMap = 0;
export const HalfFloatType = 1016, RGBAFormat = 1023, UnsignedByteType = 1009;

export class Object3D {
  constructor() {
    this.id = _id++; this.name = ''; this.type = 'Object3D'; this.parent = null; this.children = []; this.up = new Vector3(0, 1, 0);
    this.position = new Vector3(); this.rotation = new Euler(); this.quaternion = new Quaternion(); this.scale = new Vector3(1, 1, 1);
    this.rotation._cb = () => { const q = _q.setFromEuler(this.rotation); this.quaternion._x = q._x; this.quaternion._y = q._y; this.quaternion._z = q._z; this.quaternion._w = q._w; };
    this.quaternion._cb = () => { const e = _e.setFromQuaternion(this.quaternion, this.rotation.order); this.rotation._x = e._x; this.rotation._y = e._y; this.rotation._z = e._z; };
    this.matrix = new Matrix4(); this.matrixWorld = new Matrix4(); this.matrixAutoUpdate = true; this.matrixWorldNeedsUpdate = false;
    this.visible = true; this.castShadow = false; this.receiveShadow = false; this.frustumCulled = true; this.renderOrder = 0; this.userData = {}; this.layers = { mask: 1, set() {}, enable() {}, disable() {}, test() { return true; } };
  }
  add(...objs) { for (const o of objs) { if (o === this || !o) continue; if (o.parent) o.parent.remove(o); o.parent = this; this.children.push(o); o.matrixWorldNeedsUpdate = true; this._bridgeDirty = true; } return this; }
  remove(...objs) { for (const o of objs) { const i = this.children.indexOf(o); if (i !== -1) { o.parent = null; this.children.splice(i, 1); o._removed = true; } } return this; }
  removeFromParent() { this.parent && this.parent.remove(this); return this; }
  clear() { for (const c of this.children) c.parent = null; this.children.length = 0; return this; }
  attach(o) { this.updateWorldMatrix(true, false); _m1.copy(this.matrixWorld).invert(); if (o.parent) { o.parent.updateWorldMatrix(true, false); _m1.multiply(o.parent.matrixWorld); } o.applyMatrix4(_m1); this.add(o); o.updateWorldMatrix(false, true); return this; }
  getObjectByName(n) { if (this.name === n) return this; for (const c of this.children) { const r = c.getObjectByName(n); if (r) return r; } return undefined; }
  getObjectById(id) { if (this.id === id) return this; for (const c of this.children) { const r = c.getObjectById(id); if (r) return r; } return undefined; }
  traverse(cb) { cb(this); for (let i = 0; i < this.children.length; i++) this.children[i].traverse(cb); }
  traverseVisible(cb) { if (!this.visible) return; cb(this); for (const c of this.children) c.traverseVisible(cb); }
  traverseAncestors(cb) { if (this.parent) { cb(this.parent); this.parent.traverseAncestors(cb); } }
  // Rendimiento: solo se recompone la matriz local si de verdad cambio la posicion, rotacion o escala (cache de 10 numeros por objeto).
  // Asi, en cada cuadro las miles de piezas quietas ya no recalculan su matriz ni la de sus hijas; las que se mueven, si.
  updateMatrix() {
    const p = this.position, q = this.quaternion, s = this.scale; let c = this._mc;
    if (c && c[0] === p.x && c[1] === p.y && c[2] === p.z && c[3] === q._x && c[4] === q._y && c[5] === q._z && c[6] === q._w && c[7] === s.x && c[8] === s.y && c[9] === s.z) return;
    if (!c) c = this._mc = new Float64Array(10);
    c[0] = p.x; c[1] = p.y; c[2] = p.z; c[3] = q._x; c[4] = q._y; c[5] = q._z; c[6] = q._w; c[7] = s.x; c[8] = s.y; c[9] = s.z;
    this.matrix.compose(p, q, s); this.matrixWorldNeedsUpdate = true;
  }
  updateMatrixWorld(force) {
    if (this.matrixAutoUpdate) this.updateMatrix(); else this.matrixWorldNeedsUpdate = true;   // matriz manual: siempre se recalcula (conservador)
    if (this.matrixWorldNeedsUpdate || force) { if (!this.parent) this.matrixWorld.copy(this.matrix); else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); this.matrixWorldNeedsUpdate = false; force = true; }
    for (const c of this.children) c.updateMatrixWorld(force);
  }
  updateWorldMatrix(up, down) {
    if (up && this.parent) this.parent.updateWorldMatrix(true, false); if (this.matrixAutoUpdate) this.updateMatrix();
    if (!this.parent) this.matrixWorld.copy(this.matrix); else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    if (down) for (const c of this.children) c.updateWorldMatrix(false, true);
  }
  localToWorld(v) { this.updateWorldMatrix(true, false); return v.applyMatrix4(this.matrixWorld); }
  worldToLocal(v) { this.updateWorldMatrix(true, false); return v.applyMatrix4(_m1.copy(this.matrixWorld).invert()); }
  getWorldPosition(t = new Vector3()) { this.updateWorldMatrix(true, false); return t.setFromMatrixPosition(this.matrixWorld); }
  getWorldQuaternion(t = new Quaternion()) { this.updateWorldMatrix(true, false); this.matrixWorld.decompose(_v1, t, _v2); return t; }
  getWorldScale(t = new Vector3()) { this.updateWorldMatrix(true, false); this.matrixWorld.decompose(_v1, _q, t); return t; }
  getWorldDirection(t = new Vector3()) { this.updateWorldMatrix(true, false); const e = this.matrixWorld.elements; return t.set(e[8], e[9], e[10]).normalize(); }
  lookAt(x, y, z) {
    const tg = x.isVector3 ? _v1.copy(x) : _v1.set(x, y, z); this.updateWorldMatrix(true, false); _v2.setFromMatrixPosition(this.matrixWorld);
    if (this.isCamera || this.isLight) _m1.lookAt(_v2, tg, this.up); else _m1.lookAt(tg, _v2, this.up);
    this.quaternion.setFromRotationMatrix(_m1); if (this.parent) { _m1.extractRotation(this.parent.matrixWorld); _q.setFromRotationMatrix(_m1); this.quaternion.premultiply(_q.invert()); }
  }
  applyMatrix4(m) { if (this.matrixAutoUpdate) this.updateMatrix(); this.matrix.premultiply(m); this.matrix.decompose(this.position, this.quaternion, this.scale); return this; }
  applyQuaternion(q) { this.quaternion.premultiply(q); return this; }
  setRotationFromAxisAngle(a, ang) { this.quaternion.setFromAxisAngle(a, ang); } setRotationFromQuaternion(q) { this.quaternion.copy(q); } setRotationFromEuler(e) { this.quaternion.setFromEuler(e); }
  setRotationFromMatrix(m) { this.quaternion.setFromRotationMatrix(m); }
  rotateOnAxis(a, ang) { _q.setFromAxisAngle(a, ang); this.quaternion.multiply(_q); return this; }
  rotateOnWorldAxis(a, ang) { _q.setFromAxisAngle(a, ang); this.quaternion.premultiply(_q); return this; }
  rotateX(a) { return this.rotateOnAxis(_ax, a); } rotateY(a) { return this.rotateOnAxis(_ay, a); } rotateZ(a) { return this.rotateOnAxis(_az, a); }
  translateOnAxis(a, d) { _v1.copy(a).applyQuaternion(this.quaternion); this.position.add(_v1.multiplyScalar(d)); return this; }
  translateX(d) { return this.translateOnAxis(_ax, d); } translateY(d) { return this.translateOnAxis(_ay, d); } translateZ(d) { return this.translateOnAxis(_az, d); }
  copy(s, recursive = true) {
    this.name = s.name; this.up.copy(s.up); this.position.copy(s.position); this.rotation.order = s.rotation.order; this.quaternion.copy(s.quaternion); this.scale.copy(s.scale); this.matrix.copy(s.matrix); this.matrixWorld.copy(s.matrixWorld);
    this.visible = s.visible; this.castShadow = s.castShadow; this.receiveShadow = s.receiveShadow; this.frustumCulled = s.frustumCulled; this.renderOrder = s.renderOrder; this.userData = JSON.parse(JSON.stringify(s.userData || {}));
    if (recursive) for (const c of s.children) this.add(c.clone()); return this;
  }
  clone(recursive) { return new this.constructor().copy(this, recursive); }
}
Object3D.prototype.isObject3D = true;
const _q = new Quaternion(), _e = new Euler(), _m1 = new Matrix4(), _v1 = new Vector3(), _v2 = new Vector3(), _ax = new Vector3(1, 0, 0), _ay = new Vector3(0, 1, 0), _az = new Vector3(0, 0, 1);
export class Group extends Object3D { constructor() { super(); this.type = 'Group'; } }
Group.prototype.isGroup = true;
export class Scene extends Object3D { constructor() { super(); this.type = 'Scene'; this.background = null; this.environment = null; this.fog = null; this.overrideMaterial = null; this.autoUpdate = true; } }
Scene.prototype.isScene = true;
export class Fog { constructor(color, near = 1, far = 1000) { this.color = new Color(color); this.near = near; this.far = far; } clone() { return new Fog(this.color.getHex(), this.near, this.far); } }

// ------------------------------------------------------------------ texturas
export class Texture {
  constructor(image) { this.id = _id++; this.image = image; this.name = ''; this.wrapS = ClampToEdgeWrapping; this.wrapT = ClampToEdgeWrapping; this.magFilter = LinearFilter; this.minFilter = LinearMipmapLinearFilter; this.anisotropy = 1; this.encoding = LinearEncoding; this.repeat = new Vector2(1, 1); this.offset = new Vector2(0, 0); this.flipY = true; this.generateMipmaps = true; this.needsUpdate = true; this.version = 0; this.format = RGBAFormat; this.type = UnsignedByteType; this.center = new Vector2(0, 0); this.rotation = 0; this.userData = {}; }
  clone() { const t = new this.constructor(this.image); t.wrapS = this.wrapS; t.wrapT = this.wrapT; t.anisotropy = this.anisotropy; t.encoding = this.encoding; t.repeat.copy(this.repeat); t.offset.copy(this.offset); t.magFilter = this.magFilter; t.minFilter = this.minFilter; t.flipY = this.flipY; return t; }
  dispose() { this._disposed = true; }
}
Texture.prototype.isTexture = true;
export class CanvasTexture extends Texture { constructor(c, ...r) { super(c); this.isCanvasTexture = true; } }
export class DataTexture extends Texture { constructor(data, w, h) { super({ data, width: w, height: h }); this.isDataTexture = true; } }

// ------------------------------------------------------------------ materiales
export class Material {
  constructor() {
    this.id = _id++; this.name = ''; this.type = 'Material'; this.side = FrontSide; this.transparent = false; this.opacity = 1; this.depthWrite = true; this.depthTest = true; this.blending = NormalBlending; this.visible = true; this.alphaTest = 0;
    this.polygonOffset = false; this.polygonOffsetFactor = 0; this.polygonOffsetUnits = 0; this.fog = true; this.userData = {}; this.vertexColors = false; this.flatShading = false; this.wireframe = false; this.needsUpdate = false; this.colorWrite = true; this.toneMapped = true; this.version = 0;
  }
  setValues(p) { if (!p) return; for (const k in p) { const v = p[k]; if (v === undefined) continue; const cur = this[k]; if (cur && cur.isColor) { if (v.isColor) cur.copy(v); else cur.set(v); } else this[k] = v; } }
  clone() { const m = new this.constructor(); for (const k of Object.keys(this)) { if (k === 'id') continue; const v = this[k]; if (v && v.isColor) m[k].copy(v); else if (v && v.isVector2) m[k].copy(v); else if (k === 'userData') m[k] = { ...v }; else if (k[0] !== '_') m[k] = v; } return m; }
  copy(s) { for (const k of Object.keys(s)) { if (k === 'id' || k[0] === '_') continue; const v = s[k]; if (v && v.isColor) this[k].copy(v); else this[k] = v; } return this; }
  dispose() { this._disposed = true; }
  onBeforeCompile() {}
}
Material.prototype.isMaterial = true;
export class MeshStandardMaterial extends Material {
  constructor(p) {
    super(); this.type = 'MeshStandardMaterial'; this.color = new Color(0xffffff); this.roughness = 1; this.metalness = 0; this.emissive = new Color(0x000000); this.emissiveIntensity = 1; this.envMapIntensity = 1;
    this.map = null; this.normalMap = null; this.normalScale = new Vector2(1, 1); this.roughnessMap = null; this.metalnessMap = null; this.aoMap = null; this.aoMapIntensity = 1; this.emissiveMap = null; this.alphaMap = null; this.bumpMap = null; this.bumpScale = 1; this.envMap = null; this.lightMap = null;
    this.isMeshStandardMaterial = true; this.setValues(p);
  }
}
export class MeshPhysicalMaterial extends MeshStandardMaterial {
  constructor(p) { super(); this.type = 'MeshPhysicalMaterial'; this.clearcoat = 0; this.clearcoatRoughness = 0; this.reflectivity = 0.5; this.transmission = 0; this.ior = 1.5; this.sheen = 0; this.thickness = 0; this.attenuationColor = new Color(1, 1, 1); this.attenuationDistance = Infinity; this.isMeshPhysicalMaterial = true; this.setValues(p); }
}
export class MeshBasicMaterial extends Material { constructor(p) { super(); this.type = 'MeshBasicMaterial'; this.color = new Color(0xffffff); this.map = null; this.alphaMap = null; this.envMap = null; this.isMeshBasicMaterial = true; this.setValues(p); } }
export class MeshLambertMaterial extends MeshBasicMaterial { constructor(p) { super(p); this.type = 'MeshLambertMaterial'; this.emissive = new Color(0); } }
export class PointsMaterial extends Material { constructor(p) { super(); this.type = 'PointsMaterial'; this.color = new Color(0xffffff); this.size = 1; this.sizeAttenuation = true; this.map = null; this.isPointsMaterial = true; this.setValues(p); } }
export class SpriteMaterial extends Material { constructor(p) { super(); this.type = 'SpriteMaterial'; this.color = new Color(0xffffff); this.map = null; this.rotation = 0; this.sizeAttenuation = true; this.transparent = true; this.isSpriteMaterial = true; this.setValues(p); } }
export class ShadowMaterial extends Material { constructor(p) { super(); this.type = 'ShadowMaterial'; this.color = new Color(0); this.transparent = true; this.isShadowMaterial = true; this.setValues(p); } }
export class ShaderMaterial extends Material {
  constructor(p) { super(); this.type = 'ShaderMaterial'; this.uniforms = {}; this.vertexShader = ''; this.fragmentShader = ''; this.isShaderMaterial = true; this.setValues(p); }
  clone() { const m = super.clone(); m.uniforms = UniformsUtils.clone(this.uniforms); return m; }
}
export const UniformsUtils = {
  clone(u) { const o = {}; for (const k in u) { const v = u[k].value; o[k] = { value: v && v.clone ? v.clone() : v }; } return o; },
};

// ------------------------------------------------------------------ mallas
export class Mesh extends Object3D {
  constructor(geometry = new BufferGeometry(), material = new MeshBasicMaterial({ color: 0xffffff })) { super(); this.type = 'Mesh'; this.geometry = geometry; this.material = material; }
  copy(s, r) { super.copy(s, r); this.geometry = s.geometry; this.material = s.material; return this; }
}
Mesh.prototype.isMesh = true;
export class InstancedMesh extends Mesh {
  constructor(g, m, count) { super(g, m); this.type = 'InstancedMesh'; this.instanceMatrix = new BufferAttribute(new Float32Array(count * 16), 16); this.instanceColor = null; this.count = count; this._max = count; this.frustumCulled = false; for (let i = 0; i < count; i++) new Matrix4().toArray(this.instanceMatrix.array, i * 16); }
  setMatrixAt(i, m) { m.toArray(this.instanceMatrix.array, i * 16); } getMatrixAt(i, m) { m.fromArray(this.instanceMatrix.array, i * 16); }
  setColorAt(i, c) { if (!this.instanceColor) this.instanceColor = new BufferAttribute(new Float32Array(this._max * 3), 3); c.toArray(this.instanceColor.array, i * 3); }
}
InstancedMesh.prototype.isInstancedMesh = true;
export class Points extends Object3D { constructor(g = new BufferGeometry(), m = new PointsMaterial()) { super(); this.type = 'Points'; this.geometry = g; this.material = m; } }
Points.prototype.isPoints = true;
export class Sprite extends Object3D { constructor(m = new SpriteMaterial()) { super(); this.type = 'Sprite'; this.material = m; this.center = new Vector2(0.5, 0.5); } }
Sprite.prototype.isSprite = true;
export class GridHelper extends Object3D { constructor(size = 10, divisions = 10, c1 = 0x444444, c2 = 0x888888) { super(); this.type = 'GridHelper'; this.size = size; this.divisions = divisions; this.color1 = new Color(c1); this.color2 = new Color(c2); } }
GridHelper.prototype.isGridHelper = true;

// ------------------------------------------------------------------ luces y camara
export class Light extends Object3D { constructor(color = 0xffffff, intensity = 1) { super(); this.color = new Color(color); this.intensity = intensity; this.isLight = true; } }
export class PointLight extends Light { constructor(c, i = 1, distance = 0, decay = 1) { super(c, i); this.type = 'PointLight'; this.distance = distance; this.decay = decay; this.isPointLight = true; this.shadow = { camera: { near: 0.5, far: 500 }, mapSize: new Vector2(512, 512), bias: 0 }; } }
export class DirectionalLight extends Light {
  constructor(c, i = 1) { super(c, i); this.type = 'DirectionalLight'; this.isDirectionalLight = true; this.target = new Object3D(); this.shadow = { camera: { near: 0.5, far: 500, left: -5, right: 5, top: 5, bottom: -5, updateProjectionMatrix() {} }, mapSize: new Vector2(512, 512), bias: 0, normalBias: 0, radius: 1 }; }
}
export class SpotLight extends Light {
  constructor(c, i = 1, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 1) { super(c, i); this.type = 'SpotLight'; this.isSpotLight = true; this.distance = distance; this.angle = angle; this.penumbra = penumbra; this.decay = decay; this.target = new Object3D(); this.shadow = { camera: { near: 0.5, far: 500 }, mapSize: new Vector2(512, 512), bias: 0 }; }
}
export class HemisphereLight extends Light { constructor(sky, ground, i = 1) { super(sky, i); this.type = 'HemisphereLight'; this.groundColor = new Color(ground); this.isHemisphereLight = true; } }
export class AmbientLight extends Light { constructor(c, i = 1) { super(c, i); this.type = 'AmbientLight'; this.isAmbientLight = true; } }
export class PerspectiveCamera extends Object3D {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) { super(); this.type = 'PerspectiveCamera'; this.isCamera = true; this.isPerspectiveCamera = true; this.fov = fov; this.zoom = 1; this.near = near; this.far = far; this.aspect = aspect; this.projectionMatrix = new Matrix4(); this.projectionMatrixInverse = new Matrix4(); this.matrixWorldInverse = new Matrix4(); this.updateProjectionMatrix(); }
  updateProjectionMatrix() { const near = this.near; let top = near * Math.tan(Math.PI / 180 * 0.5 * this.fov) / this.zoom, h = 2 * top, w = this.aspect * h, left = -0.5 * w; this.projectionMatrix.makePerspective(left, left + w, top, top - h, near, this.far); this.projectionMatrixInverse.copy(this.projectionMatrix).invert(); }
  updateMatrixWorld(f) { super.updateMatrixWorld(f); this.matrixWorldInverse.copy(this.matrixWorld).invert(); }
}
