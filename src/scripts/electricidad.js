// src/scripts/electricidad.js
// Instalación eléctrica del simulador · LÓGICA PURA (sin DOM, sin Babylon.js, sin estado global).
// Se prueba en Node (tests/electricidad.test.js). La parte visual (terminales, cables, paneles) vive en electricidad_ui.js.
//
// Modelo (monofásico, como una casa):
//   · El «centro de carga» recibe la acometida: FASE (a través del interruptor principal y de cada pastilla), NEUTRO y TIERRA.
//   · Cada pieza tiene terminales; un cable une dos terminales. Un apagador cerrado une sus dos terminales; un bloque de
//     terminales une las suyas entre sí.
//   · Un foco o lámpara es una CARGA entre su terminal de fase y su terminal de neutro. Se resuelve la red resistiva completa
//     (todas las cargas iguales, resistencia 1): tensión plena → enciende; dos focos en serie → cada uno recibe la mitad → «tenue».
//   · Fase y neutro unidos sin pasar por una carga = CORTOCIRCUITO: la pastilla que alimenta ese tramo se dispara.
// Los parámetros (colores, número de circuitos) son del simulador; no proceden de la base documental ni de una norma.

export const N_CIRCUITOS = 4;
export const MAX_CABLES = 120;

/** Colores de cable (teclas 1–7 en el editor). `uso` indica para qué sirve por convención. */
export const COLORES_CABLE = Object.freeze([
  { id: 'negro', etiqueta: 'Negro', hex: '#1b1b1f', uso: 'fase' },
  { id: 'rojo', etiqueta: 'Rojo', hex: '#e53935', uso: 'fase' },
  { id: 'azul', etiqueta: 'Azul', hex: '#1e6bff', uso: 'fase' },
  { id: 'blanco', etiqueta: 'Blanco', hex: '#f3f3f3', uso: 'neutro' },
  { id: 'verde', etiqueta: 'Verde', hex: '#2ecc40', uso: 'tierra' },
  { id: 'amarillo', etiqueta: 'Amarillo', hex: '#ffd21f', uso: 'otro' },
  { id: 'cafe', etiqueta: 'Café', hex: '#8d5a2b', uso: 'otro' },
]);
const IDS_COLOR = COLORES_CABLE.map(c => c.id);
export const RUTAS = Object.freeze(['auto', 'ducto']);

/** Piezas eléctricas y sus terminales: rol (fase / neutro / tierra / paso) y cuántos cables admite cada una. */
export const TIPOS_ELECTRICOS = Object.freeze({
  centro_carga: {
    nombre: 'Centro de carga',
    terminales: {
      n: { rol: 'neutro', etiqueta: 'Barra de neutro', max: 10 },
      t: { rol: 'tierra', etiqueta: 'Barra de tierra', max: 10 },
      ...Object.fromEntries(Array.from({ length: N_CIRCUITOS }, (_, i) => [`c${i + 1}`, { rol: 'fase', etiqueta: `Circuito ${i + 1} (salida)`, max: 2 }])),
    },
  },
  apagador: {
    nombre: 'Apagador',
    terminales: { a: { rol: 'fase', etiqueta: 'Entrada', max: 2 }, b: { rol: 'fase', etiqueta: 'Salida', max: 2 } },
  },
  bloque_terminales: {
    nombre: 'Bloque de terminales',
    terminales: Object.fromEntries([1, 2, 3, 4].map(i => [String(i), { rol: 'paso', etiqueta: `Borne ${i} (unido a los demás)`, max: 2 }])),
  },
  foco: {
    nombre: 'Foco',
    terminales: { f: { rol: 'fase', etiqueta: 'Fase', max: 2 }, n: { rol: 'neutro', etiqueta: 'Neutro', max: 2 } },
  },
  lampara: {
    nombre: 'Lámpara',
    terminales: { f: { rol: 'fase', etiqueta: 'Fase', max: 2 }, n: { rol: 'neutro', etiqueta: 'Neutro', max: 2 }, t: { rol: 'tierra', etiqueta: 'Tierra (carcasa)', max: 2 } },
  },
});
export const esTipoElectrico = tipo => Object.prototype.hasOwnProperty.call(TIPOS_ELECTRICOS, tipo);
export const esCarga = tipo => tipo === 'foco' || tipo === 'lampara';

export const claveTerminal = (id, t) => `${id}:${t}`;
export function separarClave(clave) {
  const i = typeof clave === 'string' ? clave.indexOf(':') : -1;
  return i < 1 ? null : { id: Number(clave.slice(0, i)), t: clave.slice(i + 1) };
}
export const rolDeTipo = (tipo, t) => TIPOS_ELECTRICOS[tipo]?.terminales?.[t]?.rol ?? null;

/** Estado de uso de cada pieza al colocarla. Todo arranca APAGADO: el alumno decide cuándo energizar. */
export function estadoInicial(tipo) {
  if (tipo === 'centro_carga') return { principal: false, br: Array.from({ length: N_CIRCUITOS }, () => ({ on: true, disparado: false })) };
  if (tipo === 'apagador') return { cerrado: false };
  return {};
}

// ── Unión-búsqueda ────────────────────────────────────────────────────────────
class Union {
  constructor() { this.p = new Map(); }
  buscar(x) {
    if (!this.p.has(x)) this.p.set(x, x);
    let r = x;
    while (this.p.get(r) !== r) r = this.p.get(r);
    while (this.p.get(x) !== r) { const s = this.p.get(x); this.p.set(x, r); x = s; }
    return r;
  }
  unir(a, b) { const ra = this.buscar(a), rb = this.buscar(b); if (ra !== rb) this.p.set(ra, rb); }
}
const SRC_F = '#fase', SRC_N = '#neutro', SRC_T = '#tierra';

function pastillaCerrada(c, i, disparos) {
  const e = c.estado || {};
  return !!e.principal && !!e.br?.[i]?.on && !e.br?.[i]?.disparado && !disparos.has(claveTerminal(c.id, `c${i + 1}`));
}

/** Une todo lo que conduce. `soloPastilla` (clave de terminal) deja cerrada solamente esa pastilla (para saber cuál provoca un corto). */
function construirRed(componentes, cables, disparos, soloPastilla = null) {
  const u = new Union();
  u.buscar(SRC_F); u.buscar(SRC_N); u.buscar(SRC_T);
  const ids = new Set(componentes.map(c => c.id));
  for (const cb of cables) {
    const a = separarClave(cb.a), b = separarClave(cb.b);
    if (!a || !b || !ids.has(a.id) || !ids.has(b.id)) continue;
    u.unir(cb.a, cb.b);
  }
  for (const c of componentes) {
    if (c.tipo === 'centro_carga') {
      u.unir(claveTerminal(c.id, 'n'), SRC_N);
      u.unir(claveTerminal(c.id, 't'), SRC_T);
      for (let i = 0; i < N_CIRCUITOS; i++) {
        const k = claveTerminal(c.id, `c${i + 1}`);
        const cerrada = soloPastilla ? soloPastilla === k && pastillaCerrada(c, i, new Set()) : pastillaCerrada(c, i, disparos);
        if (cerrada) u.unir(k, SRC_F);
      }
    } else if (c.tipo === 'apagador') {
      if (c.estado?.cerrado) u.unir(claveTerminal(c.id, 'a'), claveTerminal(c.id, 'b'));
    } else if (c.tipo === 'bloque_terminales') {
      for (const t of ['2', '3', '4']) u.unir(claveTerminal(c.id, '1'), claveTerminal(c.id, t));
    }
  }
  return u;
}

/** Resuelve las tensiones de las redes flotantes (todas las cargas con resistencia 1). Devuelve Map red → tensión (0–1). */
function resolverTensiones(u, cargas) {
  const nF = u.buscar(SRC_F), nN = u.buscar(SRC_N);
  const V = new Map();
  V.set(nF, 1); V.set(nN, 0);
  if (nF === nN) return V; // corto sin resolver: no debería ocurrir (se dispara antes)
  const ady = new Map();
  const arista = (x, y) => { if (!ady.has(x)) ady.set(x, []); ady.get(x).push(y); };
  for (const c of cargas) { arista(c.rF, c.rN); arista(c.rN, c.rF); }
  // Redes alcanzables desde las fuentes pasando por cargas
  const alcanzables = new Set([nF, nN]);
  const cola = [nF, nN];
  while (cola.length) {
    const x = cola.pop();
    for (const y of ady.get(x) || []) if (!alcanzables.has(y)) { alcanzables.add(y); cola.push(y); }
  }
  const libres = [...alcanzables].filter(r => r !== nF && r !== nN);
  const idx = new Map(libres.map((r, i) => [r, i]));
  const n = libres.length;
  if (!n) return V;
  const A = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  for (const c of cargas) {
    for (const [x, y] of [[c.rF, c.rN], [c.rN, c.rF]]) {
      if (!idx.has(x)) continue;
      const i = idx.get(x);
      if (x === y) continue;                 // carga puenteada: no aporta corriente
      A[i][i] += 1;
      if (idx.has(y)) A[i][idx.get(y)] -= 1;
      else A[i][n] += V.get(y) ?? 0;
    }
  }
  for (let col = 0; col < n; col++) { // eliminación gaussiana con pivote parcial
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-12) continue;
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      if (f) for (let k = col; k <= n; k++) A[r][k] -= f * A[col][k];
    }
  }
  libres.forEach((r, i) => { V.set(r, Math.abs(A[i][i]) < 1e-12 ? 0 : A[i][n] / A[i][i]); });
  return V;
}

/**
 * Evalúa la instalación.
 * @param {{componentes: {id:number, tipo:string, estado?:object}[], cables: {a:string, b:string}[]}} entrada
 * @returns {{
 *   disparados: {id:number, indice:number, clave:string}[],           pastillas que se disparan por corto (ya no conducen)
 *   cargas: Record<number, {tension:number, brillo:number, estado:'encendido'|'tenue'|'apagado', motivo:string, conTierra:boolean}>,
 *   cables: {energizado:boolean, neutro:boolean}[],                    en el mismo orden que `entrada.cables`
 *   hayCorto: boolean }}
 */
export function evaluar({ componentes, cables }) {
  const lista = componentes.filter(c => esTipoElectrico(c.tipo));
  const base = new Set();
  // 1) Cortos: cada pastilla cerrada se prueba SOLA; si por sí misma une fase con neutro, se dispara.
  const disparos = new Set();
  const dispInfo = [];
  for (const c of lista) {
    if (c.tipo !== 'centro_carga') continue;
    for (let i = 0; i < N_CIRCUITOS; i++) {
      if (!pastillaCerrada(c, i, base)) continue;
      const k = claveTerminal(c.id, `c${i + 1}`);
      const u = construirRed(lista, cables, base, k);
      if (u.buscar(SRC_F) === u.buscar(SRC_N)) { disparos.add(k); dispInfo.push({ id: c.id, indice: i, clave: k }); }
    }
  }
  // 2) Red real con las pastillas disparadas abiertas
  const u = construirRed(lista, cables, disparos);
  const cargasLista = lista.filter(c => esCarga(c.tipo)).map(c => ({
    id: c.id, tipo: c.tipo,
    rF: u.buscar(claveTerminal(c.id, 'f')), rN: u.buscar(claveTerminal(c.id, 'n')),
  }));
  const V = resolverTensiones(u, cargasLista);
  const nF = u.buscar(SRC_F), nN = u.buscar(SRC_N);
  const principalOn = lista.some(c => c.tipo === 'centro_carga' && c.estado?.principal);
  const salida = {};
  for (const c of cargasLista) {
    const vF = V.get(c.rF) ?? 0, vN = V.get(c.rN) ?? 0;
    const tension = Math.max(0, Math.min(1, vF - vN));
    const brillo = tension * tension;
    const estado = brillo >= 0.85 ? 'encendido' : brillo >= 0.05 ? 'tenue' : 'apagado';
    let motivo = '';
    if (estado === 'apagado') {
      if (!principalOn) motivo = 'principal_apagado';
      else if (c.rF !== nF && c.rN !== nN) motivo = 'sin_conexion';
      else if (c.rF !== nF) motivo = 'sin_fase';
      else if (c.rN !== nN) motivo = 'sin_neutro';
    }
    salida[c.id] = {
      tension, brillo, estado, motivo,
      conTierra: c.tipo === 'lampara' && u.buscar(claveTerminal(c.id, 't')) === u.buscar(SRC_T),
    };
  }
  const cablesEstado = cables.map(cb => {
    const r = u.buscar(cb.a);
    return { energizado: r === nF && nF !== nN, neutro: r === nN };
  });
  return { disparados: dispInfo, cargas: salida, cables: cablesEstado, hayCorto: dispInfo.length > 0 };
}

/** Aviso didáctico sobre el color de un cable según los roles de sus dos extremos. null si todo está bien. */
export function avisoColor(colorId, rolA, rolB) {
  const roles = new Set([rolA, rolB]);
  if (roles.has('fase') && roles.has('neutro')) return { nivel: 'alerta', texto: 'Este cable une FASE con NEUTRO: provoca un cortocircuito.' };
  const color = COLORES_CABLE.find(c => c.id === colorId);
  if (!color) return null;
  if (roles.has('neutro')) return color.id === 'blanco' ? null : { nivel: 'aviso', texto: 'Por convención el neutro va en cable blanco.' };
  if (roles.has('tierra')) return color.id === 'verde' ? null : { nivel: 'aviso', texto: 'Por convención la tierra va en cable verde.' };
  if (roles.has('fase')) return color.uso === 'fase' ? null : { nivel: 'aviso', texto: 'Por convención la fase va en cable negro, rojo o azul.' };
  return null;
}

/** Longitud (m) de una trayectoria de puntos [{x,y,z}|[x,y,z]]. */
export function longitudCable(puntos) {
  const p = puntos.map(q => (Array.isArray(q) ? q : [q.x, q.y, q.z]));
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
  return Math.round(l * 100) / 100;
}

/**
 * Trayectoria de un cable entre dos puntos [x,y,z].
 *   «auto»  curva suave que cuelga un poco en el medio (como un cable suelto); nunca baja del suelo.
 *   «ducto» recorrido ortogonal por un conducto: sube a una altura, avanza en X, avanza en Z y baja.
 */
export function trayectoCable(a, b, ruta = 'auto') {
  if (ruta === 'ducto') {
    const h = Math.max(a[1], b[1]) + 0.35;
    return [a, [a[0], h, a[2]], [b[0], h, a[2]], [b[0], h, b[2]], b].map(q => [...q]);
  }
  const largo = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const caida = Math.min(0.12 + largo * 0.08, 0.6);
  const ctrl = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - caida * 2, (a[2] + b[2]) / 2]; // el punto de control tira de la curva hacia abajo
  const n = 12, pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([
      u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0],
      Math.max(0.02, u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1]),
      u * u * a[2] + 2 * u * t * ctrl[2] + t * t * b[2],
    ]);
  }
  pts[0] = [...a]; pts[n] = [...b];
  return pts;
}

/** ¿Se puede tender un cable entre estas dos terminales? Devuelve null si sí, o el motivo. */
export function validarCable(componentes, cables, a, b) {
  const A = separarClave(a), B = separarClave(b);
  if (!A || !B) return 'Terminal no válida';
  if (a === b) return 'Un cable no puede empezar y acabar en la misma terminal';
  const ca = componentes.find(c => c.id === A.id), cb = componentes.find(c => c.id === B.id);
  if (!ca || !cb) return 'La pieza ya no existe';
  const ta = TIPOS_ELECTRICOS[ca.tipo]?.terminales?.[A.t], tb = TIPOS_ELECTRICOS[cb.tipo]?.terminales?.[B.t];
  if (!ta || !tb) return 'Terminal no válida';
  if (cables.some(c => (c.a === a && c.b === b) || (c.a === b && c.b === a))) return 'Ya hay un cable entre esas dos terminales';
  const usos = k => cables.filter(c => c.a === k || c.b === k).length;
  if (usos(a) >= ta.max) return `«${ta.etiqueta}» ya no admite más cables`;
  if (usos(b) >= tb.max) return `«${tb.etiqueta}» ya no admite más cables`;
  if (cables.length >= MAX_CABLES) return `Máximo ${MAX_CABLES} cables`;
  return null;
}

// ── Guardado ──────────────────────────────────────────────────────────────────
export const VERSION_ELECTRICIDAD = 1;

/** Datos para guardar: solo lo que no se puede recalcular (cables, estado de principal/pastillas/apagadores). */
export function serializarElectricidad({ cables, estados, contador }) {
  return {
    v: VERSION_ELECTRICIDAD,
    contador,
    cables: cables.map(c => ({ id: c.id, a: c.a, b: c.b, color: c.color, ruta: c.ruta })),
    estados,
  };
}

/**
 * Limpia lo que llega del guardado: descarta cables con piezas o terminales que ya no existen, colores o rutas inventados,
 * duplicados y excedentes. `componentes` = [{id, tipo}] de las piezas eléctricas que SÍ existen.
 */
export function sanearElectricidad(datos, componentes) {
  const vacio = { cables: [], estados: {}, contador: 1 };
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return vacio;
  const porId = new Map(componentes.map(c => [c.id, c.tipo]));
  const cables = [];
  const vistos = new Set();
  for (const c of Array.isArray(datos.cables) ? datos.cables : []) {
    if (cables.length >= MAX_CABLES || !c || typeof c !== 'object') break;
    const A = separarClave(c.a), B = separarClave(c.b);
    if (!A || !B || c.a === c.b) continue;
    if (!TIPOS_ELECTRICOS[porId.get(A.id)]?.terminales?.[A.t] || !TIPOS_ELECTRICOS[porId.get(B.id)]?.terminales?.[B.t]) continue;
    const par = [c.a, c.b].sort().join('|');
    if (vistos.has(par)) continue;
    vistos.add(par);
    cables.push({
      id: typeof c.id === 'string' && /^c\d{1,6}$/.test(c.id) ? c.id : `c${cables.length + 1}`,
      a: c.a, b: c.b,
      color: IDS_COLOR.includes(c.color) ? c.color : 'negro',
      ruta: RUTAS.includes(c.ruta) ? c.ruta : 'auto',
    });
  }
  const estados = {};
  for (const [id, tipo] of porId) {
    const e = datos.estados?.[id];
    const base = estadoInicial(tipo);
    if (!e || typeof e !== 'object') { estados[id] = base; continue; }
    if (tipo === 'centro_carga') {
      estados[id] = {
        principal: e.principal === true,
        br: base.br.map((b, i) => ({ on: e.br?.[i]?.on !== false, disparado: e.br?.[i]?.disparado === true })),
      };
    } else if (tipo === 'apagador') estados[id] = { cerrado: e.cerrado === true };
    else estados[id] = base;
  }
  const maxId = cables.reduce((m, c) => Math.max(m, Number(c.id.slice(1)) || 0), 0);
  return { cables, estados, contador: Math.max(maxId + 1, Number.isInteger(datos.contador) ? datos.contador : 1) };
}
