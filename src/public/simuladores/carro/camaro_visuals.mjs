/**
 * camaro_visuals.mjs
 * Mejoras fotorrealistas para el visor del Chevrolet Camaro 2017 1LS.
 * Se ejecuta sobre B3 (capa de escena propia) dibujada con Babylon.js >= 9.1 (CDN).
 *
 * Ejes: +Z frente, -Z trasera, +X piloto, -X copiloto, +Y altura. Largo 4.78 m.
 *
 * Contenido:
 *  - Entorno de estudio procedural (cubo HDR prefiltrado por Babylon) para reflejos.
 *  - Pintura multicapa: PBR + clearcoat + flake metalico (sin aliasing).
 *  - Vidrios: laminado (parabrisas/luneta, con grietas radiales) y templado (laterales).
 *  - Post-proceso HDR de Babylon: bloom + ACES Filmic + vineta.
 *  - Haces volumetricos de faros (cono con dispersion Henyey-Greenstein) y resplandor de opticas.
 *  - AO de contacto horneado bajo el vehiculo.
 *  - Selector de calidad (low / high / ultra) y auto-degradacion por FPS.
 */

/* global B3 */

import { refine } from './camaro_geom.mjs';
import { renderEnvCube } from './b3/env.mjs';

// ---------------------------------------------------------------------------
// Configuracion (ajusta aqui posiciones y valores sin tocar el resto)
// ---------------------------------------------------------------------------
export const CONFIG = {
  // Posiciones de las opticas (metros, ejes del simulador)
  headlampPos: [[0.66, 0.68, 2.26], [-0.66, 0.68, 2.26]],   // +X piloto, -X copiloto
  beamOrigin:  [[0.65, 0.65, 2.10], [-0.65, 0.65, 2.10]],   // origen del cono (igual que los SpotLights)
  taillampPos: [[0.70, 0.88, -2.33], [-0.70, 0.88, -2.33]],
  beamLength: 24.0,
  glowSprites: false,
  bloom: { strength: 0.25, radius: 0.45, threshold: 1.10 },
  exposure: 1.0,
  flakeCellsPerMeter: 650,
  qualityOrder: ['low', 'high', 'ultra']
};

const V = {
  AppState: null,
  quality: 'high',
  postfxSupported: false,
  envTexture: null,
  beams: [],
  glows: { head: [], tail: [] },
  beamLevel: 0,
  glowHead: 0,
  glowTail: 0,
  paintMat: null,
  glassLaminated: null,
  glassTempered: null,
  lowFpsTime: 0,
  contactAO: null,
  interiorMat: null,
  cabinLight: null,
  cabinK: 0
};

// ---------------------------------------------------------------------------
// 1. Entorno de estudio procedural -> cubo HDR
// ---------------------------------------------------------------------------
function buildStudioEnvironment(renderer) {
  const studio = new B3.Scene();

  // Cuarto oscuro con degradado suave
  const roomGeo = new B3.BoxGeometry(40, 20, 40);
  const roomMat = new B3.MeshBasicMaterial({ color: new B3.Color(0.035, 0.04, 0.05), side: B3.BackSide });
  const room = new B3.Mesh(roomGeo, roomMat);
  room.position.y = 9;
  studio.add(room);

  // Suelo medio gris (para reflejos bajos en la carroceria)
  const floor = new B3.Mesh(
    new B3.PlaneGeometry(40, 40),
    new B3.MeshBasicMaterial({ color: new B3.Color(0.10, 0.105, 0.115) })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.01;
  studio.add(floor);

  const panel = (w, h, rgb, pos, look) => {
    const m = new B3.Mesh(
      new B3.PlaneGeometry(w, h),
      new B3.MeshBasicMaterial({ color: new B3.Color(rgb[0], rgb[1], rgb[2]), side: B3.DoubleSide })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.lookAt(look[0], look[1], look[2]);
    studio.add(m);
  };

  // Softbox superior grande (da el reflejo largo en cofre/techo)
  panel(14, 8, [2.0, 2.0, 2.0], [0, 12, 0], [0, 0, 0]);
  // Tiras laterales (definen la linea de hombro)
  panel(3, 16, [1.2, 1.25, 1.35], [11, 5, 0], [0, 1, 0]);
  panel(3, 16, [1.2, 1.25, 1.35], [-11, 5, 0], [0, 1, 0]);
  // Paneles calidos frontal/trasero
  panel(10, 3, [0.9, 0.8, 0.7], [0, 4, 15], [0, 1, 0]);
  panel(10, 3, [0.7, 0.7, 0.85], [0, 4, -15], [0, 1, 0]);

  const env = renderEnvCube(studio, 128);                 // el cubo HDR se prefiltra en Babylon (HDRFiltering) para reflejos PBR
  studio.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return env;
}

// ---------------------------------------------------------------------------
// 2. Materiales
// ---------------------------------------------------------------------------
function makeCarPaint(orig, flakeScale) {
  const m = new B3.MeshPhysicalMaterial({
    color: orig.color ? orig.color.clone() : new B3.Color(0xf4a228),
    metalness: 0.25,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    reflectivity: 0.6,
    envMapIntensity: 0.65,
    side: B3.DoubleSide,
    transparent: false,
    depthWrite: true
  });
  m.name = 'carpaint'; // el visor identifica la pintura por este nombre

  // Escamas metalicas: se inclina la normal de la capa base por escama (el clearcoat conserva la normal lisa). Plugin GLSL de Babylon.
  m.b3Plugin = {
    name: 'FLAKE',
    uniforms: { uFlakeScale: { value: flakeScale }, uFlakeAmt: { value: 1.0 } },
    vertexDefs: 'varying vec3 vFlakePos;',
    vertexMain: 'vFlakePos = positionUpdated * length(finalWorld[0].xyz);',
    fragDefs: `
        varying vec3 vFlakePos;
        vec3 flakeHash3(vec3 p){
          p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
          return fract(sin(p) * 43758.5453123);
        }`,
    fragNormal: `
        {
          vec3 fp = vFlakePos * uFlakeScale;
          // Anti-aliasing: si la celda es menor que ~1 px, el flake se funde (evita ruido al alejar / hacer zoom)
          float fw = length(fwidth(fp));
          float fade = 1.0 - smoothstep(0.35, 0.9, fw);
          vec3 h = flakeHash3(floor(fp));
          float on = step(0.72, h.x);
          vec3 tilt = (h - 0.5) * 2.0;
          normalW = normalize(normalW + tilt * 0.16 * on * fade * uFlakeAmt);
        }`
  };
  return m;
}

// Crea el material de vidrio. kind: 'laminated' | 'tempered'
function makeGlass(orig, kind) {
  const g = new B3.MeshPhysicalMaterial({
    color: kind === 'laminated' ? new B3.Color(0xdfeeee) : new B3.Color(0xb9c9c9),
    metalness: 0.0,
    roughness: 0.05,
    transmission: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 0.7,
    envMapIntensity: 0.8,
    transparent: true,           // en r128 la transmision actua sobre el alfa
    side: B3.DoubleSide,
    depthWrite: false,
    map: orig.map || null        // conserva la serigrafia negra (frit) de los bordes
  });
  // Propiedades extendidas del material (clearcoat, transmision): el puente Babylon las traduce a PBR de Babylon.js
  g.ior = 1.52;
  g.thickness = 0.08;
  g.name = kind === 'laminated' ? 'glass_laminated' : 'glass_tempered';

  const u = {
    uTint: { value: kind === 'laminated' ? 0.16 : 0.34 },
    uImpactA: { value: new B3.Vector3() },
    uImpactB: { value: new B3.Vector3() },
    uCrackA: { value: 0 },
    uCrackB: { value: 0 }
  };
  g.userData.u = u;

  g.b3Plugin = {
    name: 'GLASS',
    uniforms: u,
    vertexDefs: 'varying vec3 vGPos;\nvarying vec3 vGNrm;',
    vertexMain: 'vGPos = positionUpdated; vGNrm = normalUpdated;',
    fragDefs: `
        varying vec3 vGPos; varying vec3 vGNrm;
        float gh(float n){ return fract(sin(n * 91.345) * 47453.5453); }
        // Telarana de grietas: rayos radiales con longitud aleatoria + anillos concentricos parciales
        float crackMask(vec3 p, vec3 c, vec3 n, float amt){
          if (amt <= 0.001) return 0.0;
          vec3 d = p - c;
          vec3 nn = normalize(n);
          vec3 up = abs(nn.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          vec3 t1 = normalize(cross(nn, up));
          vec3 t2 = cross(nn, t1);
          vec2 q = vec2(dot(d, t1), dot(d, t2));
          float r = length(q);
          float a = atan(q.y, q.x);
          float N = 15.0;
          float sector = a / 6.2831853 * N;
          float id = floor(sector + 0.5);
          float wob = (gh(id + floor(r * 7.0)) - 0.5) * 0.18;
          float dist = abs(fract(sector + wob + 0.5) - 0.5);
          float reach = (0.25 + gh(id) * 0.75) * amt;
          float ray = smoothstep(0.035 * (1.0 + r * 0.4), 0.0, dist * 6.2831853 * max(r, 0.02) * 8.0) * step(r * 1.6, reach);
          float ringId = floor(r * 10.0);
          float ring = smoothstep(0.012, 0.0, abs(fract(r * 10.0) - 0.5) - 0.48) * step(gh(ringId + id * 3.0), 0.55) * step(r * 1.6, reach * 0.8);
          return clamp(ray + ring * 0.7, 0.0, 1.0);
        }`,
    fragFinal: `
        {
          float crack = max(crackMask(vGPos, uImpactA, vGNrm, uCrackA), crackMask(vGPos, uImpactB, vGNrm, uCrackB));
          finalDiffuse += vec3(0.85, 0.92, 0.95) * crack * 0.9;
          alpha = max(max(alpha, uTint), crack * 0.85);
        }`
  };
  return g;
}

/**
 * Sustituye los materiales del GLB por los PBR mejorados.
 * Llamar en loadModel() despues de recolectar las mallas y antes de setCarColor().
 * modelScale: factor de escala aplicado a gltf.scene (para tamanyo del flake en metros reales).
 */
export function upgradeModelMaterials(AppState, modelScale = 1) {
  const renderer = AppState.renderer;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const flakeScale = CONFIG.flakeCellsPerMeter; // el shader ya convierte a metros

  const cache = new Map();
  AppState.carpaintMaterials.length = 0;
  AppState.glassMaterials.length = 0;

  AppState.meshes.forEach((mesh) => {
    const orig = mesh.material;
    if (!orig) return;
    const nm = mesh.name.toLowerCase();
    const matName = (orig.name || '').toLowerCase();

    // Anisotropia en todas las texturas (nitidez a angulos rasantes)
    ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach(k => {
      if (orig[k]) { orig[k].anisotropy = maxAniso; orig[k].needsUpdate = true; }
    });

    // ---- Pintura ----
    if (matName.includes('carpaint')) {
      if (!V.paintMat) V.paintMat = makeCarPaint(orig, flakeScale);
      mesh.material = V.paintMat;
      if (!AppState.carpaintMaterials.includes(V.paintMat)) AppState.carpaintMaterials.push(V.paintMat);
      mesh.userData.originalMaterial = V.paintMat;
      return;
    }

    // ---- Vidrios ----
    if (nm.includes('glass')) {
      const tempered = nm.includes('detachable');
      if (tempered) {
        if (!V.glassTempered) V.glassTempered = makeGlass(orig, 'tempered');
        mesh.material = V.glassTempered;
      } else {
        if (!V.glassLaminated) V.glassLaminated = makeGlass(orig, 'laminated');
        mesh.material = V.glassLaminated;
      }
      mesh.renderOrder = 5;
      mesh.userData.keepTransparent = true;
      mesh.userData.originalMaterial = mesh.material;
      mesh.castShadow = false;
      if (!AppState.glassMaterials.includes(mesh.material)) AppState.glassMaterials.push(mesh.material);
      return;
    }

    // ---- Opticas traseras: material propio (el original se comparte con todo el "details") ----
    if (nm.includes('emissive_id_rear') || nm.includes('thirdlight')) {
      const c = orig.clone();
      c.envMapIntensity = 0.45;
      mesh.material = c;
      mesh.userData.originalMaterial = c;
      if (nm.includes('thirdlight')) AppState.thirdLightMaterial = c; else AppState.rearEmissiveMaterial = c;
      return;
    }

    // ---- Resto: ajustar respuesta al entorno ----
    if (orig.isMeshStandardMaterial) {
      if (matName.includes('tyre')) { orig.envMapIntensity = 0.35; }
      else if (matName.includes('plate')) { orig.envMapIntensity = 0.5; }
      else { orig.envMapIntensity = 0.45; }
      orig.needsUpdate = true;
    }
  });

  // Puntos de impacto de los cristales laminados (coordenadas locales de la malla fija)
  const fixedGlass = AppState.meshes.find(m => m.userData.keepTransparent && !m.name.toLowerCase().includes('detachable'));
  if (fixedGlass && V.glassLaminated) {
    fixedGlass.updateWorldMatrix(true, false);
    const bb = new B3.Box3().setFromObject(fixedGlass);
    const h = bb.max.y - bb.min.y;
    const wsWorld = new B3.Vector3(0.0, bb.min.y + h * 0.72, bb.max.z - 0.22);
    const rwWorld = new B3.Vector3(0.0, bb.min.y + h * 0.60, bb.min.z + 0.28);
    V.glassLaminated.userData.u.uImpactA.value.copy(fixedGlass.worldToLocal(wsWorld.clone()));
    V.glassLaminated.userData.u.uImpactB.value.copy(fixedGlass.worldToLocal(rwWorld.clone()));
  }

  applyEnvironmentTo(AppState);
}

function applyEnvironmentTo(AppState) {
  if (V.envTexture) AppState.scene.environment = V.envTexture;
}

// ---------------------------------------------------------------------------
// 3. Dano de cristales (laminado = grietas radiales / templado = fragmentacion)
// ---------------------------------------------------------------------------
export function applyGlassDamage(AppState, glassStates) {
  const gs = glassStates || {};
  const L = V.glassLaminated, T = V.glassTempered;
  if (L) {
    const u = L.userData.u;
    const crackAmt = (s) => (s === 'cracked' ? 1.0 : s === 'shattered' ? 1.6 : 0.0);
    u.uCrackA.value = crackAmt(gs.windshield);
    u.uCrackB.value = crackAmt(gs.rearWindow);
    const bad = gs.windshield === 'cracked' || gs.windshield === 'shattered' || gs.rearWindow === 'cracked' || gs.rearWindow === 'shattered';
    L.roughness = bad ? 0.12 : 0.05;
    L.needsUpdate = true;
  }
  if (T) {
    const shattered = gs.sideL === 'shattered' || gs.sideR === 'shattered';
    T.wireframe = shattered;
    T.userData.u.uTint.value = shattered ? 0.55 : 0.34;
    T.needsUpdate = true;
  }
}

export function resetGlass(AppState) {
  applyGlassDamage(AppState, {});
}


// ---------------------------------------------------------------------------
// 3b. INTERIOR: volante, palanca, tablero, botones, tarjetas de puerta
//     - Geometria refinada (normales suaves + subdivision de Phong)
//     - Oclusion de cavidades por vertice (profundidad en juntas y rincones)
//     - Grano de cuero / plastico "soft-touch" por bump derivativo (estable al mover la camara)
// ---------------------------------------------------------------------------
const INTERIOR_TARGETS = [
  // [fragmento del nombre, niveles de subdivision, pliegue (grados)]
  ['steering_wheel_details_normal', 3, 40],
  ['steering_wheel_details', 3, 40],
  ['chassis_details_normal', 2, 40],
  ['chassis_details', 1, 38],
  ['detach_door_l_50_details', 2, 40],
  ['detach_door_r_50_details', 2, 40]
];

function makeInteriorMaterial(orig) {
  const m = orig.clone();
  m.name = 'interior_pbr';
  m.envMapIntensity = 0.45;
  const rough = orig.roughness, metal = orig.metalness;
  m.b3Plugin = {
    name: 'INTERIOR',
    uniforms: { uRoughF: { value: rough }, uMetalF: { value: metal } },
    attributes: ['aCavity'],
    vertexDefs: 'attribute float aCavity;\nvarying float vCav;\nvarying vec3 vGrain;',
    vertexMain: 'vCav = aCavity; vGrain = positionUpdated * length(finalWorld[0].xyz);',
    fragDefs: `
        varying float vCav;
        varying vec3 vGrain;
        float ih13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float ivnoise(vec3 p){
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(ih13(i), ih13(i + vec3(1,0,0)), f.x), mix(ih13(i + vec3(0,1,0)), ih13(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(ih13(i + vec3(0,0,1)), ih13(i + vec3(1,0,1)), f.x), mix(ih13(i + vec3(0,1,1)), ih13(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        vec3 grainBump(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir){
          vec3 vSigmaX = dFdx(surf_pos);
          vec3 vSigmaY = dFdy(surf_pos);
          vec3 R1 = cross(vSigmaY, surf_norm);
          vec3 R2 = cross(surf_norm, vSigmaX);
          float fDet = dot(vSigmaX, R1) * faceDir;
          vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
          return normalize(abs(fDet) * surf_norm - vGrad);
        }`,
    fragNormal: `
        {
          // Solo superficies blandas (cuero, vinilo, plastico texturizado): rugosas y no metalicas
          float roughnessFactor = uRoughF; float metalnessFactor = uMetalF;
          #ifdef REFLECTIVITY
          vec4 mrTex = texture2D(reflectivitySampler, vReflectivityUV);
          roughnessFactor *= mrTex.g; metalnessFactor *= mrTex.b;
          #endif
          float soft = smoothstep(0.40, 0.65, roughnessFactor) * (1.0 - smoothstep(0.25, 0.50, metalnessFactor));
          vec3 gp = vGrain * 850.0;                                 // ~1.2 mm por grano
          float fw = length(fwidth(gp));
          float fade = 1.0 - smoothstep(0.45, 1.1, fw);             // se funde a distancia (sin ruido)
          float hgt = (ivnoise(gp) * 0.6 + ivnoise(gp * 2.13) * 0.4) * 0.00032;   // altura en metros
          vec2 dH = vec2(dFdx(hgt), dFdy(hgt)) * soft * fade;
          float fd = gl_FrontFacing ? 1.0 : -1.0;
          normalW = grainBump(vPositionW, normalW, dH, fd);
        }`,
    fragFinal: `
        {
          float cv = clamp(vCav, 0.0, 1.0);
          finalDiffuse *= mix(1.0, cv, 0.6);
          finalSpecularScaled *= mix(1.0, cv, 0.6);
          #ifdef REFLECTION
          finalIrradiance *= cv;
          finalRadianceScaled *= cv;
          #endif
        }`
  };
  return m;
}

function refineMesh(mesh, levels, creaseDeg) {
  const g = mesh.geometry;
  if (!g || !g.attributes.position) return false;
  const src = {
    position: g.attributes.position.array,
    uv: g.attributes.uv ? g.attributes.uv.array : null,
    index: g.index ? g.index.array : null
  };
  const r = refine(src, { levels, alpha: 0.6, creaseDeg, cavity: 1.5 });
  const ng = new B3.BufferGeometry();
  ng.setAttribute('position', new B3.BufferAttribute(r.position, 3));
  ng.setAttribute('normal', new B3.BufferAttribute(r.normal, 3));
  if (r.uv) ng.setAttribute('uv', new B3.BufferAttribute(r.uv, 2));
  ng.setAttribute('aCavity', new B3.BufferAttribute(r.cavity, 1));
  ng.computeBoundingSphere();
  ng.computeBoundingBox();
  ng.userData = g.userData || {};
  mesh.geometry = ng;
  g.dispose();
  return r.triangles;
}

/** Llamar en loadModel() despues de upgradeModelMaterials(). */
export function upgradeInterior(AppState) {
  let extraTris = 0;
  AppState.meshes.forEach((mesh) => {
    const nm = mesh.name.toLowerCase();
    if (mesh.userData.interiorRefined) return;
    const t = INTERIOR_TARGETS.find(([frag]) => nm.includes(frag));
    if (!t) return;
    try {
      const tris = refineMesh(mesh, t[1], t[2]);
      if (!tris) return;
      extraTris += tris;
      mesh.userData.interiorRefined = true;
      // Material propio del interior (el original se comparte con ruedas y exteriores)
      if (!V.interiorMat) V.interiorMat = makeInteriorMaterial(mesh.material);
      mesh.material = V.interiorMat;
      mesh.userData.originalMaterial = V.interiorMat;
    } catch (e) {
      console.warn('[Camaro visuals] No se pudo refinar', mesh.name, e);
    }
  });
  console.info('[Camaro visuals] Interior refinado: ' + extraTris.toLocaleString() + ' triangulos.');
}

/** Luz de cabina suave cuando la camara esta dentro del habitaculo (+ menos reflejo exterior). */
function updateCabin(AppState, dt) {
  if (!V.cabinLight) return;
  const p = AppState.camera.position;
  const inside = Math.abs(p.x) < 0.95 && p.y > 0.45 && p.y < 1.35 && p.z > -1.3 && p.z < 1.1;
  V.cabinK += ((inside ? 1 : 0) - V.cabinK) * Math.min(1, dt * 5);
  V.cabinLight.intensity = 1.5 * V.cabinK;
  if (V.interiorMat) V.interiorMat.envMapIntensity = 0.45 - 0.25 * V.cabinK;
}

// ---------------------------------------------------------------------------
// 4. Haces volumetricos de faros + resplandor de opticas
// ---------------------------------------------------------------------------
const BEAM_VS = /* glsl */`
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying float vZ;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNrm = normalize(mat3(modelMatrix) * normal);
    vZ = position.z;                      // 0 en el faro, uLength en la base del cono
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const BEAM_FS = /* glsl */`
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uLength;
  uniform float uG;
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying float vZ;
  void main(){
    vec3 Vv = normalize(cameraPosition - vWorld);
    float facing = abs(dot(normalize(vNrm), Vv));
    float edge = pow(facing, 2.2);                           // centro mas denso, borde difuso
    float t = clamp(vZ / uLength, 0.0, 1.0);
    float along = pow(1.0 - t, 1.6) * smoothstep(0.0, 0.04, t);
    // Henyey-Greenstein: dispersion hacia adelante (se ve mas fuerte al mirar hacia el faro)
    float cosT = dot(Vv, vec3(0.0, 0.0, 1.0));
    float hg = (1.0 - uG * uG) / pow(1.0 + uG * uG - 2.0 * uG * cosT, 1.5);
    hg = clamp(hg * 0.12, 0.0, 2.5);
    float camFade = smoothstep(0.25, 2.5, distance(cameraPosition, vWorld));
    float a = edge * along * uIntensity * (0.35 + hg) * camFade;
    gl_FragColor = vec4(uColor * a, a);
  }`;

function makeBeam(origin) {
  const len = CONFIG.beamLength;
  const radius = len * Math.tan(Math.PI / 13);
  const geo = new B3.ConeGeometry(radius, len, 40, 1, true);
  geo.translate(0, -len / 2, 0);   // apice en el origen, base hacia -Y
  geo.rotateX(-Math.PI / 2);       // base hacia +Z (frente del auto)
  const mat = new B3.ShaderMaterial({
    vertexShader: BEAM_VS,
    fragmentShader: BEAM_FS,
    uniforms: {
      uColor: { value: new B3.Color(1.0, 0.95, 0.86) },   // ~5500 K
      uIntensity: { value: 0.0 },
      uLength: { value: len },
      uG: { value: 0.55 }
    },
    transparent: true,
    depthWrite: false,
    blending: B3.AdditiveBlending,
    side: B3.DoubleSide
  });
  const mesh = new B3.Mesh(geo, mat);
  mesh.position.set(origin[0], origin[1], origin[2]);
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0.0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.65)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new B3.CanvasTexture(c);
  return t;
}

function makeGlow(pos, rgb, tex) {
  const mat = new B3.SpriteMaterial({
    map: tex, color: new B3.Color(rgb[0], rgb[1], rgb[2]),
    transparent: true, depthWrite: false, blending: B3.AdditiveBlending
  });
  const s = new B3.Sprite(mat);
  s.position.set(pos[0], pos[1], pos[2]);
  s.scale.set(0.3, 0.3, 1);
  s.renderOrder = 11;
  s.visible = false;
  return s;
}

function setupLightFX(AppState) {
  const scene = AppState.scene;
  CONFIG.beamOrigin.forEach(o => { const b = makeBeam(o); V.beams.push(b); scene.add(b); });
  V.cabinLight = new B3.PointLight(0xfff0dc, 0, 3.4, 2);
  V.cabinLight.position.set(0.0, 1.08, 0.05);
  scene.add(V.cabinLight);
  const tex = glowTexture();
  // Sprites de resplandor desactivados (flotaban fuera de las opticas); el brillo viene del emisivo + bloom.
  if (CONFIG.glowSprites) {
    CONFIG.headlampPos.forEach(p => { const g = makeGlow(p, [2.5, 2.4, 2.1], tex); V.glows.head.push(g); scene.add(g); });
    CONFIG.taillampPos.forEach(p => { const g = makeGlow(p, [3, 0.2, 0.15], tex); V.glows.tail.push(g); scene.add(g); });
  }
}

/** Llamar cada frame con AppState.body.lights */
export function updateVisuals(AppState, lights, dt) {
  updateCabin(AppState, dt);
  if (!lights) return;
  const fxOn = V.quality !== 'low';

  // Nivel objetivo del haz segun el estado de las luces del vehiculo
  let target = 0, glowTarget = 0;
  if (lights.highBeam) { target = 1.0; glowTarget = 1.0; }
  else if (lights.lowBeam) { target = 0.55; glowTarget = 0.7; }
  else if (lights.drl) { target = 0.0; glowTarget = 0.28; }
  const k = Math.min(1, dt * 9);
  V.beamLevel += (target - V.beamLevel) * k;
  V.glowHead += (glowTarget - V.glowHead) * k;

  const beamsVisible = fxOn && V.beamLevel > 0.01 && !AppState.lampsActive;   // con el sistema de faros 3D no hay cono volumetrico: la luz sale del proyector
  V.beams.forEach(b => {
    b.visible = beamsVisible;
    if (beamsVisible) b.material.uniforms.uIntensity.value = 0.3 * V.beamLevel;
  });
  const sh = 0.12 + 0.28 * V.glowHead;
  V.glows.head.forEach(g => {
    g.visible = V.glowHead > 0.02;
    g.scale.set(sh, sh, 1);
    g.material.opacity = Math.min(1, 0.35 + V.glowHead);
  });

  // Calaveras: emisivo HDR para que el bloom las haga brillar sin quemar la escena
  const brk = !!lights.brake;
  const park = !!(lights.parking || lights.lowBeam || lights.highBeam);
  const tailTarget = brk ? 1.0 : (park ? 0.35 : 0.0);
  V.glowTail += (tailTarget - V.glowTail) * k;
  const ts = 0.10 + 0.30 * V.glowTail;
  V.glows.tail.forEach(g => {
    g.visible = V.glowTail > 0.02;
    g.scale.set(ts, ts, 1);
    g.material.opacity = Math.min(1, 0.3 + V.glowTail);
  });

  const rear = AppState.rearEmissiveMaterial;
  if (rear && rear.emissive) {
    if (brk) { rear.emissive.setRGB(1.0, 0.05, 0.04); rear.emissiveIntensity = 3.5; }
    else if (park) { rear.emissive.setRGB(0.9, 0.03, 0.03); rear.emissiveIntensity = 1.2; }
    else { rear.emissive.setRGB(0, 0, 0); rear.emissiveIntensity = 0; }
  }
  const third = AppState.thirdLightMaterial;
  if (third && third.emissive) {
    if (brk) { third.emissive.setRGB(1.0, 0.05, 0.04); third.emissiveIntensity = 4.0; }
    else { third.emissive.setRGB(0, 0, 0); third.emissiveIntensity = 0; }
  }
}

// ---------------------------------------------------------------------------
// 5. AO de contacto horneado (sombra suave bajo el vehiculo y los neumaticos)
// ---------------------------------------------------------------------------
function setupContactAO(AppState) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 512);
  // Elipse central bajo el chasis
  const grd = g.createRadialGradient(128, 256, 10, 128, 256, 250);
  grd.addColorStop(0.0, 'rgba(0,0,0,0.95)');
  grd.addColorStop(0.45, 'rgba(0,0,0,0.55)');
  grd.addColorStop(1.0, 'rgba(0,0,0,0)');
  g.save(); g.scale(1, 1); g.fillStyle = grd; g.fillRect(0, 0, 256, 512); g.restore();
  // Parches mas oscuros en cada rueda
  const wheel = (x, y) => {
    const w = g.createRadialGradient(x, y, 2, x, y, 46);
    w.addColorStop(0, 'rgba(0,0,0,0.85)'); w.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = w; g.fillRect(x - 50, y - 50, 100, 100);
  };
  wheel(52, 120); wheel(204, 120); wheel(52, 392); wheel(204, 392);

  const tex = new B3.CanvasTexture(c);
  const mat = new B3.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, blending: B3.MultiplyBlending,
    premultipliedAlpha: true
  });
  const plane = new B3.Mesh(new B3.PlaneGeometry(2.6, 5.6), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.003;
  plane.renderOrder = 1;
  plane.visible = true;
  AppState.scene.add(plane);
  V.contactAO = plane;
}

// ---------------------------------------------------------------------------
// 6. Post-proceso HDR (bloom + ACES Filmic + vineta) con el pipeline de Babylon.js
// ---------------------------------------------------------------------------
function setupPostFX(AppState) {
  const renderer = AppState.renderer;
  const floatOK = renderer.isWebGL2 && !!renderer.extensions.get('EXT_color_buffer_float');
  V.postfxSupported = !!floatOK;
  if (!V.postfxSupported) console.warn('[Camaro visuals] Post-proceso HDR no disponible; se usa render directo con ACES nativo.');
}

function usePostFX() {
  return V.postfxSupported && V.quality !== 'low';
}

/** Aplica al renderer el modo de post-proceso segun la calidad elegida. */
function syncRendererMode() {
  const r = V.AppState.renderer;
  const on = usePostFX();
  r.toneMapping = B3.ACESFilmicToneMapping;
  r.toneMappingExposure = CONFIG.exposure;
  r.outputEncoding = B3.sRGBEncoding;
  r.setPostProcess({
    enabled: on,
    exposure: CONFIG.exposure,                                   // en HDR el pase final usa la exposicion fija (como antes)
    bloom: { strength: CONFIG.bloom.strength * (V.quality === 'ultra' ? 1.15 : 1.0), radius: CONFIG.bloom.radius, threshold: CONFIG.bloom.threshold },
    vignette: 0.35,
    samples: V.quality === 'ultra' ? 4 : 1   // ALTA: sin MSAA (render target multimuestreado en flotante = el pase mas caro); FXAA suaviza el borde casi gratis   // menos muestras de MSAA: la mitad de costo de antialiasing, el borde sigue suavizado
  });
}

// ---------------------------------------------------------------------------
// 7. API publica
// ---------------------------------------------------------------------------
export function initVisuals(AppState) {
  V.AppState = AppState;
  V.envTexture = buildStudioEnvironment(AppState.renderer);
  AppState.scene.environment = V.envTexture;
  setupLightFX(AppState);
  setupContactAO(AppState);
  setupPostFX(AppState);
  setQuality(V.quality);
}

export function setQuality(level, auto = false) {
  if (!CONFIG.qualityOrder.includes(level)) level = 'high';
  V.quality = level; if (!auto) V.userQuality = level;   // la calidad que se recuerda es la que ELIGE el usuario, no la que baja sola el auto-ajuste
  const AppState = V.AppState;
  if (!AppState) return level;
  const r = AppState.renderer;
  const dpr = window.devicePixelRatio || 1;
  const pr = level === 'low' ? 1 : Math.min(dpr, level === 'ultra' ? 2 : 1);   // calidad ALTA ya no pide 1.5x resolución: menos píxeles que pintar, mismo aspecto
  r.setPixelRatio(pr);
  syncRendererMode();
  if (V.contactAO) V.contactAO.visible = level !== 'low';
  resizeVisuals();
  const btn = document.getElementById('btn-quality');
  if (btn) btn.textContent = 'Calidad: ' + ({ low: 'BAJA', high: 'ALTA', ultra: 'ULTRA' }[level]);
  return level;
}

export function cycleQuality() {
  const order = CONFIG.qualityOrder;
  return setQuality(order[(order.indexOf(V.quality) + 1) % order.length]);
}

export function resizeVisuals() {
  const AppState = V.AppState;
  if (!AppState) return;
  const container = document.getElementById('canvas-container');
  const w = container.clientWidth, h = container.clientHeight;
  AppState.renderer.setSize(w, h);
}

/** Sustituye a renderer.render() en el bucle principal (resolucion fija: sin parpadeos). */
export function renderFrame(AppState, dt) {
  AppState.renderer.render(AppState.scene, AppState.camera);

  // Sin resolucion dinamica ni cambios automaticos de calidad: cada cambio de tamano del lienzo borra el cuadro y se veia como parpadeo negro.
  // La calidad se cambia solo a mano con el boton «Calidad».
}

export function getVisualState() { return V; }
