// b3/materials.mjs — traduce materiales y texturas de B3 a Babylon.js (PBRMaterial, StandardMaterial, ShaderMaterial + plugins GLSL).
import { DoubleSide, BackSide, AdditiveBlending, MultiplyBlending, SubtractiveBlending, RepeatWrapping, MirroredRepeatWrapping, sRGBEncoding, LinearFilter, NearestFilter } from './scene.mjs';
const BJS = () => { const b = globalThis.BABYLON; if (!b) throw new Error('Babylon.js no esta cargado (CDN)'); return b; };

// ------------------------------------------------------------------ texturas
/** convierte un mapa de alturas (canvas) en mapa de normales (espacio tangente) */
function heightToNormalCanvas(src, strength) {
  const w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), s = src.getContext('2d').getImageData(0, 0, w, h), o = g.createImageData(w, h), a = s.data, d = o.data;
  const H = (x, y) => a[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength; let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(o, 0, 0); return c;
}
const isCanvas = (i) => !!i && (typeof i.getContext === 'function');
function createBT(ctx, t, opts) {
  const B = BJS(), img = t.image, flipY = t.flipY !== false;
  const trilinear = t.generateMipmaps !== false && t.minFilter !== LinearFilter && t.minFilter !== NearestFilter;
  const mode = t.magFilter === NearestFilter ? B.Texture.NEAREST_SAMPLINGMODE : (trilinear ? B.Texture.TRILINEAR_SAMPLINGMODE : B.Texture.BILINEAR_SAMPLINGMODE);
  if (isCanvas(img)) {
    const src = opts.height ? heightToNormalCanvas(img, opts.strength || 2) : img;
    const bt = new B.DynamicTexture('b3tex' + t.id, src, ctx.scene, trilinear, mode, undefined, flipY);
    bt._src = src; bt.update(flipY); return bt;
  }
  if (img && img.data && img.width) {                                         // DataTexture RGBA8
    return B.RawTexture.CreateRGBATexture(img.data, img.width, img.height, ctx.scene, trilinear, flipY, mode);
  }
  if (img && img.src) {                                                       // imagen de un .glb (blob:) o URL
    return new B.Texture(img.src, ctx.scene, { noMipmap: !trilinear, invertY: flipY, samplingMode: mode, mimeType: img.mimeType || 'image/png' });
  }
  return new B.Texture(null, ctx.scene, { noMipmap: true, invertY: flipY });
}
export function getTexture(ctx, t, opts = {}) {
  if (!t) return null; const key = opts.height ? '_bth' : '_bt'; let bt = t[key];
  if (!bt) { bt = t[key] = createBT(ctx, t, opts); t.needsUpdate = false; }
  else if (t.needsUpdate && bt._src) { t.needsUpdate = false; bt.update(t.flipY !== false); }
  bt.wrapU = t.wrapS === RepeatWrapping ? 1 : t.wrapS === MirroredRepeatWrapping ? 2 : 0; bt.wrapV = t.wrapT === RepeatWrapping ? 1 : t.wrapT === MirroredRepeatWrapping ? 2 : 0;
  bt.uScale = t.repeat.x; bt.vScale = t.repeat.y; bt.uOffset = t.offset.x; bt.vOffset = t.offset.y; bt.anisotropicFilteringLevel = Math.max(1, t.anisotropy | 0);
  bt.gammaSpace = !opts.linear && t.encoding === sRGBEncoding;
  if (opts.alpha !== undefined) bt.hasAlpha = opts.alpha;
  return bt;
}

// ------------------------------------------------------------------ comunes
// Babylon guarda la REFERENCIA del vector que se le pasa (no copia): cada uniforme de cada material necesita su propio objeto, reutilizado entre cuadros.
function vecOf(bm, key, n, a, b, c, d) {
  const B = BJS(), vc = bm._vc || (bm._vc = {}); let v = vc[key];
  if (!v) v = vc[key] = n === 2 ? new B.Vector2() : n === 3 ? new B.Vector3() : new B.Vector4();
  if (n === 2) v.copyFromFloats(a, b); else if (n === 3) v.copyFromFloats(a, b, c); else v.copyFromFloats(a, b, c, d); return v;
}
function colOf(bm, key, r, g, b) { const B = BJS(), vc = bm._vc || (bm._vc = {}); let v = vc[key]; if (!v) v = vc[key] = new B.Color3(); v.r = r; v.g = g; v.b = b; return v; }
function applyCommon(bm, m) {
  const B = BJS();
  bm.sideOrientation = B.Material.CounterClockWiseSideOrientation;           // sistema derecho: las caras frontales son antihorarias, como en el visor original
  bm.backFaceCulling = m.side !== DoubleSide; bm.cullBackFaces = m.side !== BackSide;
  if (m.side === DoubleSide && 'twoSidedLighting' in bm) bm.twoSidedLighting = true;
  bm.alphaMode = m.blending === AdditiveBlending ? B.Engine.ALPHA_ADD : m.blending === MultiplyBlending ? B.Engine.ALPHA_MULTIPLY : m.blending === SubtractiveBlending ? B.Engine.ALPHA_SUBTRACT : B.Engine.ALPHA_COMBINE;
  bm.disableDepthWrite = !m.depthWrite; bm.depthFunction = m.depthTest ? 0 : B.Engine.ALWAYS;
  bm.zOffset = m.polygonOffset ? m.polygonOffsetFactor : 0; bm.zOffsetUnits = m.polygonOffset ? m.polygonOffsetUnits : 0;
  bm.fogEnabled = m.fog !== false; bm.wireframe = !!m.wireframe;
}
// Firma del material SIN crear arreglos nuevos en cada cuadro (antes: un arreglo de 38 numeros por pieza por cuadro = basura constante
// para el recolector de memoria y micro-tirones). Se llena un arreglo reutilizable y solo se copia cuando algo cambio.
const _SIG = new Array(38);
const fillSig = (m, a) => { a[0] = m.color.r; a[1] = m.color.g; a[2] = m.color.b; a[3] = m.emissive ? m.emissive.r : 0; a[4] = m.emissive ? m.emissive.g : 0; a[5] = m.emissive ? m.emissive.b : 0; a[6] = m.emissiveIntensity; a[7] = m.roughness; a[8] = m.metalness; a[9] = m.opacity; a[10] = m.envMapIntensity; a[11] = m.side; a[12] = m.transparent ? 1 : 0; a[13] = m.depthWrite ? 1 : 0; a[14] = m.blending; a[15] = m.wireframe ? 1 : 0; a[16] = m.clearcoat || 0; a[17] = m.clearcoatRoughness || 0; a[18] = m.transmission || 0; a[19] = m.map ? m.map.id : 0; a[20] = m.bumpScale; a[21] = m.alphaTest; a[22] = m.polygonOffsetFactor; a[23] = m.depthTest ? 1 : 0; a[24] = m.fog ? 1 : 0; a[25] = m.normalMap ? m.normalMap.id : 0; a[26] = m.emissiveMap ? m.emissiveMap.id : 0; a[27] = m.roughnessMap ? m.roughnessMap.id : 0; a[28] = m.metalnessMap ? m.metalnessMap.id : 0; a[29] = m.aoMap ? m.aoMap.id : 0; a[30] = m.alphaMap ? m.alphaMap.id : 0; a[31] = m.bumpMap ? m.bumpMap.id : 0; a[32] = m.vertexColors ? 1 : 0; a[33] = m.visible ? 1 : 0; a[34] = m.flatShading ? 1 : 0; a[35] = m.size || 0; a[36] = m.sizeAttenuation ? 1 : 0; a[37] = m.color.r; return a; };
const sigStd = (m) => fillSig(m, new Array(38));
const eq = (a, b) => { if (!b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

// ------------------------------------------------------------------ plugin GLSL (MaterialPluginBase de Babylon.js)
// m.b3Plugin = { name, uniforms:{ nombre:{ value } }, attributes:[], vertexDefs, vertexMain, fragDefs, fragNormal, fragColor }
//   fragNormal  -> despues de calcular la normal final (variable normalW) y el albedo
//   fragFinal   -> antes de componer el color final (finalDiffuse, finalSpecularScaled, finalIrradiance, alpha)
function uType(v) { if (typeof v === 'number') return ['float', 1]; if (v && (v.isVector4)) return ['vec4', 4]; if (v && (v.isVector3 || v.isColor)) return ['vec3', 3]; if (v && v.isVector2) return ['vec2', 2]; return ['float', 1]; }
function attachPlugin(bm, spec) {
  const B = BJS(), def = 'B3_' + spec.name, ul = Object.keys(spec.uniforms || {}).map((k) => { const [t, s] = uType(spec.uniforms[k].value); return { name: k, size: s, type: t }; });
  const decl = ul.map((u) => 'uniform ' + u.type + ' ' + u.name + ';').join('\n');
  class P extends B.MaterialPluginBase {
    constructor(mat) { super(mat, def, 300, { [def]: false }); this._enable(true); }
    isCompatible(lang) { return lang === undefined || lang === 0 || lang === B.ShaderLanguage.GLSL; }
    prepareDefines(defines) { defines[def] = true; }
    getUniforms() { return { ubo: ul, vertex: spec.vertexUniforms ? decl : undefined, fragment: decl }; }
    getAttributes(attrs) { for (const a of spec.attributes || []) attrs.push(a); }
    bindForSubMesh(ubo) {
      for (const u of ul) { const v = spec.uniforms[u.name].value; if (u.type === 'float') ubo.updateFloat(u.name, v); else if (u.type === 'vec3') ubo.updateFloat3(u.name, v.x !== undefined ? v.x : v.r, v.y !== undefined ? v.y : v.g, v.z !== undefined ? v.z : v.b); else if (u.type === 'vec4') ubo.updateFloat4(u.name, v.x, v.y, v.z, v.w); else if (u.type === 'vec2') ubo.updateFloat2(u.name, v.x, v.y); }
    }
    getCustomCode(type) {
      if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: spec.vertexDefs || '', CUSTOM_VERTEX_MAIN_END: spec.vertexMain || '' };
      return { CUSTOM_FRAGMENT_DEFINITIONS: (spec.fragDefs || ''), CUSTOM_FRAGMENT_UPDATE_ALPHA: spec.fragNormal || '', CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: spec.fragFinal || '' };
    }
  }
  return new P(bm);
}

// ------------------------------------------------------------------ PBR
function makePBR(ctx, m) {
  const B = BJS(), bm = new B.PBRMaterial(m.name || 'pbr' + m.id, ctx.scene);
  bm.maxSimultaneousLights = ctx.maxLights; bm.useRadianceOverAlpha = true; bm.useSpecularOverAlpha = true; bm.usePhysicalLightFalloff = false;
  bm.invertNormalMapX = false; bm.invertNormalMapY = false; bm.useAmbientInGrayScale = true; bm.brdf.baseDiffuseModel = B.Constants.MATERIAL_DIFFUSE_MODEL_LAMBERT;
  if (m.b3Plugin) bm._b3plug = attachPlugin(bm, m.b3Plugin);
  return bm;
}
function applyPBR(ctx, m, bm) {
  const B = BJS(), c = m.color;
  bm.albedoColor.set(c.r, c.g, c.b);                                         // Babylon 9: albedoColor ya es lineal
  bm.albedoTexture = m.map ? getTexture(ctx, m.map, { alpha: !!m.transparent || m.alphaTest > 0 || m.map.userData.alpha }) : null;
  bm.metallic = m.metalness; bm.roughness = Math.max(m.roughness, 0.03);
  const ei = m.emissiveIntensity, e = m.emissive; bm.emissiveColor.set(e.r * ei, e.g * ei, e.b * ei);
  bm.emissiveTexture = m.emissiveMap ? getTexture(ctx, m.emissiveMap) : null;
  const tr = m.transparent || m.opacity < 1;
  let alpha = m.opacity; if ((m.transmission || 0) > 0) alpha = Math.min(alpha, Math.max(1 - m.transmission, 0.02));
  bm.alpha = alpha; bm.transparencyMode = tr || (m.transmission || 0) > 0 ? B.PBRMaterial.PBRMATERIAL_ALPHABLEND : m.alphaTest > 0 ? B.PBRMaterial.PBRMATERIAL_ALPHATEST : B.PBRMaterial.PBRMATERIAL_OPAQUE; bm.alphaCutOff = m.alphaTest || 0.4;
  bm.opacityTexture = m.alphaMap ? getTexture(ctx, m.alphaMap, { linear: true }) : null; if (bm.opacityTexture) bm.opacityTexture.getAlphaFromRGB = true;
  bm.environmentIntensity = m.envMapIntensity;
  if (m.normalMap) { bm.bumpTexture = getTexture(ctx, m.normalMap, { linear: true }); bm.bumpTexture.level = m.normalScale ? m.normalScale.x : 1; }
  else if (m.bumpMap) { bm.bumpTexture = getTexture(ctx, m.bumpMap, { linear: true, height: true, strength: bumpStrength(m) }); bm.bumpTexture.level = 1; }
  else bm.bumpTexture = null;
  if (m.roughnessMap || m.metalnessMap) { bm.metallicTexture = getTexture(ctx, m.roughnessMap || m.metalnessMap, { linear: true }); bm.useRoughnessFromMetallicTextureGreen = true; bm.useMetallnessFromMetallicTextureBlue = true; bm.useRoughnessFromMetallicTextureAlpha = false; }
  else bm.metallicTexture = null;
  if (m.aoMap) { bm.ambientTexture = getTexture(ctx, m.aoMap, { linear: true }); bm.ambientTextureStrength = m.aoMapIntensity; } else bm.ambientTexture = null;
  const cc = bm.clearCoat; cc.isEnabled = (m.clearcoat || 0) > 0; cc.intensity = m.clearcoat || 0; cc.roughness = Math.max(m.clearcoatRoughness || 0, 0.02);
  bm.metallicReflectanceFactor = 1; bm.reflectivityColor && 0;
  applyCommon(bm, m);
}
const bumpStrength = (m) => { const res = (m.bumpMap.image && m.bumpMap.image.width) || 128, world = m.bumpMap.userData.worldSize || 0.35; return Math.max(0.15, Math.min(8, m.bumpScale * res / (2 * world * 6))); };
// ------------------------------------------------------------------ sin iluminacion (MeshBasic, Points, Sprite): sombreador propio que escribe valores lineales como el visor original
const INST = '#ifdef INSTANCES\nattribute vec4 world0;\nattribute vec4 world1;\nattribute vec4 world2;\nattribute vec4 world3;\n#endif\nmat4 b3World(){\n#ifdef INSTANCES\n#ifdef THIN_INSTANCES\nreturn world * mat4(world0, world1, world2, world3);\n#else\nreturn mat4(world0, world1, world2, world3);\n#endif\n#else\nreturn world;\n#endif\n}\n';
const UNLIT_VS = 'attribute vec3 position;\nattribute vec2 uv;\nuniform mat4 world;\nuniform mat4 view;\nuniform mat4 projection;\nuniform float uPointSize;\nvarying vec2 vUv;\nvarying float vDepth;\n' + INST + 'void main(){ vec4 vp = view * (b3World() * vec4(position, 1.0)); vUv = uv; vDepth = -vp.z; gl_PointSize = uPointSize; gl_Position = projection * vp; }';
const UNLIT_FS = 'uniform vec3 uColor;\nuniform float uOpacity;\nuniform float uHasMap;\nuniform float uSRGB;\nuniform float uAlphaTest;\nuniform float uFogOn;\nuniform vec3 uFogColor;\nuniform vec2 uFog;\nuniform sampler2D uMap;\nvarying vec2 vUv;\nvarying float vDepth;\nvoid main(){ vec4 c = vec4(uColor, uOpacity); if (uHasMap > 0.5) { vec4 t = texture2D(uMap, vUv); if (uSRGB > 0.5) t.rgb = pow(t.rgb, vec3(2.2)); c *= t; } if (c.a < uAlphaTest) discard; if (uFogOn > 0.5) c.rgb = mix(c.rgb, uFogColor, smoothstep(uFog.x, uFog.y, vDepth)); gl_FragColor = c; }';
function makeUnlit(ctx, m) {
  const B = BJS(); B.Effect.ShadersStore.b3unlitVertexShader = UNLIT_VS; B.Effect.ShadersStore.b3unlitFragmentShader = UNLIT_FS;
  const bm = new B.ShaderMaterial(m.name || 'unlit' + m.id, ctx.scene, { vertex: 'b3unlit', fragment: 'b3unlit' }, { attributes: ['position', 'uv'], uniforms: ['world', 'view', 'projection', 'uPointSize', 'uColor', 'uOpacity', 'uHasMap', 'uSRGB', 'uAlphaTest', 'uFogOn', 'uFogColor', 'uFog'], samplers: ['uMap'], needAlphaBlending: false });
  bm.setTexture('uMap', ctx.white); return bm;
}
function applyUnlit(ctx, m, bm, sig) {
  const B = BJS(), isPts = !!m.isPointsMaterial, isSp = !!m.isSpriteMaterial;
  if (sig) { applyCommon(bm, m); bm.pointsCloud = isPts; bm.needAlphaBlending = () => !!m.transparent || m.opacity < 1; if (isSp) bm.backFaceCulling = false; }
  const c = m.color; bm.setVector3('uColor', vecOf(bm, 'uColor', 3, c.r, c.g, c.b)); bm.setFloat('uOpacity', m.opacity); bm.setFloat('uAlphaTest', m.alphaTest || 0); bm.setFloat('uPointSize', isPts ? m.size : 1);
  const tex = m.map ? getTexture(ctx, m.map, { alpha: !!m.transparent }) : null;
  bm.setTexture('uMap', tex || ctx.white); bm.setFloat('uHasMap', tex ? 1 : 0); bm.setFloat('uSRGB', m.map && m.map.encoding === sRGBEncoding ? 1 : 0);
  const f = ctx.fog; bm.setFloat('uFogOn', f && m.fog !== false ? 1 : 0); if (f) { bm.setVector3('uFogColor', vecOf(bm, 'uFogColor', 3, f.color.r, f.color.g, f.color.b)); bm.setVector2('uFog', vecOf(bm, 'uFog', 2, f.near, f.far)); }
}
// ------------------------------------------------------------------ ShaderMaterial (GLSL escrito para el simulador)
const PRELUDE_V = () => 'uniform mat4 world;\nuniform mat4 view;\nuniform mat4 projection;\n' + INST + '#define modelMatrix b3World()\n#define viewMatrix view\n#define projectionMatrix projection\n#define modelViewMatrix (view * b3World())\n';
const PRELUDE_F = 'uniform vec3 cameraPosition;\n';
function shaderParts(vs) {
  const strip = vs.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''), declared = [...strip.matchAll(/attribute\s+(?:float|vec2|vec3|vec4)\s+(\w+)\s*;/g)].map((x) => x[1]);
  const body = strip.replace(/attribute\s+(?:float|vec2|vec3|vec4)\s+\w+\s*;/g, ''), attrs = [];
  if (declared.includes('position') || /\bposition\b/.test(body)) attrs.push('position'); if (declared.includes('normal') || /\bnormal\b/.test(body)) attrs.push('normal'); if (declared.includes('uv') || /\buv\b/.test(body)) attrs.push('uv');
  for (const d of declared) if (!attrs.includes(d)) attrs.push(d); return { attrs, declared };
}
function makeShader(ctx, m) {
  const B = BJS(), name = 'b3sh' + m.id, { attrs, declared } = shaderParts(m.vertexShader);
  let pre = ''; if (attrs.includes('position') && !declared.includes('position')) pre += 'attribute vec3 position;\n'; if (attrs.includes('normal') && !declared.includes('normal')) pre += 'attribute vec3 normal;\n'; if (attrs.includes('uv') && !declared.includes('uv')) pre += 'attribute vec2 uv;\n';
  B.Effect.ShadersStore[name + 'VertexShader'] = PRELUDE_V() + pre + m.vertexShader; B.Effect.ShadersStore[name + 'FragmentShader'] = PRELUDE_F + m.fragmentShader;
  const all = Object.keys(m.uniforms), samplers = all.filter((k) => new RegExp('uniform\\s+sampler2D\\s+' + k + '\\b').test(m.fragmentShader) || new RegExp('uniform\\s+sampler2D\\s+' + k + '\\b').test(m.vertexShader));
  const bm = new B.ShaderMaterial(name, ctx.scene, { vertex: name, fragment: name }, { attributes: attrs, uniforms: ['world', 'view', 'projection', 'worldViewProjection', 'cameraPosition', ...all.filter((k) => !samplers.includes(k))], samplers, needAlphaBlending: !!m.transparent });
  bm._samplers = samplers;
  if (m.pointsCloud || m.isPointsMaterial) bm.pointsCloud = true;
  return bm;
}
function applyShader(ctx, m, bm) {
  const B = BJS(); applyCommon(bm, m); bm.needAlphaBlending = () => !!m.transparent;
  if (m.pointsCloud || m.isPointsMaterial) bm.pointsCloud = true;
  for (const k in m.uniforms) {
    const v = m.uniforms[k].value; if (v === null || v === undefined) continue;
    if (typeof v === 'number') bm.setFloat(k, v); else if (typeof v === 'boolean') bm.setInt(k, v ? 1 : 0);
    else if (v.isColor) bm.setColor3(k, colOf(bm, k, v.r, v.g, v.b)); else if (v.isVector3) bm.setVector3(k, vecOf(bm, k, 3, v.x, v.y, v.z)); else if (v.isVector2) bm.setVector2(k, vecOf(bm, k, 2, v.x, v.y));
    else if (v.isVector4 || (v.w !== undefined && v.x !== undefined)) bm.setVector4(k, vecOf(bm, k, 4, v.x, v.y, v.z, v.w)); else if (v.isTexture) { const t = getTexture(ctx, v); bm.setTexture(k, t); } else if (v.isMatrix4) bm.setMatrix(k, B.Matrix.FromArray(v.elements));
  }
  if (ctx.camPos) bm.setVector3('cameraPosition', ctx.camPos);
}
function makeShadowOnly(ctx, m) { const B = BJS(); if (B.ShadowOnlyMaterial) return new B.ShadowOnlyMaterial('shadowplane' + m.id, ctx.scene); const bm = new B.StandardMaterial('shadowplane', ctx.scene); bm.disableLighting = true; bm.alpha = 0.001; return bm; }

// ------------------------------------------------------------------ API
export function realizeMaterial(ctx, m) {
  if (m._bm) return m._bm; let bm;
  if (m.isShaderMaterial) bm = makeShader(ctx, m); else if (m.isMeshStandardMaterial) bm = makePBR(ctx, m); else if (m.isShadowMaterial) bm = makeShadowOnly(ctx, m); else bm = makeUnlit(ctx, m);
  m._bm = bm; m._sig = null; return bm;
}
const TEXKEYS = ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap'];
export function syncMaterial(ctx, m) {
  if (m._bf === ctx.frame && m._bfm && ctx.frame) return m._bfm;   // el mismo material ya se sincronizo en este cuadro (muchas piezas lo comparten)
  const r = syncMaterial0(ctx, m); m._bf = ctx.frame; m._bfm = r;
  const un = m.isShaderMaterial ? m.uniforms : (m.b3Plugin && m.b3Plugin.uniforms);
  if (un) ctx.uSum = (ctx.uSum || 0) + firmaUniformes(un) * ((m.id || 0) % 97 + 1);   // uniformes que cambian (tiempo, colores animados) -> hay que redibujar
  return r;
}
function firmaUniformes(un) {
  let h = 0, i = 1;
  for (const k in un) { const v = un[k] && un[k].value; i++; if (v === null || v === undefined) continue;
    if (typeof v === 'number') h += v * i; else if (typeof v === 'boolean') h += (v ? 1 : 0) * i;
    else if (v.isColor) h += (v.r + v.g * 2 + v.b * 3) * i; else if (v.isTexture) h += ((v.id || 0) + (v.version || 0)) * i;
    else if (v.elements) { const e = v.elements; for (let j = 0; j < e.length; j++) h += e[j] * (j + 1) * i; }
    else if (v.x !== undefined) h += (v.x + (v.y || 0) * 2 + (v.z || 0) * 3 + (v.w || 0) * 4) * i; }
  return h;
}
function sigChanged(m) {   // compara la firma actual con la guardada sin crear basura; true si cambio (y la guarda)
  const a = fillSig(m, _SIG), p = m._sig;
  if (p && p.length === a.length) { let i = 0; for (; i < a.length; i++) if (p[i] !== a[i]) break; if (i === a.length) return false; }
  m._sig = a.slice(); return true;
}
// (cada cambio real de material cuenta como 'hay que redibujar' para el modo reposo del renderizador)
function syncMaterial0(ctx, m) {
  const bm = m.isMeshStandardMaterial ? m._bm : realizeMaterial(ctx, m);
  if (m.isShaderMaterial) { applyShader(ctx, m, bm); return bm; }
  if (m.isShadowMaterial) { (ctx.shadowMats || (ctx.shadowMats = new Set())).add(bm); if (bm.shadowColor) { bm.alpha = m.opacity; bm.shadowColor.set(m.color.r, m.color.g, m.color.b); if (ctx.shadowLight && bm.activeLight !== ctx.shadowLight) bm.activeLight = ctx.shadowLight; } return bm; }
  for (const k of TEXKEYS) { const t = m[k]; if (t && t.needsUpdate && t._bt) { getTexture(ctx, t); ctx.dirty = (ctx.dirty || 0) + 1; } }              // lienzos que el simulador redibuja (tablero, estereo...)
  if (!m.isMeshStandardMaterial) { const ch = sigChanged(m) || m.needsUpdate; if (ch) ctx.dirty = (ctx.dirty || 0) + 1; m.needsUpdate = false; applyUnlit(ctx, m, bm, ch); return bm; }
  const prev = m._sig; if (!sigChanged(m) && !m.needsUpdate && m._bm) return m._bm; const s = m._sig; m.needsUpdate = false; ctx.dirty = (ctx.dirty || 0) + 1;
  if (prev) m._nchg = (m._nchg || 0) + 1;
  // Materiales que cambian a menudo (luces que se encienden, resaltado animado) o con sombreador propio: material de Babylon privado.
  if (m.b3Plugin || (m._nchg || 0) > 3 || ctx.noPool) { if (!m._own) m._own = makePBR(ctx, m); m._bm = m._own; applyPBR(ctx, m, m._own); return m._own; }
  // Rendimiento sin cambiar la imagen: los materiales B3 IDÉNTICOS (misma firma completa) comparten un solo PBRMaterial de Babylon.
  // Cada pieza clonaba su material (1,341 PBR para ~450 mallas): ahora hay muchos menos cambios de material y de buffers de uniformes por cuadro.
  const key = s.join(',') + ',' + (m.aoMapIntensity || 0) + ',' + (m.normalScale ? m.normalScale.x : 1) + ',' + (m.emissiveIntensity || 0);
  const pool = ctx.pbrPool || (ctx.pbrPool = new Map()); let pm = pool.get(key);
  if (!pm) { pm = makePBR(ctx, m); applyPBR(ctx, m, pm); pool.set(key, pm); }
  m._bm = pm; return pm;
}
