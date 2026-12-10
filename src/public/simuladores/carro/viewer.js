/**
 * Visualizador 3D Avanzado + Telemetria de Fisica Real - Chevrolet Camaro 2017 1LS
 * Proyecto: Carro desde Cero - UPV Unidad 2 (Dia 7 · v7.0.0)
 * Motor 3D: Babylon.js 9.x (vendor/babylon, mismo archivo de la CDN) a traves de la capa de escena B3 (PBR, Iluminacion Dinamica, Hojas de Bisagra y Deformacion)
 * Subsistemas: GM Ecotec LTG 2.0L Turbo, Cluster DIC 2017, Carroceria y Dano
 */

import './b3/instalar.mjs';                          // define el global B3 ANTES de cargar el resto de los modulos
import * as Physics from './camaro_physics.mjs';
import * as LTG from './camaro_engine_ltg.mjs';
import * as Body from './camaro_body.mjs';
import * as Cluster from './camaro_cluster.mjs';
import * as Visuals from './camaro_visuals.mjs';
import { Parts3D } from './camaro_assembly3d.mjs';        // motor LTG 36 piezas, bajos, ruedas, bisagras e interior 3D funcional
import { notify } from './camaro_parts_common.mjs';
import { BDPostgres } from './camaro_db.mjs';           // PostgreSQL (PGlite) dentro del navegador: autoguardado, bitacora, herramientas, progreso y telemetria
import { TallerJuego } from './taller_juego.mjs';      // modo jugable: guia STEAM para armar el motor con herramientas arrastrables
import { JuegoBloques } from './juego_bloques.mjs';
import { Plataforma } from './plataforma.mjs';
import { montarPaneles } from './ui_paneles.mjs';
import { CamaraCine } from './camara_cine.mjs';   // v7.6.2: modo exhibicion tras 30 s sin tocar (tomas tipo Forza/GT)
import { TallerEscena } from './taller_escena.mjs';    // escenario: taller mecanico modesto hecho por codigo (~12 llamadas de dibujo, sin sombras extra)    // boton «Jugar»: arma el Camaro DESDE CERO por bloques (arrastrar o tocar)
import { Persist, APP_VERSION } from './camaro_persist.mjs';      // localStorage con version: siempre arranca la ultima version y recupera la sesion
import { mountStereoPanel } from './camaro_estereo_panel.mjs';   // pestaña Estereo (pantalla MyLink + tus canciones)
import { DriveController } from './camaro_drive.mjs';   // modo conduccion: mundo, camaras, pruebas, gasolina, llantas, sonido

// Estado global de la aplicacion
const AppState = {
  // Motor 3D (B3 sobre Babylon.js)
  scene: null,
  camera: null,
  renderer: null,
  controls: null,
  model: null,
  meshes: [],
  selectedMesh: null,
  explosionRatio: 0.0,
  isAnimating: false,
  animationDirection: 1,
  renderMode: 'pbr',
  currentColor: '#f4a228',
  carpaintMaterials: [],
  glassMaterials: [],
  groupFilters: {
    Wheels: true,
    Panels: true,
    Chassis: true,
    Glass: true,
    Lights: true,
    Interior: true
  },
  raycaster: new B3.Raycaster(),
  mouse: new B3.Vector2(),
  fpsCounter: { lastTime: performance.now(), frames: 0, fps: 60 },

  // Nodos y ensambles animados en 3D
  doorLGroup: null,
  doorRGroup: null,
  hoodGroup: null,
  trunkGroup: null,
  steeringGroup: null,
  wheelFLGroup: null,
  wheelFRGroup: null,
  windowLMeshes: [],
  windowRMeshes: [],
  deformableMeshes: [],
  rearEmissiveMaterial: null,
  thirdLightMaterial: null,

  // Luces dinamicas en la escena
  headlightL: null,
  headlightR: null,
  taillightL: null,
  taillightR: null,
  reverseLight: null,
  turnLightL: null,
  turnLightR: null,

  // Instancias de Fisica y Subsistemas
  vehicle: null,
  body: null,
  damage: null,
  cluster: null,
  engineAssembly: null,
  cylinderCycle: null,
  parts3d: null,            // orquestador de piezas 3D (camaro_assembly3d.mjs)

  inputs: {
    throttle: 0.0,
    brake: 0.0,
    steer: 0.0,
    handbrake: false,
    gear: 'D'
  },
  activeTest: null,
  testState: {},
  clockT: 0
};

window.AppState = AppState; // acceso de depuracion y pruebas desde la consola

// Inicializacion de Fisica y Subsistemas
function initPhysicsAndSubsystems(engineKey = 'L4_LTG', tiresKey = 'summer20', surfaceMu = 1.0) {
  AppState.vehicle = new Physics.CamaroVehicle({
    engine: engineKey,
    tires: tiresKey,
    ambientC: 25,
    altitude_m: 300
  });
  AppState.vehicle.env.surfaceMu = surfaceMu;

  AppState.body = new Body.BodySystems(AppState.vehicle);
  AppState.damage = new Body.DamageModel(AppState.vehicle, AppState.body);
  AppState.cluster = new Cluster.InstrumentCluster(AppState.vehicle, AppState.body, AppState.damage);
  AppState.engineAssembly = new LTG.EngineAssembly(AppState.vehicle.engine, AppState.vehicle);

  const eng = AppState.vehicle.engine;
  AppState.cylinderCycle = new Physics.CylinderCycle({
    bore: eng.cfg.bore_m,
    stroke: eng.cfg.stroke_m,
    compression: eng.cfg.compression,
    pIntake_Pa: 1.013e5 + 100e3
  });
  AppState.cylinderCycle.calibrate(400, 3000, eng.cfg.cyl, eng.Vd);

  // Aplicar carga inicial (conductor por defecto)
  updatePayloadDistribution();
}

// Clasificacion de piezas para el despiece 3D
function classifyPart(nodeName) {
  const n = nodeName.replace('Chevrolet_Camaro_LT_20L_Turbo_2016_car:', '');

  if (n.includes('wheelFL')) {
    let subName = 'Rueda Delantera Izquierda';
    if (n.includes('caliper')) subName = 'Caliper de Freno Delantero Izquierdo';
    else if (n.includes('rims')) subName = 'Rin Deportivo Delantero Izquierdo';
    else if (n.includes('tire')) subName = 'Neumatico Delantero Izquierdo';
    else if (n.includes('details')) subName = 'Masa y Birlos Delanteros Izquierdos';
    return { group: 'Wheels', groupEs: 'Ruedas y Frenos', nameEs: subName, vector: new B3.Vector3(1.5, 0, 0.3), desc: 'Eje directriz delantero izquierdo. Soporta fuerzas de frenado y geometria Ackermann.' };
  }
  if (n.includes('wheelFR')) {
    let subName = 'Rueda Delantera Derecha';
    if (n.includes('caliper')) subName = 'Caliper de Freno Delantero Derecho';
    else if (n.includes('rims')) subName = 'Rin Deportivo Delantero Derecho';
    else if (n.includes('tire')) subName = 'Neumatico Delantero Derecho';
    else if (n.includes('details')) subName = 'Masa y Birlos Delanteros Derechos';
    return { group: 'Wheels', groupEs: 'Ruedas y Frenos', nameEs: subName, vector: new B3.Vector3(-1.5, 0, 0.3), desc: 'Eje directriz delantero derecho. Trabaja con diferencial y direccion asistida.' };
  }
  if (n.includes('wheelBL')) {
    let subName = 'Rueda Trasera Izquierda';
    if (n.includes('caliper')) subName = 'Caliper de Freno Trasero Izquierdo';
    else if (n.includes('rims')) subName = 'Rin Deportivo Trasero Izquierdo';
    else if (n.includes('tire')) subName = 'Neumatico Trasero Izquierdo';
    else if (n.includes('details')) subName = 'Masa y Birlos Traseros Izquierdos';
    return { group: 'Wheels', groupEs: 'Ruedas y Frenos', nameEs: subName, vector: new B3.Vector3(1.5, 0, -0.3), desc: 'Eje motriz trasero izquierdo. Recibe potencia directa del diferencial.' };
  }
  if (n.includes('wheelBR')) {
    let subName = 'Rueda Trasera Derecha';
    if (n.includes('caliper')) subName = 'Caliper de Freno Trasero Derecho';
    else if (n.includes('rims')) subName = 'Rin Deportivo Trasero Derecho';
    else if (n.includes('tire')) subName = 'Neumatico Trasero Derecho';
    else if (n.includes('details')) subName = 'Masa y Birlos Traseros Derechos';
    return { group: 'Wheels', groupEs: 'Ruedas y Frenos', nameEs: subName, vector: new B3.Vector3(-1.5, 0, -0.3), desc: 'Eje motriz trasero derecho. Transmite par de torsion con agarre longitudinal.' };
  }
  if (n.includes('detach_bumper_F')) {
    let subName = 'Fascia Delantera';
    if (n.includes('details')) subName = 'Rejillas de Ventilacion Frontal';
    return { group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: subName, vector: new B3.Vector3(0, 0, 2.0), desc: 'Canaliza flujo laminar al radiador e intercooler, reduciendo arrastre.' };
  }
  if (n.includes('detach_hood')) {
    return { group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: 'Cofre del Motor (Capo)', vector: new B3.Vector3(0, 1.6, 0.8), desc: 'Cubierta ligera de aluminio que protege el motor y evacua calor.' };
  }
  if (n.includes('detach_door_L')) {
    return { group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: 'Puerta Lateral Izquierda (Piloto)', vector: new B3.Vector3(1.8, 0.1, 0), desc: 'Modulo lateral con viga de proteccion de alta resistencia y bisagra reforzada.' };
  }
  if (n.includes('detach_door_R')) {
    return { group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: 'Puerta Lateral Derecha (Copiloto)', vector: new B3.Vector3(-1.8, 0.1, 0), desc: 'Panel lateral con aislamiento y bisagras reforzadas.' };
  }
  if (n.includes('detach_bumper_B')) {
    let subName = 'Defensa Trasera';
    if (n.includes('licenseplate')) subName = 'Portaplacas y Difusor Inferior';
    else if (n.includes('details')) subName = 'Moldura de Salidas de Escape';
    return { group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: subName, vector: new B3.Vector3(0, 0, -2.0), desc: 'Proteccion trasera y transicion aerodinamica para la estela de baja presion.' };
  }
  if (n.includes('detach_trunk')) {
    let subName = 'Tapa de Cajuela / Maletero';
    if (n.includes('thirdlight')) subName = 'Tercera Luz de Freno Integrada';
    return { group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: subName, vector: new B3.Vector3(0, 1.4, -1.0), desc: 'Cierre del maletero y soporte para tercera luz de freno.' };
  }
  if (n.includes('detach_wing')) {
    return { group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: 'Aleron Deportivo (Spoiler)', vector: new B3.Vector3(0, 1.2, -1.4), desc: 'Genera carga descendente (downforce) para adherencia a alta velocidad.' };
  }
  if (n.includes('glass')) {
    let subName = 'Parabrisas y Medallon';
    if (n.includes('detachable')) subName = 'Cristales Laterales de Puertas';
    return { group: 'Glass', groupEs: 'Cristales', nameEs: subName, vector: new B3.Vector3(0, 1.8, 0), desc: 'Cristales de seguridad templados/laminados con filtro solar.' };
  }
  if (n.includes('steering_wheel')) {
    return { group: 'Interior', groupEs: 'Direccion e Interior', nameEs: 'Volante y Columna de Direccion', vector: new B3.Vector3(0.1, 0.4, -0.3), desc: 'Gobierno de direccion asistida electricamente conectado a cremallera.' };
  }
  if (n.includes('chassis_underside')) {
    return { group: 'Chassis', groupEs: 'Chasis y Mecanica', nameEs: 'Bastidor y Piso Inferior', vector: new B3.Vector3(0, -1.2, 0), desc: 'Plataforma inferior con tunel de transmision y escape.' };
  }
  if (n.includes('chassis_details')) {
    return { group: 'Chassis', groupEs: 'Chasis y Mecanica', nameEs: 'Componentes Mecanicos y Vano Motor', vector: new B3.Vector3(0, -0.3, 0), desc: 'Soportes de motor, radiadores y elementos mecanicos.' };
  }
  if (n.includes('chassis_emissive_ID_rear')) {
    return { group: 'Lights', groupEs: 'Iluminacion', nameEs: 'Calaveras Traseras LED', vector: new B3.Vector3(0, 0.3, -1.7), desc: 'Optica trasera LED de frenado, posicion y direccionales.' };
  }
  if (n.includes('chassis_carpaint')) {
    return { group: 'Chassis', groupEs: 'Chasis y Mecanica', nameEs: 'Carroceria Principal (Monocasco)', vector: new B3.Vector3(0, 0.3, 0), desc: 'Estructura central indeformable de habitaculo.' };
  }

  return { group: 'Chassis', groupEs: 'Chasis y Mecanica', nameEs: n.split('_')[0] || 'Componente Mecanico', vector: new B3.Vector3(0, 0, 0), desc: 'Pieza integral del ensamble.' };
}

// Inicializacion de la escena (B3 sobre Babylon.js)
function initScene() {
  const container = document.getElementById('canvas-container');
  const width = container.clientWidth;
  const height = container.clientHeight;

  try { const m = document.getElementById('motor-3d'); if (m && window.BABYLON) { m.textContent = ' · Motor 3D: Babylon.js ' + BABYLON.Engine.Version; m.title = 'Todo el auto se dibuja con el motor Babylon.js (cargado por CDN)'; } } catch (e) { /* solo informativo */ }
  AppState.scene = new B3.Scene();
  AppState.scene.background = new B3.Color(0x0a0d12);
  AppState.scene.fog = new B3.Fog(0x0a0d12, 18, 55);

  AppState.camera = new B3.PerspectiveCamera(40, width / height, 0.1, 100);
  AppState.camera.position.set(3.6, 1.6, 4.0);

  AppState.renderer = new B3.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  AppState.renderer.setSize(width, height);
  AppState.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  AppState.renderer.shadowMap.enabled = true;
  AppState.renderer.shadowMap.type = B3.PCFSoftShadowMap;
  AppState.renderer.toneMapping = B3.ACESFilmicToneMapping;
  AppState.renderer.toneMappingExposure = 1.0;
  AppState.renderer.outputEncoding = B3.sRGBEncoding;
  container.appendChild(AppState.renderer.domElement);

  AppState.controls = new B3.OrbitControls(AppState.camera, AppState.renderer.domElement);
  // Service worker (sw.js): desde la 2a visita Babylon, el modelo 3D y los modulos salen del propio dispositivo (apertura
  // casi inmediata y funciona sin internet). Solo en https (Vercel); ?sinsw lo desinstala.
  try {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      if (/[?&]sinsw\b/.test(location.search)) navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
      else { const reg = () => navigator.serviceWorker.register('./sw.js').catch(() => {}); if (document.readyState === 'complete') setTimeout(reg, 3000); else window.addEventListener('load', () => setTimeout(reg, 3000)); }
    }
  } catch (e) { /* sin service worker: todo funciona igual, solo sin cache propio */ }
  // Modo reposo del renderizador (b3/renderer.mjs): mientras el usuario mueve la camara, arrastra o teclea se dibujan todos
  // los cuadros; si nada cambia, la GPU descansa. Cualquier gesto "despierta" el dibujo al instante.
  { const pk = () => AppState.renderer.poke(600), opt = { passive: true };
    ['pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove'].forEach((ev) => window.addEventListener(ev, pk, opt));
    AppState.renderer.domElement.addEventListener('pointermove', pk, opt); window.addEventListener('resize', pk, opt); }
  AppState.controls.enableDamping = true;
  AppState.controls.dampingFactor = 0.05;
  AppState.controls.maxPolarAngle = Math.PI / 2 + 0.02;
  AppState.controls.minDistance = 1.0;
  AppState.controls.maxDistance = 7.5;   // v7.4.1: el cuarto del taller mide 16 x 14 m; con 25 m la camara se salia y se veia el taller desde afuera
  AppState.controls.target.set(0, 0.7, 0);
  try { AppState.cine = new CamaraCine(AppState); } catch (e) { console.error('[cine] no se pudo montar el modo exhibicion', e); }

  // El modelo (5.6 MB) es el archivo mas pesado de toda la carga: se dispara la descarga AQUI,
  // antes del entorno HDR/iluminacion (trabajo de CPU/GPU que no necesita el modelo todavia),
  // para que la red y el procesador trabajen en paralelo en vez de uno despues del otro.
  AppState.booting = true;   // el bucle de render espera a que termine la carga (evita cuadros a medias y tirones)
  loadModel('./assets/models/2017_chevrolet_camaro_1ls.glb');

  setupLighting();
  setupFloor();
  setupDynamicCarLights();
  Visuals.initVisuals(AppState); // entorno PMREM, post-proceso HDR, haces volumetricos, AO de contacto

  window.addEventListener('resize', onWindowResize);
  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('click', onCanvasClick);
  initPhysicsAndSubsystems();
  try { AppState.drive = new DriveController(AppState).install(); } catch (e) { console.error('[drive] no se pudo iniciar el modo conduccion', e); }
  // v7.6.8: boton «🏁 Manejar» del encabezado (reemplaza a «Probar simulador»): entra a carretera y abre el panel de conduccion
  { const bm = document.getElementById('btn-manejar'), D = AppState.drive;
    if (bm && D) bm.addEventListener('click', () => {
      if (D.active) { D.setMode('studio'); bm.textContent = '🏁 Manejar'; return; }
      D.setMode('highway'); bm.textContent = '🅿️ Volver al taller';
      const p = document.getElementById('drv-panel'); if (p && p.classList.contains('min')) p.querySelector('h4') && p.querySelector('h4').click();
      try { D.say && D.say('W/S acelerar-frenar · A/D girar · K arranca el motor', 5); } catch (e) { /* */ }
    }); }
  try { const bdLista = new Promise((ok) => { AppState._bdLista = ok; });   // la base de datos espera a que el simulador termine de cargar
    AppState.db = new BDPostgres({ version: APP_VERSION, esperar: () => bdLista.then(() => new Promise((r) => setTimeout(r, 1500))) }); AppState.persist = new Persist(AppState, { setCarColor, setQuality: Visuals.setQuality, getQuality: () => Visuals.getVisualState().userQuality || 'high' }, undefined, AppState.db).start(); } catch (e) { console.error('[persist] no se pudo iniciar la persistencia', e); }
  // controles de la barra inferior (antes eran atributos onclick/oninput dentro del HTML)
  const reenviar = (idOrigen, idDestino, evento) => { const o = document.getElementById(idOrigen), d = document.getElementById(idDestino); if (o && d) o.addEventListener(evento, () => { if (evento === 'input') { d.value = o.value; d.dispatchEvent(new Event('input')); } else d.click(); }); };
  reenviar('bottom-slider', 'master-slider', 'input'); reenviar('bottom-assemble', 'btn-assemble', 'click'); reenviar('bottom-disassemble', 'btn-disassemble', 'click');
  // Al cerrar la pestaña (no al ir a otra y volver: persisted) se liberan explícitamente el modo jugable, la escena y el motor de Babylon
  window.addEventListener('pagehide', (e) => { if (e.persisted) return; try { AppState.taller && AppState.taller.dispose(); } catch (err) { /* ignora */ } try { AppState.renderer && AppState.renderer.dispose(); } catch (err) { /* ignora */ } });
  renderEngineWorkbench();
  animate();
}

function setupLighting() {
  const scene = AppState.scene;
  const hemiLight = new B3.HemisphereLight(0xffffff, 0x181e26, 0.22);
  scene.add(hemiLight);

  const dirLight = new B3.DirectionalLight(0xffffff, 1.1);
  dirLight.position.set(5, 8, 5);
  dirLight.castShadow = true;
  // 1024 en vez de 2048: 4x menos texeles/ancho de banda de sombra (PCF ya suaviza el borde; en pantalla no se nota, en fps sí).
  dirLight.shadow.mapSize.width = 1024;
  dirLight.shadow.mapSize.height = 1024;
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 25;
  dirLight.shadow.bias = -0.0005;
  const d = 4.0;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  scene.add(dirLight);

  const fillLight = new B3.DirectionalLight(0xffffff, 0.35);
  fillLight.position.set(-6, 4, -5);
  scene.add(fillLight);

  const rimLight = new B3.DirectionalLight(0xffffff, 0.40);
  rimLight.position.set(-5, 2.5, 6);
  scene.add(rimLight);
}

function setupDynamicCarLights() {
  const scene = AppState.scene;

  // Faros delanteros: SpotLight con haz focalizado hacia el frente (+Z)
  // X = ±0.65, Y = 0.65 (altura de faro), Z = +2.10 (frente del Camaro)
  const makeHeadSpot = (x) => {
    const sp = new B3.SpotLight(0xfff5e0, 0, 45, Math.PI / 11, 0.45, 2);
    sp.position.set(x, 0.65, 2.10);
    const tgt = new B3.Object3D();
    tgt.position.set(x * 0.9, 0.15, 25.0);
    scene.add(tgt);
    sp.target = tgt;
    scene.add(sp);
    return sp;
  };
  AppState.headlightL = makeHeadSpot( 0.65);
  AppState.headlightR = makeHeadSpot(-0.65);

  // Calaveras traseras: PointLight en la parte posterior (-Z)
  // X = ±0.74, Y = 0.70, Z = -2.20
  const makeTailPoint = (x) => {
    const pt = new B3.PointLight(0x9e1010, 0, 6, 2);
    pt.position.set(x, 0.70, -2.20);
    scene.add(pt);
    return pt;
  };
  AppState.taillightL = makeTailPoint( 0.74);
  AppState.taillightR = makeTailPoint(-0.74);

  // Luz de reversa: blanca en la parte trasera central (-Z)
  AppState.reverseLight = new B3.PointLight(0xfff8f0, 0, 4, 2);
  AppState.reverseLight.position.set(0, 0.44, -2.28);
  scene.add(AppState.reverseLight);

  // Direccionales delanteras (+Z)
  const makeTurnPoint = (x, z) => {
    const pt = new B3.PointLight(0xf5a623, 0, 5, 2);
    pt.position.set(x, 0.63, z);
    scene.add(pt);
    return pt;
  };
  AppState.turnLightL = makeTurnPoint( 0.84, 2.05);
  AppState.turnLightR = makeTurnPoint(-0.84, 2.05);
}

function setupFloor() {
  const scene = AppState.scene;
  // El piso de cuadricula se sustituye por el taller mecanico (piso de concreto, paredes, herramienta). Si el taller
  // no se pudiera construir, se vuelve a la cuadricula de siempre.
  try { AppState.tallerEscena = new TallerEscena(AppState).build(); }
  catch (e) { console.error('[taller] no se pudo construir el escenario; se usa la cuadricula', e); const gridHelper = new B3.GridHelper(16, 32, 0xf4a228, 0x1f2937); gridHelper.position.y = -0.001; scene.add(gridHelper); }

  const shadowPlaneGeo = new B3.PlaneGeometry(18, 18);
  const shadowPlaneMat = new B3.ShadowMaterial({ opacity: 0.5 });
  const shadowPlane = new B3.Mesh(shadowPlaneGeo, shadowPlaneMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);
}

// Cede el hilo entre etapas de carga sin depender solo de requestAnimationFrame: si la pestaña
// esta oculta (el alumno cambio de pestaña mientras cargaba) los navegadores PAUSAN rAF por
// completo, y antes esta funcion se quedaba esperando un cuadro que nunca llega: la barra de
// carga se congelaba para siempre en "Procesando el modelo 3D...". Con el respaldo de
// setTimeout (que si corre, aunque mas lento, en pestañas ocultas) la carga siempre avanza.
const nextFrame = () => new Promise((res) => {
  let listo = false;
  const continuar = () => { if (!listo) { listo = true; res(); } };
  requestAnimationFrame(continuar);
  setTimeout(continuar, 120);
});

async function loadModel(url) {
  const loader = new B3.GLTFLoader();
  const progressBar = document.getElementById('loading-bar');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingText = loadingOverlay.querySelector('.loading-text');
  const stage = async (txt, pct) => { if (loadingText) loadingText.textContent = txt; progressBar.style.width = pct + '%'; await nextFrame(); };   // cede el hilo para que la barra se vea y la pagina no se congele
  loader.load(
    url,
    async function (gltf) {
      await stage('Procesando el modelo 3D...', 65);
      AppState.model = gltf.scene;
      AppState.scene.add(gltf.scene);
      // OPTIMIZACION: calaveras, reversa y direccionales solo se calculan sobre las mallas del carro (no en cada pixel del
      // taller, la carretera y el cielo). Siguen alumbrando la carroceria cercana; el piso lo ilumina el patron de camaro_lamps_3d.
      [AppState.taillightL, AppState.taillightR, AppState.reverseLight, AppState.turnLightL, AppState.turnLightR].forEach((l) => { if (l) l.userData.soloEn = gltf.scene; });

      // Auto-escalado a 4.78 m de longitud
      const initialBox = new B3.Box3().setFromObject(gltf.scene);
      const initialSize = initialBox.getSize(new B3.Vector3());
      const maxDimInitial = Math.max(initialSize.x, initialSize.y, initialSize.z);

      const targetLength = 4.78;
      const scaleFactor = targetLength / maxDimInitial;
      gltf.scene.scale.set(scaleFactor, scaleFactor, scaleFactor);
      gltf.scene.updateMatrixWorld(true);

      const box = new B3.Box3().setFromObject(gltf.scene);
      const center = box.getCenter(new B3.Vector3());

      gltf.scene.position.x = -center.x;
      gltf.scene.position.z = -center.z;
      gltf.scene.position.y = -box.min.y;
      gltf.scene.updateMatrixWorld(true);

      let totalVerts = 0;
      let totalTris = 0;

      // Recolectar mallas, guardar posiciones base y materiales ANTES de crear pivotes.
      const meshesToProcess = [];
      gltf.scene.traverse((node) => {
        if (node.isMesh) meshesToProcess.push(node);
      });

      meshesToProcess.forEach((node) => {
        node.castShadow = true;
        node.receiveShadow = true;

        const meta = classifyPart(node.name);
        const geo = node.geometry;
        const verts = geo.attributes.position ? geo.attributes.position.count : 0;
        const tris = geo.index ? geo.index.count / 3 : verts / 3;

        totalVerts += verts;
        totalTris += Math.round(tris);

        // Guardar copia de vertices originales para el deformador de impacto
        if (geo.attributes.position) {
          geo.userData = geo.userData || {};
          geo.userData.originalPositions = new Float32Array(geo.attributes.position.array);
        }

        node.userData = {
          basePos: node.position.clone(),
          explodeVector: meta.vector,
          group: meta.group,
          groupEs: meta.groupEs,
          nameEs: meta.nameEs,
          nameEn: node.name,
          desc: meta.desc,
          verts: verts,
          tris: Math.round(tris),
          originalMaterial: node.material,
          hingeRole: null,
          wheelRole: null
        };

        AppState.meshes.push(node);

        const nn = node.name.toLowerCase();

        // Piezas deformables (solo paneles externos frontales, NO el chasis)
        if (nn.includes('bumper_f') || (nn.includes('detach_hood') && !nn.includes('glass'))) {
          AppState.deformableMeshes.push(node);
        }

        // Materiales de carroceria
        if (node.material && node.material.name && node.material.name.toLowerCase().includes('carpaint')) {
          if (!AppState.carpaintMaterials.includes(node.material)) {
            AppState.carpaintMaterials.push(node.material);
          }
        }

        // Materiales de cristales
        if (nn.includes('glass')) {
          if (node.material && !AppState.glassMaterials.includes(node.material)) {
            AppState.glassMaterials.push(node.material);
          }
          if (nn.includes('detachable')) {
            AppState.windowLMeshes.push(node);
          }
        }

        // Calaveras traseras y tercera luz de freno
        if (nn.includes('emissive_id_rear')) AppState.rearEmissiveMaterial = node.material;
        if (nn.includes('thirdlight')) AppState.thirdLightMaterial = node.material;

        // Roles de bisagras y ruedas
        if (nn.includes('detach_door_l')) node.userData.hingeRole = 'doorL';
        else if (nn.includes('detach_door_r')) node.userData.hingeRole = 'doorR';
        else if (nn.includes('detach_hood')) node.userData.hingeRole = 'hood';
        else if (nn.includes('detach_trunk')) node.userData.hingeRole = 'trunk';
        else if (nn.includes('steering_wheel')) node.userData.hingeRole = 'steering';
        else if (nn.includes('wheelfl')) node.userData.wheelRole = 'FL';
        else if (nn.includes('wheelfr')) node.userData.wheelRole = 'FR';
      });

      // Asegurar que las matrices mundiales esten totalmente actualizadas
      gltf.scene.updateMatrixWorld(true);

      // Calculo dinamico de cajas mundiales para los pivotes de bisagra
      const getMeshBox = (roleFilter) => {
        const b = new B3.Box3();
        let found = false;
        AppState.meshes.forEach(m => {
          if (m.userData.hingeRole === roleFilter) {
            b.expandByObject(m);
            found = true;
          }
        });
        return found ? b : null;
      };

      const boxL = getMeshBox('doorL');
      const boxR = getMeshBox('doorR');
      const boxH = getMeshBox('hood');
      const boxT = getMeshBox('trunk');
      const boxS = getMeshBox('steering');

      const createHingePivot = (name, pos) => {
        const g = new B3.Group();
        g.name = name;
        g.position.copy(pos);
        AppState.scene.add(g);
        g.updateMatrixWorld(true);
        return g;
      };

      // Puerta Izquierda: bisagra en borde frontal (+Z), exterior (+X), altura media
      const pivotPosL = boxL ? new B3.Vector3(boxL.max.x - 0.04, (boxL.min.y + boxL.max.y) * 0.52, boxL.max.z) : new B3.Vector3(0.88, 0.75, 0.66);
      AppState.doorLGroup  = createHingePivot('Pivot_Door_L', pivotPosL);

      // Puerta Derecha: bisagra en borde frontal (+Z), exterior (-X), altura media
      const pivotPosR = boxR ? new B3.Vector3(boxR.min.x + 0.04, (boxR.min.y + boxR.max.y) * 0.52, boxR.max.z) : new B3.Vector3(-0.88, 0.75, 0.66);
      AppState.doorRGroup  = createHingePivot('Pivot_Door_R', pivotPosR);

      // Cofre: bisagra en borde trasero (+Z menor, cerca de parabrisas), centro X=0
      const pivotPosH = boxH ? new B3.Vector3(0, boxH.max.y - 0.02, boxH.min.z + 0.02) : new B3.Vector3(0, 0.98, 0.88);
      AppState.hoodGroup   = createHingePivot('Pivot_Hood', pivotPosH);

      // Cajuela: bisagra en borde delantero de cajuela (Z más positivo dentro de su caja en -Z), centro X=0
      const pivotPosT = boxT ? new B3.Vector3(0, boxT.max.y - 0.02, boxT.max.z - 0.02) : new B3.Vector3(0, 0.98, -1.75);
      AppState.trunkGroup  = createHingePivot('Pivot_Trunk', pivotPosT);

      // Volante: centro geométrico del volante
      const pivotPosS = boxS ? boxS.getCenter(new B3.Vector3()) : new B3.Vector3(0.37, 0.90, 0.26);
      AppState.steeringGroup = createHingePivot('Pivot_Steering', pivotPosS);

      // Grupos de direccion para ruedas delanteras
      const getWheelBox = (role) => {
        const b = new B3.Box3();
        let found = false;
        AppState.meshes.forEach(m => {
          if (m.userData.wheelRole === role) {
            b.expandByObject(m);
            found = true;
          }
        });
        return found ? b : null;
      };

      const boxFL = getWheelBox('FL');
      const boxFR = getWheelBox('FR');
      if (boxFL) {
        AppState.wheelFLGroup = createHingePivot('Pivot_Wheel_FL', boxFL.getCenter(new B3.Vector3()));
      }
      if (boxFR) {
        AppState.wheelFRGroup = createHingePivot('Pivot_Wheel_FR', boxFR.getCenter(new B3.Vector3()));
      }

      // Adjuntar mallas marcadas a sus pivotes
      AppState.meshes.forEach((node) => {
        const role = node.userData.hingeRole;
        const wRole = node.userData.wheelRole;

        if (role) {
          const pivotMap = {
            doorL: AppState.doorLGroup,
            doorR: AppState.doorRGroup,
            hood:  AppState.hoodGroup,
            trunk: AppState.trunkGroup,
            steering: AppState.steeringGroup
          };
          const pivotGroup = pivotMap[role];
          if (pivotGroup) {
            pivotGroup.attach(node);
            node.userData.basePosInPivot = node.position.clone();
          }
        } else if (wRole && (wRole === 'FL' || wRole === 'FR') && !node.name.toLowerCase().includes('caliper')) {
          const wGroup = wRole === 'FL' ? AppState.wheelFLGroup : AppState.wheelFRGroup;
          if (wGroup) {
            wGroup.attach(node);
            node.userData.basePosInPivot = node.position.clone();
          }
        }
      });

      // v7.5.9 despiece: los vectores de classifyPart estan pensados en ejes del MUNDO (x lateral, y arriba, z hacia el frente), pero
      // las mallas del GLB cuelgan de un nodo rotado (group1/RootNode): sin convertir, el vector (0,0,2) del bumper subia la pieza
      // 2 m en vertical, el cofre/aleron/cristales se iban a otro lado y todo se traspasaba. Se pasa cada vector al marco local del padre.
      {
        AppState.scene.updateMatrixWorld(true);
        const invP = new B3.Matrix4();
        AppState.meshes.forEach((node) => {
          const v = node.userData.explodeVector; if (!v || !node.parent) return;
          node.parent.updateWorldMatrix(true, false);
          invP.copy(node.parent.matrixWorld).invert();
          const e = invP.elements, x = v.x, y = v.y, z = v.z;
          v.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z);
        });
      }

      document.getElementById('stat-meshes').textContent = AppState.meshes.length;
      document.getElementById('stat-verts').textContent = totalVerts.toLocaleString();
      document.getElementById('stat-tris').textContent = totalTris.toLocaleString();

      await stage('Aplicando materiales fotorrealistas...', 72);
      // Materiales fotorrealistas (pintura clearcoat + flake, vidrios laminado/templado, anisotropia)
      Visuals.upgradeModelMaterials(AppState, scaleFactor);
      Visuals.upgradeInterior(AppState); // volante, palanca, tablero, botones: geometria refinada + grano + AO

      // Piezas 3D procedurales: motor LTG (36), bajos/suspension/escape, ruedas+frenos+20 tuercas, bisagras y herrajes, interior funcional.
      // Si algo falla, el visor sigue funcionando con el modelo original del GLB.
      await stage('Construyendo motor, bajos, interior y luces...', 80);
      try {
        const P3 = new Parts3D(AppState, {
          selectMesh,
          onChange: () => { updateEngineWorkbenchStats(); renderEngineWorkbench(engineFilter); }
        });
        P3.build();
        P3.install(document.getElementById('canvas-container'));
        P3.mountPanel();
        AppState.parts3d = P3;
        try { AppState.taller = new TallerJuego(AppState, { db: AppState.db }).montar(); } catch (e) { console.error('[juego] no se pudo montar el modo jugable', e); }
        try { AppState.juegoBloques = new JuegoBloques(AppState, { applyExplosion }); } catch (e) { console.error('[bloques] no se pudo montar el juego por bloques', e); }
        try { AppState.plataforma = new Plataforma(AppState); } catch (e) { console.error('[plataforma] no se pudo montar la Ruta STEAM', e); }
        try { AppState.paneles = montarPaneles(() => { try { AppState.plataforma && AppState.plataforma._colocar(); } catch (e) { /* */ } }); } catch (e) { console.error('[paneles] no se pudieron montar los botones de ocultar', e); }
        try { AppState.stereoPanel = mountStereoPanel(AppState); } catch (e) { console.error('[estereo] no se pudo montar la pestaña', e); }
        const st = P3.getStats();
        document.getElementById('stat-meshes').textContent = AppState.meshes.length;
        document.getElementById('stat-tris').textContent = Math.max(0, totalTris - P3.maskedTris + st.tris).toLocaleString();
      } catch (err) {
        console.error('[Parts3D] no se pudo iniciar; se usa el modelo original', err);
        notify('Las piezas 3D no se pudieron cargar: ' + err.message, 'error');
      }

      setCarColor(AppState.currentColor);
      await stage('Compilando shaders de la GPU...', 92);

      AppState.camera.position.set(3.6, 1.6, 4.0);
      AppState.controls.target.set(0, 0.7, 0);
      AppState.controls.update();

      const hood = AppState.meshes.find(m => m.userData.nameEs.includes('Cofre')) || AppState.meshes[0];
      if (hood) selectMesh(hood);

      // Pre-compila TODOS los shaders (tambien los de piezas internas: motor, vano, instalacion electrica, etc.)
      // haciendo visibles temporalmente los subsistemas durante el frame previo al cierre de la pantalla de carga,
      // asi al abrir el cofre, puertas o conducir no hay tirones por compilacion tardia de shaders en la GPU.
      const subgrupos = ['engine', 'bay', 'elec', 'under', 'interior', 'cabin', 'rear', 'hinges'];
      if (AppState.parts3d && AppState.parts3d.reg && AppState.parts3d.reg.systems) {
        for (const k of subgrupos) {
          const sys = AppState.parts3d.reg.systems[k];
          if (sys) sys.visible = true;
        }
      }
      try {
        await AppState.renderer.compileAsync(AppState.scene, AppState.camera);
        Visuals.renderFrame(AppState, 0.016);
        // OPTIMIZACION: pre-compila tambien la variante de los shaders CON NIEBLA y el mundo de conduccion (carretera, cielo,
        // trafico). Antes, al entrar a conducir, la niebla cambiaba los defines de TODOS los materiales y se recompilaba todo
        // de golpe (congelamiento de 1-3 s). Babylon guarda los efectos compilados, asi que el cambio posterior es instantaneo.
        const D = AppState.drive;
        if (D && D.world && D.world.root) {
          const fog0 = AppState.scene.fog, sky = D.sky && D.sky.group;
          D.world.root.visible = true; if (sky) sky.visible = true;
          AppState.scene.fog = new B3.Fog(0xbcd6ee, 60, 620);
          try { await AppState.renderer.compileAsync(AppState.scene, AppState.camera); Visuals.renderFrame(AppState, 0.016); }
          finally { AppState.scene.fog = fog0; D.world.root.visible = false; if (sky) sky.visible = false; }
          await AppState.renderer.compileAsync(AppState.scene, AppState.camera);
        }
      } catch (e) {
        console.warn('[carga] precompilado omitido', e);
      }
      if (AppState.parts3d && AppState.parts3d._cull) {
        AppState.parts3d._cullT = 1;
        AppState.parts3d._cull(1);
      }
      AppState.booting = false; lastFrameTime = performance.now(); if (AppState._bdLista) AppState._bdLista();
      progressBar.style.width = '100%';
      setTimeout(() => {
        loadingOverlay.style.opacity = '0';
        setTimeout(() => loadingOverlay.style.display = 'none', 400);
      }, 120);
    },
    function (fraccion) { progressBar.style.width = Math.round(fraccion * 60) + '%'; },   // fraccion 0..1 (Tools.LoadFile de Babylon)
    function (error) {
      console.error('Error cargando modelo GLB:', error);
    }
  );
}

// attachToPivot eliminada: el attach() correcto se hace en loadModel via B3.attach()
// para preservar el transform mundial de cada malla.

function applyExplosion(ratio) {
  AppState.explosionRatio = ratio;
  const percentText = Math.round(ratio * 100) + '%';
  document.getElementById('master-slider').value = Math.round(ratio * 100);
  document.getElementById('master-slider-val').textContent = percentText;
  const bottomSlider = document.getElementById('bottom-slider');
  if (bottomSlider) bottomSlider.value = Math.round(ratio * 100);

  AppState.meshes.forEach((mesh) => {
    const isGroupActive = AppState.groupFilters[mesh.userData.group] !== false;
    const factor = isGroupActive ? ratio : 0;
    // Usar basePosInPivot si la malla fue adjuntada a un pivote, si no usar basePos
    const base = mesh.userData.basePosInPivot ?? mesh.userData.basePos;
    mesh.position.copy(base).addScaledVector(mesh.userData.explodeVector, factor);
    if (factor > 0.001) keepAboveFloor(mesh);   // ninguna pieza despiezada se hunde bajo el piso (protecciones de los bajos, aleron...)
  });
}

// Corrige el despiece: si el vector de explosion mete la pieza bajo el piso (y=0), la deja apoyada sobre el piso
const _fbBox = new B3.Vector3(), _fbW0 = new B3.Vector3(), _fbW1 = new B3.Vector3();
function keepAboveFloor(mesh) {
  const g = mesh.geometry; if (!g || mesh.isInstancedMesh || mesh.isSkinnedMesh) return;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox; if (!b || b.isEmpty()) return;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld; let minY = Infinity;
  for (let i = 0; i < 8; i++) { _fbBox.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m); if (_fbBox.y < minY) minY = _fbBox.y; }
  if (minY >= -0.004) return;
  const dy = 0.0 - minY, par = mesh.parent; if (!par) { mesh.position.y += dy; return; }
  mesh.getWorldPosition(_fbW0); _fbW1.copy(_fbW0); _fbW1.y += dy;
  par.worldToLocal(_fbW0); par.worldToLocal(_fbW1); mesh.position.add(_fbW1.sub(_fbW0));
}

// Materiales de una malla (las piezas 3D pueden tener varios: material en arreglo)
function matsOf(mesh) {
  if (!mesh || !mesh.material) return [];
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function selectMesh(mesh) {
  // Quitar resaltado anterior (restaura el emisivo original: pantallas, tablero y lamparas lo usan)
  if (AppState.selectedMesh) {
    matsOf(AppState.selectedMesh).forEach((mat) => {
      if (!mat.emissive) return;
      if (mat.userData && mat.userData._selEmissive !== undefined) { mat.emissive.setHex(mat.userData._selEmissive); delete mat.userData._selEmissive; }
      else if (!AppState.selectedMesh.userData.parts3d) mat.emissive.setHex(0x000000);
    });
  }

  AppState.selectedMesh = mesh;

  if (mesh) {
    matsOf(mesh).forEach((mat) => {
      if (!mat.emissive) return;
      const cur = mat.emissive.getHex();
      if (mesh.userData.parts3d && (cur !== 0 || mat.emissiveMap)) return;   // no pisar emisivos propios (pantallas, indicadores)
      mat.userData = mat.userData || {};
      mat.userData._selEmissive = cur;   // ya no se pinta de amarillo al seleccionar: la pieza conserva su color real
    });
  }
}

function setCarColor(hexColor) {
  AppState.currentColor = hexColor;
  if (AppState.plataforma) AppState.plataforma.alColor(hexColor);   // Ruta STEAM, fase A
  AppState.carpaintMaterials.forEach((mat) => {
    mat.color.set(hexColor);
    mat.roughness = 0.22;
    mat.metalness = 0.25;
    mat.needsUpdate = true;
  });

  document.querySelectorAll('.swatch').forEach(sw => {
    if (sw.getAttribute('data-color').toLowerCase() === hexColor.toLowerCase()) {
      sw.classList.add('selected');
    } else {
      sw.classList.remove('selected');
    }
  });

  const cp = document.getElementById('color-picker');
  if (cp) cp.value = hexColor;
}

function setRenderMode(mode) {
  AppState.renderMode = mode;
  document.querySelectorAll('[data-render]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-render') === mode);
  });

  AppState.meshes.forEach((mesh) => {
    matsOf(mesh).forEach((mat) => {
      mat.userData = mat.userData || {};
      // las piezas 3D recuerdan su transparencia/opacidad original (pantallas, cristales, calaveras)
      if (mesh.userData.parts3d && mat.userData._rm === undefined) mat.userData._rm = { transparent: mat.transparent, opacity: mat.opacity };
      if (mode === 'wireframe') {
        mat.wireframe = true;
        mat.transparent = false;
        mat.opacity = 1.0;
      } else if (mode === 'xray') {
        mat.wireframe = false;
        mat.transparent = true;
        mat.opacity = 0.35;
      } else {
        mat.wireframe = false;
        if (mesh.userData.parts3d && mat.userData._rm) { mat.transparent = mat.userData._rm.transparent; mat.opacity = mat.userData._rm.opacity; }
        else { mat.transparent = mesh.userData.keepTransparent === true; mat.opacity = 1.0; if (!mat.transparent) mat.depthWrite = true; }
      }
      mat.needsUpdate = true;
    });
  });
}
AppState.setRenderMode = setRenderMode; window.setRenderMode = setRenderMode;

function setCameraPreset(preset) {
  const c = AppState.camera;
  const t = AppState.controls.target;
  t.set(0, 0.7, 0);

  if (preset === 'hero') c.position.set(3.6, 1.6, 4.0);
  else if (preset === 'front') c.position.set(0, 1.1, 4.4); // Vista frontal mirando al cofre y parrilla (+Z)
  else if (preset === 'side') c.position.set(4.6, 1.0, 0);   // Vista de perfil lateral
  else if (preset === 'rear') c.position.set(0, 1.2, -4.4);  // Vista trasera mirando a cajuela y escapes (-Z)
  else if (preset === 'interior') { 
    c.position.set(0.37, 1.02, 0.10); 
    t.set(0.37, 0.85, 1.10); // Vista interior desde asiento del piloto mirando al tablero y parabrisas
  }
  else if (preset === 'wheels') { 
    c.position.set(1.9, 0.5, 1.4); 
    t.set(0.85, 0.35, 1.4); 
  }
  AppState.controls.update();
}

function onPointerMove(event) {
  const container = document.getElementById('canvas-container');
  const rect = container.getBoundingClientRect();
  AppState.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  AppState.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

// El Raycaster de r128 ignora `visible`: se filtra a mano (pieza y todos sus padres)
function isVisibleDeep(o) {
  for (let p = o; p; p = p.parent) if (p.visible === false) return false;
  return true;
}

function onCanvasClick(event) {
  if (AppState.parts3d && AppState.parts3d.consumeClick()) return;   // el clic ya lo uso un control del interior
  AppState.raycaster.setFromCamera(AppState.mouse, AppState.camera);
  const intersects = AppState.raycaster.intersectObjects(AppState.meshes.filter(isVisibleDeep), false);
  if (intersects.length > 0) {
    const clicked = intersects[0].object;
    selectMesh(clicked);
    if (clicked.userData && clicked.userData.parts3d) return;   // piezas 3D: solo seleccion (doble clic desmonta; ver camaro_assembly3d.mjs)

    // Activacion directa por clic en modelo 3D
    const nm = (clicked.name || '').toLowerCase();
    if (nm.includes('door_l')) {
      AppState.body.doorHandle('L');
      const btn = document.getElementById('btn-door-l');
      if (btn) btn.classList.toggle('active', AppState.body.doors.L.target > 0.01);
    } else if (nm.includes('door_r')) {
      AppState.body.doorHandle('R');
      const btn = document.getElementById('btn-door-r');
      if (btn) btn.classList.toggle('active', AppState.body.doors.R.target > 0.01);
    } else if (nm.includes('hood')) {
      AppState.body.hoodRelease();
      const btn = document.getElementById('btn-hood');
      if (btn) btn.classList.toggle('active', AppState.body.hood.target > 0.01);
    } else if (nm.includes('trunk')) {
      AppState.body.trunkRelease();
      const btn = document.getElementById('btn-trunk');
      if (btn) btn.classList.toggle('active', AppState.body.trunk.target > 0.01);
    }
  }
}

function onWindowResize() {
  const container = document.getElementById('canvas-container');
  const width = container.clientWidth;
  const height = container.clientHeight;
  AppState.camera.aspect = width / height;
  AppState.camera.updateProjectionMatrix();
  Visuals.resizeVisuals(); // renderer + composer
}

// Rendimiento: el tablero se actualizaba escribiendo ~30 textos en el DOM en CADA cuadro aunque no cambiaran
// (cada escritura obliga al navegador a recalcular estilos = micro-tirones). Ahora se guarda el elemento y el ultimo
// valor escrito: solo se toca el DOM cuando el numero de verdad cambia.
const _txtEl = new Map(), _txtVal = new Map();
function setText(id, val) {
  let el = _txtEl.get(id);
  if (el === undefined) { el = document.getElementById(id); _txtEl.set(id, el); }
  if (!el) return;
  const v = String(val); if (_txtVal.get(id) === v) return;
  _txtVal.set(id, v); el.textContent = v;
}

// Bucle principal de renderizado y simulacion fisica
let lastFrameTime = performance.now();
const SIN_TOPE = (() => { try { return /[?&]sintope\b/.test(location.search); } catch (e) { return false; } })();
// Red de seguridad del bucle: si una etapa lanza una excepcion (p. ej. al cambiar de marcha tras un choque) se registra UNA vez
// y el resto del cuadro (incluido el dibujo) sigue: la imagen nunca se congela por un error aislado.
const _errVisto = new Set();
function etapa(nombre, fn) {
  const t0 = performance.now();
  try { fn(); } catch (e) {
    const k = nombre + ':' + (e && e.message);
    if (!_errVisto.has(k)) { _errVisto.add(k); console.error('[bucle] error en "' + nombre + '" (el simulador sigue funcionando):', e); }
    AppState.erroresBucle = (AppState.erroresBucle || 0) + 1;
  }
  const T = AppState.tiempos || (AppState.tiempos = {}), ms = performance.now() - t0;   // tiempo por etapa (media movil) para la telemetria
  T[nombre] = T[nombre] === undefined ? ms : T[nombre] * 0.9 + ms * 0.1;
}

function animate() {
  requestAnimationFrame(animate);
  if (AppState.booting) return;   // todavia cargando: no simular ni dibujar a medias
  if (document.hidden) { lastFrameTime = performance.now(); AppState.pausadoOculto = true; return; }   // pestana oculta: ni fisica ni dibujo (ahorra CPU/GPU/bateria)
  AppState.pausadoOculto = false;

  const now = performance.now();
  // v7.4.1 tope de cuadros: en monitores de 120/144 Hz se simulaba y dibujaba 144 veces por segundo (2.4x GPU/CPU/bateria).
  // Con 14 ms minimo entre cuadros queda en 60-72 FPS; la fisica usa el tiempo real transcurrido, asi que no cambia. ?sintope lo quita.
  // OPTIMIZACION: antes el tope era 14 ms fijos; en monitores de 75 Hz (13.3 ms) se saltaba UN CUADRO SI Y OTRO NO (37 FPS) y en
  // 60 Hz cualquier jitter del navegador provocaba cuadros perdidos. Ahora solo se omite un cuadro si llega con menos de 12 ms
  // (pantallas de 120/144 Hz): a 60 y 75 Hz se dibujan todos.
  if (!SIN_TOPE && now - lastFrameTime < 12) return;
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;
  AppState.clockT += dt;
  const inDrive = !!(AppState.drive && AppState.drive.active);

  // Actualizacion de fisica y subsistemas (cada etapa aislada: un error en una no detiene a las demas ni el dibujo)
  if (AppState.vehicle && AppState.body && AppState.cluster) {
    etapa('prueba', () => runActiveTest(dt));
    if (AppState.drive) etapa('conduccion.pre', () => AppState.drive.preStep(dt));        // teclado/gamepad, llave, gasolina/octanaje, ponchaduras, rivales
    if (AppState.engineAssembly) etapa('motor', () => AppState.engineAssembly.apply(dt)); // Motor LTG y efectos de piezas faltantes

    // Paso de carroceria, clima y daño. Entradas efectivas: crucero, pedales o volante desmontados, direccion perdida
    const P3 = AppState.parts3d;
    let inp = AppState.inputs;
    etapa('entradas', () => { inp = P3 ? P3.filterInputs(AppState.inputs, dt) : AppState.inputs; });
    etapa('carroceria', () => AppState.body.update(dt, inp));
    if (AppState.damage) etapa('dano', () => AppState.damage.update(dt));
    etapa('fisica', () => AppState.vehicle.step(dt, inp));                                // dinamica longitudinal/lateral

    etapa('tablero', () => {
      const hud = AppState.cluster.update(dt, inp); if (P3) P3.setHud(hud);
      // Los numeros del tablero en HTML se refrescan ~12 veces por segundo (el ojo no lee mas rapido) en vez de 60:
      // menos trabajo de estilos/maquetado del navegador en cada cuadro. La fisica y el tablero 3D siguen a 60 Hz.
      AppState._hudT = (AppState._hudT || 0) + dt; if (AppState._hudT >= 0.08) { AppState._hudT = 0; updateClusterHUD(hud); }
    });
    etapa('bisagras', applyBodyPosesTo3D);                                                // poses cinematicas
    if (AppState.drive) etapa('conduccion.post', () => AppState.drive.postStep(dt));      // mundo, humo/huellas, choques, HUD y sonido
    if (P3) etapa('piezas3d', () => P3.update(dt));                                       // ruedas, bajos, motor, bisagras e interior
    if (!inDrive) {
      if (AppState.taller) etapa('juego', () => AppState.taller.update(dt));                // herramientas 3D y marcador de la guia
      if (AppState.juegoBloques) etapa('bloques', () => AppState.juegoBloques.update(dt));  // juego «Arma tu Camaro desde cero»
    }
    if (AppState.tallerEscena) AppState.tallerEscena.update();                             // el taller se oculta en modo conduccion
    etapa('luces', () => { updateSceneLights(AppState.body.lights); Visuals.updateVisuals(AppState, AppState.body.lights, dt); });
  }

  // Animacion de despiece
  if (AppState.isAnimating) {
    let r = AppState.explosionRatio + 0.007 * AppState.animationDirection;
    if (r >= 1.0) { r = 1.0; AppState.animationDirection = -1; }
    else if (r <= 0.0) { r = 0.0; AppState.animationDirection = 1; }
    applyExplosion(r);
  }

  etapa('camara', () => {
    AppState.controls.update();
    if (AppState.drive) AppState.drive.applyCamera(dt);
    if (!inDrive && AppState.tallerEscena) AppState.tallerEscena.confinarCamara(AppState.camera, AppState.controls.target, AppState.controls);
    if (AppState.cine) AppState.cine.update(dt);   // v7.6.2: si esta activo, la toma cinematografica manda sobre la camara
  });
  //   // POV: persecucion, capo, primera persona, TV, cenital...

  // Contador de FPS
  AppState.fpsCounter.frames++;
  if (now - AppState.fpsCounter.lastTime >= 1000) {
    AppState.fpsCounter.fps = Math.round((AppState.fpsCounter.frames * 1000) / (now - AppState.fpsCounter.lastTime));
    document.getElementById('stat-fps').textContent = AppState.fpsCounter.fps;
    AppState.fpsCounter.frames = 0;
    AppState.fpsCounter.lastTime = now;
  }

  // El mapa de sombras se re-dibuja cada 3 cuadros (la sombra de piso no necesita 60 Hz) -> menos draw calls en el despiece
  // Con el carro quieto la sombra casi no cambia: se refresca cada 20 cuadros (la pasada de sombras es la mas cara del cuadro).
  // En el estudio (sin modo conduccion) el auto NO se traslada aunque el motor en ralenti lo haga "arrastrarse" a ~0.2 m/s
  // (solo giran las ruedas): antes eso contaba como "en movimiento" y la sombra se redibujaba cada 3 cuadros en vez de cada 20.
  const enEstudio = !(AppState.drive && AppState.drive.active);
  const quieto = !AppState.isAnimating && AppState.vehicle && (enEstudio || (Math.abs(AppState.vehicle.s.vx) < 0.2 && Math.abs(AppState.vehicle.s.vy) < 0.2));
  const cadaSombra = quieto ? 20 : (Visuals.getVisualState().quality === 'low' ? 4 : 3);
  AppState._shadowTick = ((AppState._shadowTick || 0) + 1) % cadaSombra;
  AppState.renderer.shadowMap.autoUpdate = false;
  // Si en el cuadro anterior NADA se movio ni cambio de visibilidad, la sombra del piso es identica: no se vuelve a dibujar
  // (antes, con el carro quieto, se redibujaba cada 20 cuadros = un pequeño tiron periodico). Tras el ultimo movimiento se
  // hace una pasada final para que la sombra quede exacta.
  const movio = (AppState.renderer.perf && AppState.renderer.perf.moved) > 0;
  if (movio) AppState._sombraPend = true;
  const tocaSombra = AppState._shadowTick === 0 || (!!AppState.isAnimating && AppState._shadowTick % 2 === 0);
  AppState.renderer.shadowMap.needsUpdate = (tocaSombra && AppState._sombraPend !== false) || AppState.explosionRatio !== AppState._shadowRatio;
  if (AppState.renderer.shadowMap.needsUpdate) AppState._sombraPend = movio;
  AppState._shadowRatio = AppState.explosionRatio;
  etapa('dibujo', () => Visuals.renderFrame(AppState, dt)); // bloom + ACES + sRGB (o render directo en calidad BAJA)
}

// Eje de la columna de direccion (inclinada ~22 grados respecto al eje Z): es SIEMPRE el mismo
// vector, asi que se calcula una sola vez aqui en vez de crear un B3.Vector3 nuevo cada cuadro
// dentro de applyBodyPosesTo3D() (se llama 60 veces por segundo mientras el simulador corre).
const _EJE_COLUMNA_DIRECCION = (() => {
  const colAngle = B3.MathUtils.degToRad(22);
  return new B3.Vector3(0, Math.sin(colAngle), -Math.cos(colAngle)).normalize();
})();

// Aplica los angulos de puertas, cofre, cajuela y volante al modelo 3D
// Los grupos de pivote fueron creados con attach() en loadModel, por lo que rotar
// el grupo mueve todas las mallas hijas preservando su posicion relativa al pivote.
function applyBodyPosesTo3D() {
  const p = AppState.body.pose();

  // Puerta Izquierda (Piloto, +X): Hinge Y negativo abre hacia afuera
  if (AppState.doorLGroup) AppState.doorLGroup.rotation.y = -p.doorL;

  // Puerta Derecha (Copiloto, -X): Hinge Y positivo abre hacia afuera
  if (AppState.doorRGroup) AppState.doorRGroup.rotation.y = p.doorR;

  // Cofre de Motor (+Z): rotacion X negativa eleva el frente hacia arriba
  if (AppState.hoodGroup) AppState.hoodGroup.rotation.x = -p.hood;

  // Tapa de Cajuela (-Z): rotacion X positiva eleva la parte trasera hacia arriba
  if (AppState.trunkGroup) AppState.trunkGroup.rotation.x = p.trunk;

  // Volante: columna inclinada ~22 grados respecto al eje Z; rotar alrededor del eje de columna
  if (AppState.steeringGroup) {
    const rad = B3.MathUtils.degToRad(p.steeringWheel_deg);
    AppState.steeringGroup.setRotationFromAxisAngle(_EJE_COLUMNA_DIRECCION, rad);
  }

  // Direccion de ruedas delanteras con angulo de carretera real
  if (AppState.vehicle) {
    const steerAngle = AppState.vehicle.s.delta;
    if (AppState.wheelFLGroup) AppState.wheelFLGroup.rotation.y = steerAngle;
    if (AppState.wheelFRGroup) AppState.wheelFRGroup.rotation.y = steerAngle;
  }

  // Ventanillas: el cristal lateral baja en la direccion local Y del mesh
  // w.pos = 0 cerrado, 1 completamente abierto (baja ~32 cm)
  const dropL = -0.32 * p.windowL;
  const dropR = -0.32 * p.windowR;
  AppState.windowLMeshes.forEach(mesh => {
    const baseY = (mesh.userData.basePosInPivot ?? mesh.userData.basePos).y;
    // Determinar si es ventana L o R por el nombre del nodo
    const side = mesh.name.toLowerCase().includes('door_r') ? dropR : dropL;
    mesh.position.y = baseY + side;
  });
}

// Control de iluminacion dinamica
// Intensidades calibradas para ToneMapping ACES con exposicion 1.0.
// Todas las luces usan decay=2 (ley cuadratica inversa real) fijado al crearse.
function updateSceneLights(lights) {
  if (AppState.lampsActive) return;   // el sistema de faros 3D (camaro_lamps_3d.mjs) maneja SpotLights, patron de piso y emisivos
  const HL = AppState.headlightL, HR = AppState.headlightR;
  if (HL && HR) {
    if (lights.highBeam) {
      // Altas: 3200 lm equivalentes, angulo mas abierto en camara
      HL.intensity = HR.intensity = 3.8;
      HL.distance = HR.distance = 40;
      HL.angle = HR.angle = Math.PI / 9;
    } else if (lights.lowBeam) {
      // Bajas: 1400 lm, haz recortado
      HL.intensity = HR.intensity = 1.8;
      HL.distance = HR.distance = 28;
      HL.angle = HR.angle = Math.PI / 13;
    } else if (lights.drl) {
      // DRL: LEDs de posicion, 50 lm
      HL.intensity = HR.intensity = 0.5;
      HL.distance = HR.distance = 10;
      HL.angle = HR.angle = Math.PI / 11;
    } else {
      HL.intensity = HR.intensity = 0;
    }
  }

  const TL = AppState.taillightL, TR = AppState.taillightR;
  if (TL && TR) {
    const brk = lights.brake;
    const park = lights.parking || lights.lowBeam;

    // Colores reales: posicion rojo oscuro 625 nm, freno rojo brillante 620 nm
    if (brk) {
      TL.intensity = TR.intensity = 2.2;
      TL.color.setHex(0xcc1a1a);
      TR.color.setHex(0xcc1a1a);
    } else if (park) {
      TL.intensity = TR.intensity = 0.6;
      TL.color.setHex(0x881010);
      TR.color.setHex(0x881010);
    } else {
      TL.intensity = TR.intensity = 0;
    }

    // Material emisivo de calaveras (nivel de brillo proporcional a la luz)
    if (AppState.rearEmissiveMaterial) {
      const emH = brk ? 0xdd1111 : (park ? 0x660808 : 0x000000);
      AppState.rearEmissiveMaterial.emissive.setHex(emH);
      AppState.rearEmissiveMaterial.emissiveIntensity = brk ? 2.0 : (park ? 0.8 : 0);
      AppState.rearEmissiveMaterial.needsUpdate = false; // emissive no requiere needsUpdate
    }

    if (AppState.thirdLightMaterial) {
      AppState.thirdLightMaterial.emissive.setHex(brk ? 0xcc1111 : 0x000000);
      AppState.thirdLightMaterial.emissiveIntensity = brk ? 1.8 : 0;
    }
  }

  if (AppState.reverseLight) {
    AppState.reverseLight.intensity = lights.reverse ? 1.8 : 0;
  }

  if (AppState.turnLightL && AppState.turnLightR) {
    // Ambar SAE: intensidad moderada para no saturar
    AppState.turnLightL.intensity = lights.turnL ? 1.6 : 0;
    AppState.turnLightR.intensity = lights.turnR ? 1.6 : 0;
  }
}

// Actualizacion completa de la pantalla DIC y Cluster
function updateClusterHUD(hud) {
  // Velocimetro con sesgo legal (+3%)
  setText('cluster-speed', Math.round(hud.speed));
  setText('cluster-unit', hud.speedUnit.toUpperCase());
  setText('cluster-true-spd', hud.trueSpeed_kmh.toFixed(1));

  // Odometro, autonomia y consumo
  setText('cluster-odo', hud.odo_km.toFixed(1));
  setText('cluster-range', Number.isFinite(hud.range_km) ? Math.round(hud.range_km) : '--');
  setText('cluster-inst-fuel', `${hud.instFuel.value.toFixed(1)} ${hud.instFuel.unit}`);

  // Banner de alerta del DIC (Manual 2017)
  const dicBanner = document.getElementById('dic-banner');
  const dicTxt = hud.messages.length > 0 ? hud.messages[0] : 'SISTEMAS OPERATIVOS NOMINALES';
  if (dicBanner && dicBanner._ultimo !== dicTxt) {
    dicBanner._ultimo = dicTxt;
    if (hud.messages.length > 0) {
      dicBanner.textContent = hud.messages[0];
      dicBanner.classList.remove('nominal');
    } else {
      dicBanner.textContent = 'SISTEMAS OPERATIVOS NOMINALES';
      dicBanner.classList.add('nominal');
    }
  }

  // Luces testigo del cluster
  setLampState('lamp-check-engine', hud.lamps.find(l => l.id === 'check_engine')?.on, 'lamp-amber');
  setLampState('lamp-oil', hud.lamps.find(l => l.id === 'engine_oil_pressure')?.on, 'lamp-red');
  setLampState('lamp-battery', hud.lamps.find(l => l.id === 'battery')?.on, 'lamp-red');
  setLampState('lamp-brake', hud.lamps.find(l => l.id === 'brake')?.on, 'lamp-red');
  setLampState('lamp-stabilitrak', hud.lamps.find(l => l.id === 'stabilitrak')?.on, 'lamp-amber');
  setLampState('lamp-door', (hud.lamps.find(l => l.id === 'door_ajar')?.on || hud.lamps.find(l => l.id === 'hood_ajar')?.on || hud.lamps.find(l => l.id === 'trunk_ajar')?.on), 'lamp-red');
  setLampState('lamp-high-beam', hud.lamps.find(l => l.id === 'high_beam')?.on, 'lamp-blue');
  setLampState('lamp-turn', (hud.lamps.find(l => l.id === 'turn_left')?.on || hud.lamps.find(l => l.id === 'turn_right')?.on), 'lamp-green');

  // Relojes de telemetria
  setText('tel-rpm', Math.round(hud.rpm));
  setText('tel-gear', hud.gear);
  setText('tel-boost', hud.boost_kPa.toFixed(1));
  setText('tel-coolant', hud.coolantC.toFixed(1));
  setText('tel-oil-press', Math.round(hud.oilPressure_kPa));
  setText('tel-oil-life', Math.round(hud.oilLife_pct));
  setText('tel-voltage', hud.voltage.toFixed(1));

  // Torque, potencia y combustible
  const telem = AppState.vehicle.telemetry();
  if (AppState.db) AppState.db.muestra(telem);       // PostgreSQL: 1 muestra/s, lotes cada 10 s
  if (AppState.plataforma) { const ahoraP = performance.now(); AppState.plataforma.update(Math.min(0.1, (ahoraP - (AppState._tPlat || ahoraP)) / 1000), telem); AppState._tPlat = ahoraP; }   // fisica extendida en vivo
  setText('tel-torque', Math.round(telem.torque_Nm));
  setText('tel-fuel', hud.fuelLiters.toFixed(1));
  setText('tel-fuel-pct', Math.round(hud.fuelFrac * 100) + '%');

  // Monitoreo 4 ruedas Pacejka
  setText('tel-fz-fl', Math.round(telem.Fz_N[0]));
  setText('tel-fz-fr', Math.round(telem.Fz_N[1]));
  setText('tel-fz-rl', Math.round(telem.Fz_N[2]));
  setText('tel-fz-rr', Math.round(telem.Fz_N[3]));

  setText('tel-tpms-fl', Math.round(telem.tirePressure_kPa[0]));
  setText('tel-tpms-fr', Math.round(telem.tirePressure_kPa[1]));
  setText('tel-tpms-rl', Math.round(telem.tirePressure_kPa[2]));
  setText('tel-tpms-rr', Math.round(telem.tirePressure_kPa[3]));

  // Clima y habitaculo
  setText('hvac-cabin-temp', hud.cabinC.toFixed(1) + ' °C');
  setText('hvac-power-load', Math.round(AppState.body.hvac.mechanicalLoad_W) + ' W');

  // Reloj digital en DIC
  const d = new Date();
  const hrs = d.getHours().toString().padStart(2, '0');
  const mins = d.getMinutes().toString().padStart(2, '0');
  setText('dic-clock', `${hrs}:${mins}`);
}

const _lampEstado = new Map();
function setLampState(id, on, colorClass) {
  const k = on ? colorClass : '';
  if (_lampEstado.get(id) === k) return;   // sin cambio: no se toca el DOM
  _lampEstado.set(id, k);
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('lamp-red', 'lamp-amber', 'lamp-blue', 'lamp-green');
  if (on) {
    el.classList.add(colorClass);
  }
}

// Banco de Desarme del Motor GM Ecotec LTG 2.0L Turbo (36 Piezas Reales)
let engineFilter = 'all';
function renderEngineWorkbench(filterGroup = 'all') {
  engineFilter = filterGroup;
  const container = document.getElementById('engine-parts-container');
  if (!container) return;

  container.innerHTML = '';
  const asm = AppState.engineAssembly;

  const parts = LTG.LTG_PARTS.filter(p => filterGroup === 'all' || p.group === filterGroup);

  parts.forEach(part => {
    const isRemoved = asm.removed.has(part.id);
    const canRem = asm.canRemove(part.id);
    const blockers = asm.blockers(part.id);

    const card = document.createElement('article');
    card.className = `engine-part-card ${isRemoved ? 'removed' : ''}`;

    let fastDesc = '';
    if (part.fasteners && part.fasteners.length) {
      fastDesc = part.fasteners.map(f => `${f.count}x ${f.size}`).join(', ');
    }

    card.innerHTML = `
      <section class="engine-part-info">
        <h4 class="engine-part-name">${part.name}</h4>
        <p class="engine-part-sub">
          <span>${part.group.toUpperCase()}</span> |
          <span>${part.mass.toFixed(1)} kg</span>
          ${fastDesc ? ` | <span>${fastDesc}</span>` : ''}
        </p>
      </section>
      <p>
        <button class="btn btn-sm ${isRemoved ? 'btn-success' : (canRem ? 'btn-danger' : '')}"
                data-action="${isRemoved ? 'install' : 'remove'}"
                data-part-id="${part.id}">
          ${isRemoved ? 'Instalar' : 'Desmontar'}
        </button>
      </p>
    `;

    const btn = card.querySelector('button');
    btn.addEventListener('click', () => {
      if (isRemoved) {
        const res = asm.install(part.id);
        if (!res.ok) {
          notify(`No se puede instalar ${part.name}: ${res.reason}`, 'warn');
        }
      } else {
        if (!canRem) {
          const blockerNames = blockers.map(b => asm.byId[b]?.name || b).join(', ');
          notify(`Bloqueo mecanico: Para retirar [${part.name}] primero debes desmontar: ${blockerNames}`, 'warn');
          return;
        }
        asm.remove(part.id);
      }
      updateEngineWorkbenchStats();
      renderEngineWorkbench(filterGroup);
    });

    container.appendChild(card);
  });

  updateEngineWorkbenchStats();
}

function updateEngineWorkbenchStats() {
  if (!AppState.engineAssembly) return;
  const asm = AppState.engineAssembly;
  const eff = asm.effects();

  setText('engine-assembled-mass', asm.mass_kg().toFixed(1));
  setText('engine-removed-count', asm.removed.size);

  const badge = document.getElementById('motor-status-badge');
  if (badge) {
    if (!eff.canRun) {
      badge.textContent = 'FUERA DE SERVICIO (NO ARRANCA)';
      badge.style.color = 'var(--accent-red)';
    } else if (eff.torqueFactor < 0.9) {
      badge.textContent = 'POTENCIA REDUCIDA (LIMP MODE)';
      badge.style.color = 'var(--accent-orange)';
    } else {
      badge.textContent = '100% OPERATIVO';
      badge.style.color = 'var(--accent-green)';
    }
  }
}

// Modelo de Dano, Choque y Deformacion de Malla
function triggerCrashImpact(speedKmh) {
  if (!AppState.damage) return;

  const speedMs = speedKmh / 3.6;
  const res = AppState.damage.collide('front', speedMs);
  if (res.suppressed) { notify('Choque deshabilitado en modo taller / vista explosionada: cierra la explosion para simular impactos', 'warn'); return; }

  setText('crash-energy', (res.Ek_J / 1000).toFixed(1) + ' kJ');
  setText('crash-depth', (res.depth_m * 100).toFixed(1) + ' cm');
  setText('crash-g', res.peakDecel_g.toFixed(1) + ' g');

  // Deformar los vertices de las mallas frontales usando deformPositions
  let totalMoved = 0;
  AppState.deformableMeshes.forEach(mesh => {
    const geo = mesh.geometry;
    if (geo && geo.attributes.position) {
      const posArr = geo.attributes.position.array;
      // En las mallas de este modelo GLB, los vertices locales tienen:
      // X = lateral, Y = longitudinal (frente = -2.30 m), Z = vertical (altura = 0.55 m)
      // La direccion del impacto frontal empuja hacia adentro de la carroceria (+Y)
      const moved = Body.deformPositions(
        posArr,
        [0.0, -2.25, 0.55],
        [0.0, 1.0, 0.0],
        res.depth_m * 0.75,
        1.1,
        123
      );
      totalMoved += moved;
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    }
  });

  setText('crash-verts-moved', totalMoved);

  // Vidrios: Parabrisas y laterales
  const wsState = AppState.damage.glass.windshield;
  const elWs = document.getElementById('crash-windshield');
  if (elWs) {
    if (wsState === 'shattered') {
      elWs.textContent = 'DESTROZADO';
      elWs.style.color = 'var(--accent-red)';
    } else if (wsState === 'cracked') {
      elWs.textContent = 'AGRIETADO (LAMINADO)';
      elWs.style.color = 'var(--accent-orange)';
    } else {
      elWs.textContent = 'INTACTO';
      elWs.style.color = 'var(--accent-green)';
    }
  }

  // Cristales: laminado (grietas radiales procedurales) y templado (fragmentacion wireframe)
  Visuals.applyGlassDamage(AppState, AppState.damage.glass);
}

function repairVehicleBody() {
  if (!AppState.damage) return;

  // Restaurar posiciones originales de los vertices
  AppState.deformableMeshes.forEach(mesh => {
    const geo = mesh.geometry;
    if (geo && geo.userData && geo.userData.originalPositions) {
      const posArr = geo.attributes.position.array;
      posArr.set(geo.userData.originalPositions);
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    }
  });

  // Restaurar cristales y modelo de daño
  AppState.damage = new Body.DamageModel(AppState.vehicle, AppState.body);
  AppState.cluster.damage = AppState.damage;

  Visuals.resetGlass(AppState);

  setText('crash-energy', '0.0 kJ');
  setText('crash-depth', '0.0 cm');
  setText('crash-g', '0.0 g');
  setText('crash-verts-moved', '0');
  setText('crash-windshield', 'INTACTO');
  document.getElementById('crash-windshield').style.color = 'var(--accent-green)';
  setText('crash-windows', 'INTACTAS');
  document.getElementById('crash-windows').style.color = 'var(--accent-green)';
}

// Distribucion de Carga y Pasajeros
function updatePayloadDistribution() {
  if (!AppState.vehicle) return;

  const loads = [];
  if (document.getElementById('load-driver')?.checked) loads.push({ slot: 'driver', kg: 80 });
  if (document.getElementById('load-passenger')?.checked) loads.push({ slot: 'passenger', kg: 70 });
  if (document.getElementById('load-rear')?.checked) loads.push({ slot: 'rearSeat', kg: 140 });
  if (document.getElementById('load-trunk')?.checked) loads.push({ slot: 'trunk', kg: 60 });

  const res = Body.applyLoads(AppState.vehicle, loads);

  setText('stat-mass', Math.round(res.totalMass).toLocaleString());
  setText('load-front-frac', (res.frontFraction * 100).toFixed(1) + '%');
  setText('load-cg-h', res.cgHeight.toFixed(2) + ' m');
}

// Pruebas dinamicas automatizadas
function startTest0to100() {
  initPhysicsAndSubsystems(AppState.vehicle.engine.key, 'summer20', 1.0);
  AppState.activeTest = 'accel';
  AppState.testState = { startTime: null, t60: null, t100: null, qTime: null, qVel: null };
  AppState.inputs.throttle = 1.0;
  AppState.inputs.brake = 0.0;
  AppState.inputs.gear = 'D';

  const resBox = document.getElementById('test-results');
  resBox.innerHTML = 'Ejecutando aceleracion 0-100 km/h y 1/4 milla...<br>Acelerador a fondo (WOT)...';
}

function startTestBraking() {
  initPhysicsAndSubsystems(AppState.vehicle.engine.key, 'summer20', AppState.vehicle.env.surfaceMu);
  const v0 = 100 / 3.6;
  AppState.vehicle.s.vx = v0;
  for (let i = 0; i < 4; i++) AppState.vehicle.s.w[i] = v0 / AppState.vehicle.tires[i].R;

  AppState.activeTest = 'brake';
  AppState.testState = { startX: AppState.vehicle.s.X, startTime: performance.now() };
  AppState.inputs.throttle = 0.0;
  AppState.inputs.brake = 1.0;
  AppState.inputs.gear = 'N';

  const resBox = document.getElementById('test-results');
  resBox.innerHTML = 'Ejecutando frenado 100 -> 0 km/h a fondo...<br>Monitoreando ABS y distancia...';
}

function runActiveTest(dt) {
  if (!AppState.activeTest) return;

  const v = AppState.vehicle;
  const sp = v.s.vx * 3.6;
  const resBox = document.getElementById('test-results');

  if (AppState.activeTest === 'accel') {
    const s = AppState.testState;
    if (!s.t60 && sp >= 96.56) s.t60 = v.s.t;
    if (!s.t100 && sp >= 100.0) s.t100 = v.s.t;
    if (!s.qTime && v.s.X >= 402.3) {
      s.qTime = v.s.t;
      s.qVel = sp;
      AppState.activeTest = null;
      AppState.inputs.throttle = 0.0;
      AppState.inputs.brake = 0.3;
      resBox.innerHTML = `RESULTADOS ACELERACION:<br>
0-100 km/h: <strong>${s.t100 ? s.t100.toFixed(2) : '-'} s</strong><br>
0-60 mph: <strong>${s.t60 ? s.t60.toFixed(2) : '-'} s</strong><br>
1/4 milla: <strong>${s.qTime ? s.qTime.toFixed(2) : '-'} s</strong> @ ${s.qVel ? s.qVel.toFixed(1) : '-'} km/h`;
    } else {
      resBox.innerHTML = `Acelerando: ${sp.toFixed(1)} km/h | Distancia: ${v.s.X.toFixed(0)} m | Tiempo: ${v.s.t.toFixed(2)} s`;
    }
  } else if (AppState.activeTest === 'brake') {
    const s = AppState.testState;
    if (v.s.vx <= 0.05) {
      const dist = v.s.X - s.startX;
      const elapsed = (performance.now() - s.startTime) / 1000;
      AppState.activeTest = null;
      AppState.inputs.brake = 0.0;
      resBox.innerHTML = `RESULTADOS FRENADO 100-0:<br>
Distancia: <strong>${dist.toFixed(2)} m</strong><br>
Tiempo: <strong>${elapsed.toFixed(2)} s</strong><br>
Superficie mu: ${v.env.surfaceMu.toFixed(2)} | ABS: ${v.absEnabled ? 'Activado' : 'Desactivado'}`;
    }
  }
}

// Simulacion de apriete de sujetador (Manual GM p.352)
function testFastenerTorque(actualTorque) {
  const st = Physics.ESTIMATES.wheelStud;
  const f = new Physics.Fastener({
    name: 'Tuerca de rueda M14x1.5',
    d_mm: st.d_mm,
    pitch_mm: st.pitch_mm,
    grade: st.grade,
    torque_Nm: Physics.MANUAL_DATA.wheelNutTorque_Nm
  });

  const res = f.install(actualTorque);
  const outBox = document.getElementById('fastener-output');
  outBox.innerHTML = `Tuerca M14x1.5 (Manual: 190 N*m)<br>
Torque aplicado: <strong>${actualTorque} N*m</strong><br>
Precarga generada: <strong>${(res.preload_N / 1000).toFixed(1)} kN</strong><br>
Relacion de carga: <strong>${(res.proofRatio * 100).toFixed(1)}%</strong><br>
Diagnostico: <strong style="color:${res.state === 'ok' ? '#2ea043' : '#da3633'}">${res.state.toUpperCase()}</strong>`;
}

// Inicializar y enlazar todos los eventos de la interfaz
// ── Medidor de FPS con detección de GPU ──────────────────────────────────────
function detectarGPU() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return 'desconocida';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return gl.getParameter(gl.RENDERER) || 'desconocida';
    return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || 'desconocida';
  } catch (e) { return 'desconocida'; }
}

function medirFPS10s() {
  const gpu = detectarGPU();
  const frames = [];
  let last = performance.now();
  let count = 0;
  const startT = last;
  const raf = () => {
    const now = performance.now();
    frames.push(now - last);
    last = now;
    count++;
    if (now - startT < 10000) { requestAnimationFrame(raf); return; }
    const fps = Math.round(1000 / (frames.reduce((a, b) => a + b, 0) / frames.length));
    const resultado = { gpu, fps, fecha: new Date().toISOString(), version: (typeof APP_VERSION !== 'undefined' ? APP_VERSION : '?') };
    try {
      const prev = JSON.parse(localStorage.getItem('cdc_fps_resultados') || '[]');
      prev.push(resultado);
      localStorage.setItem('cdc_fps_resultados', JSON.stringify(prev.slice(-20)));
    } catch (e) {}
    // Mostrar resultado en la UI
    const el = document.getElementById('fps-resultado');
    if (el) el.textContent = `${fps} FPS · ${gpu.slice(0, 60)}`;
  };
  requestAnimationFrame(raf);
}
// ─────────────────────────────────────────────────────────────────────────────

function boot() {
  initScene();

  // Pestañas
  document.querySelectorAll('.panel').forEach(panel => {
    const tabBtns = panel.querySelectorAll('.tab-btn');
    const tabContents = panel.querySelectorAll('.tab-content');
    if (!tabBtns.length) return;

    tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab');
        tabBtns.forEach(b => b.classList.remove('active'));
        tabContents.forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        const el = document.getElementById(target);
        if (el) el.classList.add('active');
      });
    });
  });

  // Botones de Carroceria (Puertas, Cofre, Cajuela)
  const btnDoorL = document.getElementById('btn-door-l');
  if (btnDoorL) {
    btnDoorL.addEventListener('click', () => {
      AppState.body.doorHandle('L');
      btnDoorL.classList.toggle('active', AppState.body.doors.L.target > 0.01);
    });
  }

  const btnDoorR = document.getElementById('btn-door-r');
  if (btnDoorR) {
    btnDoorR.addEventListener('click', () => {
      AppState.body.doorHandle('R');
      btnDoorR.classList.toggle('active', AppState.body.doors.R.target > 0.01);
    });
  }

  const btnHood = document.getElementById('btn-hood');
  if (btnHood) {
    btnHood.addEventListener('click', () => {
      AppState.body.hoodRelease();
      btnHood.classList.toggle('active', AppState.body.hood.target > 0.01);
    });
  }

  const btnTrunk = document.getElementById('btn-trunk');
  if (btnTrunk) {
    btnTrunk.addEventListener('click', () => {
      AppState.body.trunkRelease();
      btnTrunk.classList.toggle('active', AppState.body.trunk.target > 0.01);
    });
  }

  // Ventanillas
  const btnWinL = document.getElementById('btn-win-l');
  if (btnWinL) {
    btnWinL.addEventListener('click', () => {
      const cur = AppState.body.win.L.pos;
      AppState.body.windowCmd('L', cur > 0.5 ? 'up' : 'down');
      document.getElementById('lbl-win-l').textContent = cur > 0.5 ? 'Subida' : 'Bajada';
    });
  }

  const btnWinR = document.getElementById('btn-win-r');
  if (btnWinR) {
    btnWinR.addEventListener('click', () => {
      const cur = AppState.body.win.R.pos;
      AppState.body.windowCmd('R', cur > 0.5 ? 'up' : 'down');
      document.getElementById('lbl-win-r').textContent = cur > 0.5 ? 'Subida' : 'Bajada';
    });
  }

  // Selector de calidad grafica (BAJA / ALTA / ULTRA)
  const btnQuality = document.getElementById('btn-quality');
  if (btnQuality) btnQuality.addEventListener('click', () => Visuals.cycleQuality());

  // Controles de Luces
  const btnLightMode = document.getElementById('btn-light-mode');
  if (btnLightMode) {
    const modes = ['AUTO', 'ON', 'PARK', 'OFF'];
    let curModeIdx = 0;
    btnLightMode.addEventListener('click', () => {
      curModeIdx = (curModeIdx + 1) % modes.length;
      const m = modes[curModeIdx];
      AppState.body.sw.headlamp = m;
      btnLightMode.textContent = `Luces: ${m}`;
    });
  }

  const btnHighBeam = document.getElementById('btn-high-beam');
  if (btnHighBeam) {
    btnHighBeam.addEventListener('click', () => {
      AppState.body.sw.high = !AppState.body.sw.high;
      btnHighBeam.classList.toggle('active', AppState.body.sw.high);
    });
  }

  const btnHazard = document.getElementById('btn-hazard');
  if (btnHazard) {
    btnHazard.addEventListener('click', () => {
      AppState.body.sw.hazard = !AppState.body.sw.hazard;
      btnHazard.classList.toggle('active', AppState.body.sw.hazard);
    });
  }

  const btnTurnL = document.getElementById('btn-turn-l');
  if (btnTurnL) {
    btnTurnL.addEventListener('click', () => {
      AppState.body.sw.turn = AppState.body.sw.turn === -1 ? 0 : -1;
      btnTurnL.classList.toggle('active', AppState.body.sw.turn === -1);
      document.getElementById('btn-turn-r')?.classList.remove('active');
    });
  }

  const btnTurnR = document.getElementById('btn-turn-r');
  if (btnTurnR) {
    btnTurnR.addEventListener('click', () => {
      AppState.body.sw.turn = AppState.body.sw.turn === 1 ? 0 : 1;
      btnTurnR.classList.toggle('active', AppState.body.sw.turn === 1);
      document.getElementById('btn-turn-l')?.classList.remove('active');
    });
  }

  // Despiece 3D
  const masterSlider = document.getElementById('master-slider');
  if (masterSlider) {
    masterSlider.addEventListener('input', (e) => {
      AppState.isAnimating = false;
      const bp = document.getElementById('btn-play');
      if (bp) bp.textContent = 'Animar';
      applyExplosion(parseFloat(e.target.value) / 100);
    });
  }

  const bottomSlider = document.getElementById('bottom-slider');
  if (bottomSlider) {
    bottomSlider.addEventListener('input', (e) => {
      AppState.isAnimating = false;
      const bp = document.getElementById('btn-play');
      if (bp) bp.textContent = 'Animar';
      applyExplosion(parseFloat(e.target.value) / 100);
    });
  }

  const btnPlay = document.getElementById('btn-play');
  if (btnPlay) {
    btnPlay.addEventListener('click', () => {
      AppState.isAnimating = !AppState.isAnimating;
      btnPlay.textContent = AppState.isAnimating ? 'Pausar' : 'Animar';
      btnPlay.classList.toggle('active', AppState.isAnimating);
    });
  }

  const btnAssemble = document.getElementById('btn-assemble');
  if (btnAssemble) {
    btnAssemble.addEventListener('click', () => {
      AppState.isAnimating = false;
      const bp = document.getElementById('btn-play');
      if (bp) { bp.textContent = 'Animar'; bp.classList.remove('active'); }
      applyExplosion(0.0);
    });
  }

  const btnDisassemble = document.getElementById('btn-disassemble');
  if (btnDisassemble) {
    btnDisassemble.addEventListener('click', () => {
      AppState.isAnimating = false;
      const bp = document.getElementById('btn-play');
      if (bp) { bp.textContent = 'Animar'; bp.classList.remove('active'); }
      applyExplosion(1.0);
    });
  }

  const btnTurntable = document.getElementById('btn-turntable');
  if (btnTurntable) {
    btnTurntable.addEventListener('click', () => {
      AppState.controls.autoRotate = !AppState.controls.autoRotate;
      btnTurntable.classList.toggle('active', AppState.controls.autoRotate);
    });
  }

  document.querySelectorAll('[data-cam]').forEach(btn => {
    btn.addEventListener('click', () => setCameraPreset(btn.getAttribute('data-cam')));
  });

  document.querySelectorAll('[data-render]').forEach(btn => {
    btn.addEventListener('click', () => setRenderMode(btn.getAttribute('data-render')));
  });

  document.querySelectorAll('.swatch').forEach(sw => {
    sw.addEventListener('click', () => setCarColor(sw.getAttribute('data-color')));
  });

  const cp = document.getElementById('color-picker');
  if (cp) cp.addEventListener('input', (e) => setCarColor(e.target.value));

  document.querySelectorAll('.chip[data-group]').forEach(chip => {
    chip.addEventListener('click', () => {
      const grp = chip.getAttribute('data-group');
      AppState.groupFilters[grp] = !AppState.groupFilters[grp];
      chip.classList.toggle('active', AppState.groupFilters[grp]);
      applyExplosion(AppState.explosionRatio);
    });
  });

  // Palanca de Transmision PRND con interbloqueo
  document.querySelectorAll('[data-gear]').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = btn.getAttribute('data-gear');
      const ok = AppState.body.shift(g);
      const msgEl = document.getElementById('shifter-msg');
      if (!ok) {
        if (msgEl) msgEl.textContent = 'INTERBLOQUEO: Para salir de P mantén presionado el pedal de freno!';
        return;
      }
      if (msgEl) msgEl.textContent = 'Palanca engranada en ' + g;
      document.querySelectorAll('[data-gear]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      AppState.inputs.gear = g;
    });
  });

  // Pedales y Direccion
  const thrSlider = document.getElementById('input-throttle');
  if (thrSlider) {
    thrSlider.addEventListener('input', (e) => {
      AppState.inputs.throttle = parseFloat(e.target.value);
      setText('val-thr', Math.round(AppState.inputs.throttle * 100) + '%');
    });
  }

  const brkSlider = document.getElementById('input-brake');
  if (brkSlider) {
    brkSlider.addEventListener('input', (e) => {
      AppState.inputs.brake = parseFloat(e.target.value);
      setText('val-brk', Math.round(AppState.inputs.brake * 100) + '%');
    });
  }

  const steerSlider = document.getElementById('input-steer');
  if (steerSlider) {
    steerSlider.addEventListener('input', (e) => {
      AppState.inputs.steer = parseFloat(e.target.value);
      setText('val-str', Math.round(AppState.inputs.steer * 450) + '°');
    });
  }

  // Climatizacion HVAC
  const btnAc = document.getElementById('btn-ac-toggle');
  if (btnAc) {
    btnAc.addEventListener('click', () => {
      AppState.body.hvac.ac = !AppState.body.hvac.ac;
      btnAc.textContent = AppState.body.hvac.ac ? 'A/C: ON' : 'A/C: OFF';
      btnAc.classList.toggle('btn-primary', AppState.body.hvac.ac);
    });
  }

  document.querySelectorAll('.fan-step').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.fan-step').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      AppState.body.hvac.fan = parseInt(btn.getAttribute('data-fan'), 10);
    });
  });

  // Pasajeros y Carga
  ['load-driver', 'load-passenger', 'load-rear', 'load-trunk'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', updatePayloadDistribution);
  });

  // Pruebas Dinamicas
  const btnTestAccel = document.getElementById('btn-test-accel');
  if (btnTestAccel) btnTestAccel.addEventListener('click', startTest0to100);
  const btnTestBrake = document.getElementById('btn-test-brake');
  if (btnTestBrake) btnTestBrake.addEventListener('click', startTestBraking);

  // Filtros de motor
  document.querySelectorAll('.engine-group-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.engine-group-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderEngineWorkbench(btn.getAttribute('data-eng-grp'));
    });
  });

  const btnReinstallAll = document.getElementById('btn-reinstall-all-engine');
  if (btnReinstallAll) {
    btnReinstallAll.addEventListener('click', () => {
      AppState.engineAssembly.removed.clear();
      if (AppState.parts3d && AppState.parts3d.S.engine) AppState.parts3d.S.engine.stack.length = 0;
      updateEngineWorkbenchStats();
      renderEngineWorkbench('all');
    });
  }

  // Pruebas de Dano y Choque
  const btnCrash30 = document.getElementById('btn-crash-30');
  if (btnCrash30) btnCrash30.addEventListener('click', () => triggerCrashImpact(30));
  const btnCrash50 = document.getElementById('btn-crash-50');
  if (btnCrash50) btnCrash50.addEventListener('click', () => triggerCrashImpact(50));
  const btnRepair = document.getElementById('btn-repair-car');
  if (btnRepair) btnRepair.addEventListener('click', repairVehicleBody);

  // Torque de birlo
  document.querySelectorAll('[data-torque]').forEach(btn => {
    btn.addEventListener('click', () => {
      testFastenerTorque(parseFloat(btn.getAttribute('data-torque')));
    });
  });

  // Atajos de teclado para aperturas (1/L: Puerta Izq, 2/R: Puerta Der, 3/H/C: Cofre, 4/T: Cajuela)
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (k === '1' || k === 'l') {
      AppState.body.doorHandle('L');
      const btn = document.getElementById('btn-door-l');
      if (btn) btn.classList.toggle('active', AppState.body.doors.L.target > 0.01);
    } else if (k === '2' || k === 'r') {
      AppState.body.doorHandle('R');
      const btn = document.getElementById('btn-door-r');
      if (btn) btn.classList.toggle('active', AppState.body.doors.R.target > 0.01);
    } else if (k === '3' || k === 'c' || k === 'h') {
      AppState.body.hoodRelease();
      const btn = document.getElementById('btn-hood');
      if (btn) btn.classList.toggle('active', AppState.body.hood.target > 0.01);
    } else if (k === '4' || k === 't' || k === 'm') {
      AppState.body.trunkRelease();
      const btn = document.getElementById('btn-trunk');
      if (btn) btn.classList.toggle('active', AppState.body.trunk.target > 0.01);
    }
  });

  // Medidor de FPS (10 s) en la barra de estado
  const btnFps = document.getElementById('btn-medir-fps');
  if (btnFps) {
    btnFps.addEventListener('click', () => {
      const el = document.getElementById('fps-resultado');
      if (el) el.textContent = 'Midiendo durante 10 s...';
      btnFps.disabled = true;
      medirFPS10s();
      setTimeout(() => { btnFps.disabled = false; }, 10500);
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
