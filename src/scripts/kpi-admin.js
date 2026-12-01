// Tarjetas de números del Inicio del Panel Administrativo (#stat-total, #stat-alumnos, #stat-maestros,
// #stat-rutas, #stat-avg). No pide datos: usa lo que administracion.js ya recibió de /api/admin/stats
// (evento 'steam:estadisticas' o window.steamEstadisticas si llegó antes) y agrega bajo cada número un
// detalle con contexto: reparto de usuarios, % del total, alumnos por docente, proyectos activos y nivel del
// promedio. Solo escribe con textContent / nodos (sin innerHTML con datos). Estilos: Css/kpi-admin.css.

const grid = document.querySelector('#stat-total')?.closest('.kpi-grid');

// Número válido (entero o decimal, no negativo); si no, null
const num = (v) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const pct = (parte, total) => (total > 0 && parte != null ? Math.min(100, Math.max(0, Math.round((parte / total) * 100))) : 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const NIVELES = [
  [90, 'Excelente', 'excelente'],
  [80, 'Muy bien', 'bien'],
  [70, 'Suficiente', 'regular'],
  [0, 'Necesita apoyo', 'bajo'],
];

function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
}

// Barra simple (0–100) o por segmentos [{valor, clase, titulo}]
function barra(segmentos, etiqueta) {
  const b = el('div', 'kpi-barra');
  b.setAttribute('role', 'img');
  b.setAttribute('aria-label', etiqueta);
  segmentos.forEach(({ valor, clase, titulo }) => {
    if (!valor) return;
    const s = el('span', clase || '');
    s.style.setProperty('--ancho', `${valor}%`);
    if (titulo) s.title = titulo;
    b.append(s);
  });
  return b;
}

function preparar() {
  if (!grid) return null;
  grid.classList.add('kpi-admin', 'kpi-cargando');
  const extras = {};
  grid.querySelectorAll('.kpi-card').forEach((tarjeta) => {
    const valor = tarjeta.querySelector('.kpi-value');
    if (!valor?.id) return;
    // Icono grande de marca de agua (copia decorativa del icono de la tarjeta)
    const icono = tarjeta.querySelector('.kpi-icon-pill svg');
    if (icono && !tarjeta.querySelector('.kpi-marca')) {
      const marca = icono.cloneNode(true);
      marca.removeAttribute('width');
      marca.removeAttribute('height');
      marca.classList.add('kpi-marca');
      marca.setAttribute('aria-hidden', 'true');
      tarjeta.prepend(marca);
    }
    const extra = el('div', 'kpi-extra');
    extra.setAttribute('aria-live', 'polite');
    extra.append(el('span', 'kpi-extra-esqueleto'));
    tarjeta.append(extra);
    extras[valor.id] = extra;
  });
  return extras;
}

function pintar(extras, detalle) {
  grid.classList.remove('kpi-cargando');
  const s = detalle?.stats;
  const poner = (id, ...nodos) => extras[id]?.replaceChildren(...nodos);

  if (!s || detalle.error || num(s.total_usuarios) == null) {
    Object.keys(extras).forEach((id) => poner(id, el('span', 'kpi-nota error', 'No se pudo cargar el detalle')));
    grid.classList.add('kpi-error');
    return;
  }
  grid.classList.remove('kpi-error');

  const total = num(s.total_usuarios);
  const alumnos = num(s.total_alumnos) ?? 0;
  const docentes = num(s.total_maestros) ?? 0;
  const admins = num(s.total_admins) ?? Math.max(0, total - alumnos - docentes);

  // Total: reparto por rol
  const pa = pct(alumnos, total), pd = pct(docentes, total), pad = total ? Math.max(0, 100 - pa - pd) : 0;
  const leyenda = el('div', 'kpi-leyenda');
  [[alumnos, 'alumno', 'alumnos', 'a'], [docentes, 'docente', 'docentes', 'd'], [admins, 'admin', 'admins', 'x']].forEach(([n, uno, varios, c]) => {
    const item = el('span', `kpi-leyenda-item ${c}`);
    item.append(el('i'), document.createTextNode(plural(n, uno, varios)));
    leyenda.append(item);
  });
  poner('stat-total',
    total ? barra([
      { valor: pa, clase: 'a', titulo: `Alumnos ${pa}%` },
      { valor: pd, clase: 'd', titulo: `Docentes ${pd}%` },
      { valor: pad, clase: 'x', titulo: `Administradores ${pad}%` },
    ], `Reparto: ${pa}% alumnos, ${pd}% docentes, ${pad}% administradores`) : el('span', 'kpi-nota', 'Aún no hay usuarios'),
    leyenda);

  // Alumnos: % del total
  poner('stat-alumnos',
    barra([{ valor: pa }], `${pa}% de los usuarios son alumnos`),
    el('span', 'kpi-nota', total ? `${pa}% de los usuarios` : 'Sin usuarios registrados'));

  // Docentes: alumnos por docente
  if (docentes === 0) {
    poner('stat-maestros', el('span', 'kpi-nota aviso', alumnos ? 'Ningún docente para atender a los alumnos' : 'Aún no hay docentes'));
  } else {
    const razon = Math.round((alumnos / docentes) * 10) / 10;
    poner('stat-maestros',
      barra([{ valor: pd }], `${pd}% de los usuarios son docentes`),
      el('span', 'kpi-nota', `${String(razon).replace('.', ',')} ${razon === 1 ? 'alumno' : 'alumnos'} por docente`));
  }

  // Proyectos: activos de los totales y entregas
  const proyectos = num(s.total_proyectos);
  const activos = num(s.proyectos_activos);
  const entregas = num(s.total_entregas);
  if (proyectos != null && activos != null) {
    const pact = pct(activos, proyectos);
    poner('stat-rutas',
      barra([{ valor: pact }], `${activos} de ${proyectos} proyectos activos`),
      el('span', 'kpi-nota', `${activos} de ${proyectos} ${proyectos === 1 ? 'activo' : 'activos'}${entregas != null ? ` · ${plural(entregas, 'entrega', 'entregas')}` : ''}`));
  } else {
    poner('stat-rutas', el('span', 'kpi-nota', entregas != null ? plural(entregas, 'entrega', 'entregas') : 'Sin detalle'));
  }

  // Promedio: nivel con color (solo valores 0–100)
  const prom = num(s.promedio_general);
  if (prom == null || prom === 0 || prom > 100) {
    poner('stat-avg', el('span', 'kpi-nota', entregas ? 'Aún sin entregas calificadas' : 'Aún no hay calificaciones'));
  } else {
    const [, texto, clase] = NIVELES.find(([min]) => prom >= min);
    const chip = el('span', `kpi-nivel ${clase}`, texto);
    const nota = el('span', 'kpi-nota');
    nota.append(chip, document.createTextNode(entregas != null ? `· ${plural(entregas, 'entrega', 'entregas')}` : ''));
    poner('stat-avg', barra([{ valor: Math.round(prom), clase }], `Promedio ${prom} de 100: ${texto}`), nota);
  }
}

// Brillo que sigue al puntero (--gx/--gy ya lo usa panel-animaciones.css)
function brillo() {
  grid.addEventListener('pointermove', (e) => {
    const tarjeta = e.target.closest('.kpi-card');
    if (!tarjeta || e.pointerType !== 'mouse') return;
    const r = tarjeta.getBoundingClientRect();
    tarjeta.style.setProperty('--gx', `${((e.clientX - r.left) / r.width * 100).toFixed(1)}%`);
    tarjeta.style.setProperty('--gy', `${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`);
  });
}

const extras = preparar();
if (extras) {
  brillo();
  document.addEventListener('steam:estadisticas', (e) => pintar(extras, e.detail));
  const previo = window.steamEstadisticas?.['steam:estadisticas'];
  if (previo) pintar(extras, previo);
}
