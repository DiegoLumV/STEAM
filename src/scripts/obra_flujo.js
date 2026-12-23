// src/scripts/obra_flujo.js
// Guía de obra · las 6 ETAPAS (Suelo → Terreno y medidas → Plano → Materiales → Construcción → Cierre), guiadas pero SALTABLES.
// Lógica PURA (sin DOM, sin Babylon.js, sin estado global; se prueba en Node).
//
// Casi todo se CALCULA de los datos que ya existen (suelo y plano guardados, piezas colocadas); lo único que se guarda aparte es
// `progreso.obra` (JSON aditivo, como replanteo, cimentación y electricidad: no hay tablas ni columnas nuevas):
//   { v:1, medidas:{ancho,largo}|null, saltadas:[ids], sueloDefecto:bool, materialesVistos:bool, opciones:{mampuesto,mortero,pisos,desperdicio}|null, cierre:{fecha,…}|null }
// sueloDefecto: se saltó la elección y el simulador puso el suelo por defecto (la etapa queda «saltada», no «hecha»).
import { perfilSuelo, avisosCimentacionSuelo } from './obra_suelos.js';
import { OPCIONES_MAMPUESTO, OPCIONES_MORTERO, OPCIONES_DESPERDICIO } from './obra_materiales.js';

export const OBRA_VERSION = 1;
export const MEDIDA_MIN = 1;
export const MEDIDA_MAX = 20;       // = PLANO_LOTE_EDITABLE_MAX (calculos.js): el lote que se puede editar en el plano

export const ETAPAS = Object.freeze([
  { id: 'suelo', numero: 1, titulo: 'Suelo', accion: 'Elegir suelo',
    que: 'Elige el suelo sobre el que vas a construir.',
    porque: 'El suelo decide cuánto aguanta la cimentación, qué tan profunda y ancha debe ser la zanja y qué tan difícil es excavar.',
    evalua: 'Que elijas un suelo y lo tengas en cuenta al cimentar.' },
  { id: 'medidas', numero: 2, titulo: 'Terreno', accion: 'Tomar medidas',
    que: 'Mide el ancho y el largo del terreno.',
    porque: 'El plano parte de esas medidas: sin ellas no sabes cuánto cabe ni cuánto material necesitas.',
    evalua: 'Que midas el terreno antes de dibujar.' },
  { id: 'plano', numero: 3, titulo: 'Plano', accion: 'Abrir el plano',
    que: 'Dibuja las habitaciones y coloca puertas y ventanas.',
    porque: 'Las medidas del plano se convierten en la lista de materiales y en lo que debes construir.',
    evalua: 'Al menos una habitación con una puerta, dentro del terreno.' },
  { id: 'materiales', numero: 4, titulo: 'Materiales', accion: 'Ver materiales',
    que: 'Revisa la lista exacta de material por pared y el total.',
    porque: 'Cada medida del plano da bloques, mortero, concreto y varilla: así sabes qué pedir antes de construir.',
    evalua: 'Que revises las cantidades antes de construir.' },
  { id: 'construccion', numero: 5, titulo: 'Construcción', accion: 'Construir',
    que: 'Excava y cimenta, levanta los muros del plano y coloca puertas y ventanas.',
    porque: 'Aquí las medidas se vuelven obra: la casa debe coincidir con lo que dibujaste.',
    evalua: 'Piezas de muro colocadas frente a las del plano, puertas y ventanas.' },
  { id: 'cierre', numero: 6, titulo: 'Cierre', accion: 'Cerrar obra',
    que: 'Recorre tu casa, revisa el resumen técnico y entrega.',
    porque: 'Aquí ves si lo construido coincide con lo planeado y qué quedó pendiente.',
    evalua: 'El resumen compara el plano, los materiales y lo construido.' },
]);
export const IDS_ETAPA = Object.freeze(ETAPAS.map(e => e.id));
const SALTABLES = IDS_ETAPA.filter(id => id !== 'cierre');

const ADVERTENCIAS = Object.freeze({
  suelo: 'Si saltas el suelo se usará tierra vegetal por defecto y la cimentación y la excavación no tendrán recomendaciones propias de tu terreno.',
  medidas: 'Si saltas las medidas el plano parte de un terreno de 10 × 10 m sin comprobar: lo que dibujes puede no caber en el terreno real.',
  plano: 'Sin plano no hay lista exacta de materiales ni cuántas piezas necesitas: construirás sin una referencia.',
  materiales: 'Si no revisas la lista puedes quedarte corto de material o comprar de más.',
  construccion: 'Si saltas la construcción, el cierre mostrará la obra tal como está ahora.',
});
export const advertenciaSalto = id => ADVERTENCIAS[id] || '';

const esObj = x => x !== null && typeof x === 'object';
const esNum = n => typeof n === 'number' && Number.isFinite(n);
const r2 = n => Math.round(n * 100) / 100;
const medidaOk = n => esNum(n) && n >= MEDIDA_MIN && n <= MEDIDA_MAX;

export const obraVacia = () => ({ v: OBRA_VERSION, medidas: null, saltadas: [], sueloDefecto: false, materialesVistos: false, opciones: null, cierre: null });

/** Convierte CUALQUIER valor en una obra válida. Nunca lanza excepción. */
export function sanearObra(x) {
  const o = obraVacia();
  if (!esObj(x)) return o;
  if (esObj(x.medidas) && medidaOk(x.medidas.ancho) && medidaOk(x.medidas.largo)) o.medidas = { ancho: r2(x.medidas.ancho), largo: r2(x.medidas.largo) };
  if (Array.isArray(x.saltadas)) o.saltadas = [...new Set(x.saltadas.filter(id => SALTABLES.includes(id)))];
  o.sueloDefecto = x.sueloDefecto === true;
  o.materialesVistos = x.materialesVistos === true;
  if (esObj(x.opciones)) {
    const op = {};
    if (OPCIONES_MAMPUESTO.some(m => m.clave === x.opciones.mampuesto)) op.mampuesto = x.opciones.mampuesto;
    if (OPCIONES_MORTERO.includes(x.opciones.mortero)) op.mortero = x.opciones.mortero;
    if (x.opciones.pisos === 1 || x.opciones.pisos === 2) op.pisos = x.opciones.pisos;
    if (OPCIONES_DESPERDICIO.includes(x.opciones.desperdicio)) op.desperdicio = x.opciones.desperdicio;
    if (Object.keys(op).length) o.opciones = op;
  }
  if (esObj(x.cierre) && typeof x.cierre.fecha === 'string' && x.cierre.fecha.length <= 40) {
    o.cierre = { fecha: x.cierre.fecha };
    for (const k of ['cumplidos', 'total']) if (Number.isInteger(x.cierre[k]) && x.cierre[k] >= 0 && x.cierre[k] <= 99) o.cierre[k] = x.cierre[k];
  }
  return o;
}
export const serializarObra = o => sanearObra(o);

/** ¿Se hizo ya la etapa de medidas? Un proyecto con plano dibujado (anterior a la guía) cuenta como medido. */
export const medidasHechas = ctx => !!(ctx.obra && ctx.obra.medidas) || (Array.isArray(ctx.habitaciones) && ctx.habitaciones.length > 0);

/** Anota las medidas del terreno (1–20 m). Medidas inválidas → la obra no cambia. */
export function tomarMedidas(obra, { ancho, largo } = {}) {
  const base = sanearObra(obra);
  if (!medidaOk(ancho) || !medidaOk(largo)) return base;
  return { ...base, medidas: { ancho: r2(ancho), largo: r2(largo) }, saltadas: base.saltadas.filter(id => id !== 'medidas') };
}

/** El editor de plano se muestra vacío y sin herramientas hasta tomar (o saltar) las medidas. Con la guía apagada nunca se bloquea. */
export function planoBloqueado({ guiaActiva, obra, habitaciones } = {}) {
  if (!guiaActiva) return false;
  const o = sanearObra(obra);
  return !o.medidas && !o.saltadas.includes('medidas') && !(Array.isArray(habitaciones) && habitaciones.length > 0);
}

const contarVanos = (habs, tipo) => (Array.isArray(habs) ? habs : []).reduce((s, h) => s + (Array.isArray(h.vanos) ? h.vanos.filter(v => v && v.tipo === tipo).length : 0), 0);

function hechas(ctx) {
  const habs = Array.isArray(ctx.habitaciones) ? ctx.habitaciones : [];
  const c = ctx.construccion || {};
  const necesarias = c.piezasNecesarias || 0;
  return {
    suelo: !!ctx.suelo && !(ctx.obra && ctx.obra.sueloDefecto),
    medidas: medidasHechas(ctx),
    plano: habs.length > 0 && contarVanos(habs, 'puerta') > 0,
    materiales: !!(ctx.obra && ctx.obra.materialesVistos) && habs.length > 0,
    construccion: necesarias > 0 && (c.piezasConstruidas || 0) >= necesarias,
    cierre: !!(ctx.obra && ctx.obra.cierre),
  };
}

function pendientes(id, ctx, hecho) {
  const habs = Array.isArray(ctx.habitaciones) ? ctx.habitaciones : [];
  const c = ctx.construccion || {};
  if (hecho[id]) return [];
  switch (id) {
    case 'suelo': return ['Elige el tipo de suelo'];
    case 'medidas': return ['Toma las medidas del terreno (ancho y largo)'];
    case 'plano': {
      const p = [];
      if (!habs.length) p.push('Dibuja al menos una habitación');
      if (!contarVanos(habs, 'puerta')) p.push('Coloca al menos una puerta');
      return p;
    }
    case 'materiales': return habs.length ? ['Revisa la lista de materiales'] : ['Primero dibuja el plano: la lista sale de sus medidas'];
    case 'construccion': return c.piezasNecesarias > 0
      ? [`Levanta los muros: ${c.piezasConstruidas || 0} de ${c.piezasNecesarias} piezas de block`]
      : ['Dibuja el plano para saber cuántas piezas necesitas'];
    case 'cierre': return ['Revisa el resumen y cierra la obra'];
    default: return [];
  }
}

/** Estado de cada etapa: [{ id, estado: 'hecha'|'saltada'|'actual'|'pendiente', pendientes:[texto], avance? }]. */
export function estadoEtapas(ctx = {}) {
  const obra = sanearObra(ctx.obra);
  const c = { ...ctx, obra };
  const hecho = hechas(c);
  let actualAsignada = false;
  return ETAPAS.map(e => {
    let estado;
    if (hecho[e.id]) estado = 'hecha';
    else if (obra.saltadas.includes(e.id)) estado = 'saltada';
    else if (!actualAsignada) { estado = 'actual'; actualAsignada = true; }
    else estado = 'pendiente';
    const r = { id: e.id, estado, pendientes: pendientes(e.id, c, hecho) };
    if (e.id === 'construccion') {
      const k = ctx.construccion || {};
      r.avance = k.piezasNecesarias > 0 ? Math.min(1, (k.piezasConstruidas || 0) / k.piezasNecesarias) : 0;
    }
    return r;
  });
}

export function etapaActual(ctx) {
  const e = estadoEtapas(ctx).find(x => x.estado === 'actual');
  return e ? e.id : 'cierre';
}

/**
 * Salta a la etapa `id`: las anteriores que no están hechas pasan a «saltadas».
 * Devuelve { obra, saltadas } con las que se saltaron ahora.
 */
export function saltarHasta(obra, ctx, id) {
  const base = sanearObra(obra);
  const destino = IDS_ETAPA.indexOf(id);
  if (destino < 0) return { obra: base, saltadas: [] };
  const est = estadoEtapas({ ...ctx, obra: base });
  const nuevas = est.filter((e, i) => i < destino && e.estado !== 'hecha' && e.estado !== 'saltada' && SALTABLES.includes(e.id)).map(e => e.id);
  return { obra: { ...base, saltadas: [...new Set([...base.saltadas, ...nuevas])] }, saltadas: nuevas };
}

const areaHab = h => r2(h.ancho * h.largo);

/**
 * Resumen técnico del cierre: lo elegido, lo planeado y lo construido, con los criterios que se evalúan (cumple / pendiente).
 */
export function resumenObra(ctx = {}) {
  const obra = sanearObra(ctx.obra);
  const habs = (Array.isArray(ctx.habitaciones) ? ctx.habitaciones : []).filter(h => esObj(h) && esNum(h.ancho) && esNum(h.largo));
  const k = ctx.construccion || {};
  const perfil = perfilSuelo(ctx.suelo);
  const lote = obra.medidas ? { ancho: obra.medidas.ancho, largo: obra.medidas.largo, area: r2(obra.medidas.ancho * obra.medidas.largo) } : null;

  const criterios = [];
  const crit = (id, texto, cumple, detalle, opcional = false) => criterios.push({ id, texto, cumple: !!cumple, detalle, opcional });

  crit('suelo', 'Elegiste el suelo', !!perfil, perfil ? `${perfil.nombre}: aptitud ${perfil.aptitud} para cimentar.` : 'No elegiste suelo: se usó el de por defecto.');
  crit('medidas', 'Mediste el terreno antes de dibujar', !!obra.medidas, lote ? `Terreno de ${lote.ancho} × ${lote.largo} m (${lote.area} m²).` : 'No tomaste las medidas del terreno.');
  const puertasPlano = contarVanos(habs, 'puerta');
  crit('plano', 'Plano con habitaciones y una puerta', habs.length > 0 && puertasPlano > 0,
    habs.length ? `${habs.length} habitación(es) y ${puertasPlano} puerta(s) en el plano.` : 'El plano está vacío.');

  if (ctx.cimentacion && esNum(ctx.cimentacion.profM)) {
    const av = avisosCimentacionSuelo(ctx.suelo, ctx.cimentacion).filter(a => a.nivel === 'aviso');
    crit('cimentacion', 'Cimentación acorde al suelo', perfil ? av.length === 0 : true,
      av.length ? av[0].texto : `Zanja de ${ctx.cimentacion.profM.toFixed(2)} m de profundidad${perfil ? ' según lo recomendado para tu suelo' : ''}.`);
  } else {
    crit('cimentacion', 'Cimentación acorde al suelo', false, 'Aún no excavaste las zanjas de cimentación.');
  }

  const nec = k.piezasNecesarias || 0, con = k.piezasConstruidas || 0;
  crit('muros', 'Muros levantados según el plano', nec > 0 && con >= nec, nec > 0 ? `${con} de ${nec} piezas de block colocadas.` : 'El plano no define piezas todavía.');
  const pn = k.puertasNecesarias || 0, pc = k.puertasColocadas || 0;
  crit('puertas', 'Puertas colocadas', pn === 0 ? true : pc >= pn, pn ? `${pc} de ${pn} puerta(s).` : 'El plano no tiene puertas.');
  const vn = k.ventanasNecesarias || 0, vc = k.ventanasColocadas || 0;
  crit('ventanas', 'Ventanas colocadas', vn === 0 ? true : vc >= vn, vn ? `${vc} de ${vn} ventana(s).` : 'El plano no tiene ventanas.');
  const el = ctx.electricidad;
  crit('electricidad', 'Instalación eléctrica probada', !!(el && el.probada && el.cables > 0),
    el && el.cables > 0 ? `${el.cables} cable(s), ${el.focos || 0} foco(s)${el.probada ? ', probada' : ', sin probar'}.` : 'No instalaste cableado.', true);

  const obligatorios = criterios.filter(c => !c.opcional);
  return {
    suelo: perfil ? { id: perfil.id, nombre: perfil.nombre, aptitud: perfil.aptitud, dificultad: perfil.dificultad } : null,
    lote,
    habitaciones: habs.map(h => ({ nombre: h.nombre || h.id, ancho: h.ancho, largo: h.largo, area: areaHab(h) })),
    areaConstruidaM2: r2(habs.reduce((s, h) => s + h.ancho * h.largo, 0)),
    materiales: ctx.materiales && !ctx.materiales.vacio ? ctx.materiales.totales : null,
    saltadas: obra.saltadas.slice(),
    criterios,
    cumplidos: obligatorios.filter(c => c.cumple).length,
    total: obligatorios.length,
  };
}
