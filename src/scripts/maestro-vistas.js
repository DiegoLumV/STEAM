// Panel Docente (maestro.html): pestañas internas con el diseño del Panel Administrativo.
// Solo DECORA lo que maestro.js ya pintó (cada vez que vuelve a pintar una tabla): avatar con iniciales, insignias e
// iconos, chips de filtro con contadores, pie «Mostrando X de N» y estados vacíos ilustrados. No cambia cómo se
// califican, guardan o desasignan alumnos: los botones y campos originales se conservan con sus ids y onclick.
// Mueve nodos existentes y escribe con textContent (no vuelve a interpretar como HTML los datos de los alumnos).
// Guarda el nombre original de cada fila en data-nombre (lo usa scripts/maestro-buscador.js).
// Estilos: Css/maestro-vistas.css.

const limpiar = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
const ic = (nombre) => `<i class="ic ic-${nombre}" aria-hidden="true"></i>`;
const SVG = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
  reloj: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  pausa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>',
  todos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  casa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="m9.5 15 2 2 3.5-4"/></svg>',
  espera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 22h14M5 2h14M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/></svg>',
};

/* ── Avatar con iniciales y color estable por persona (como el directorio del administrador) ── */
const COLORES = ['#2f7d5b', '#3a6fa8', '#c2412d', '#7a5a96', '#c29540', '#2a8a7e', '#5b6b2f', '#b0466e'];
function colorDe(semilla) {
  let h = 0;
  for (const c of semilla) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORES[h % COLORES.length];
}
const iniciales = (nombre) => limpiar(nombre).split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';

function ponerAvatar(td, nombre, semilla) {
  if (!td || td.classList.contains('mv-con-avatar')) return;
  td.dataset.nombre = nombre;
  const av = document.createElement('span');
  av.className = 'mv-avatar';
  av.setAttribute('aria-hidden', 'true');
  av.style.setProperty('--av', colorDe(semilla || nombre));
  av.textContent = iniciales(nombre);
  td.classList.add('mv-con-avatar');
  td.prepend(av);
}

function insignia(clase, svg, texto) {
  const s = document.createElement('span');
  s.className = `mv-pill ${clase}`;
  s.innerHTML = svg;                                     // icono fijo
  s.appendChild(document.createTextNode(texto));
  return s;
}

function iconoEnBoton(boton, nombre) {
  if (!boton || boton.classList.contains('mv-btn-icono')) return;
  boton.classList.add('mv-btn-icono');
  boton.insertAdjacentHTML('afterbegin', ic(nombre));
}

/* ── Estado vacío ilustrado ── */
const ILUS = {
  alumnos: `<svg class="mv-ilus" viewBox="0 0 132 96" fill="none" aria-hidden="true">
      <rect x="14" y="58" width="104" height="30" rx="10" fill="rgba(47,125,91,.08)"/>
      <g class="flota"><circle cx="48" cy="34" r="13" fill="rgba(58,111,168,.18)" stroke="#3a6fa8" stroke-width="2.5"/><path d="M28 70a20 20 0 0 1 40 0" stroke="#3a6fa8" stroke-width="2.5" stroke-linecap="round"/></g>
      <g class="flota d2"><circle cx="86" cy="30" r="11" fill="rgba(47,125,91,.18)" stroke="#2f7d5b" stroke-width="2.5"/><path d="M69 64a17 17 0 0 1 34 0" stroke="#2f7d5b" stroke-width="2.5" stroke-linecap="round"/></g>
      <path class="brilla" d="M112 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#c29540"/>
    </svg>`,
  entregas: `<svg class="mv-ilus" viewBox="0 0 132 96" fill="none" aria-hidden="true">
      <path d="M22 54l14-26h60l14 26v26a6 6 0 0 1-6 6H28a6 6 0 0 1-6-6z" fill="rgba(47,125,91,.08)" stroke="#2f7d5b" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M22 54h26l4 8h28l4-8h26" stroke="#2f7d5b" stroke-width="2.5" stroke-linejoin="round"/>
      <g class="flota"><path d="M52 34l14-11 14 11v14H52z" fill="rgba(58,111,168,.16)" stroke="#3a6fa8" stroke-width="2.5" stroke-linejoin="round"/><path d="M62 48v-7h8v7" stroke="#3a6fa8" stroke-width="2.5"/></g>
      <path class="brilla" d="M104 12l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#c29540"/>
      <path class="brilla" style="animation-delay:.9s" d="M26 18l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#7eb1e6"/>
    </svg>`,
};
function estadoVacio(td, tipo, titulo, texto, boton) {
  if (!td || td.dataset.mvVacio) return;
  td.dataset.mvVacio = '1';
  td.classList.add('mv-vacio-td');
  const caja = document.createElement('div');
  caja.className = 'mv-vacio';
  caja.innerHTML = ILUS[tipo];                         // ilustración fija
  const h = document.createElement('h4');
  h.textContent = titulo;
  const p = document.createElement('p');
  p.textContent = texto;
  caja.append(h, p);
  if (boton) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-classroom-dark';
    b.innerHTML = ic(boton.icono);
    b.appendChild(document.createTextNode(boton.texto));
    b.addEventListener('click', boton.accion);
    caja.appendChild(b);
  }
  td.replaceChildren(caja);
}

/* ═════ Mis alumnos ═════ */
const v = (id) => (document.getElementById(id)?.value || '').trim();
const sinFiltros = () => !v('globalSearchInput') && !v('searchInput') && !v('filterStudentCourse') && !v('filterStudentEntrega');
const filasDe = (tbody) => [...tbody.rows].filter((tr) => tr.cells.length > 1);
let totales = { todos: 0, entregaron: 0, pendientes: 0 };

function decorarAlumnos() {
  const tbody = document.getElementById('alumnosTableBody');
  if (!tbody) return;
  const filas = filasDe(tbody);
  if (!filas.length) {
    const td = tbody.querySelector('td.table-empty');
    const filtrando = !sinFiltros();
    estadoVacio(td, 'alumnos',
      filtrando ? 'Ningún alumno coincide' : 'Aún no tienes alumnos',
      filtrando ? 'Prueba con otro nombre, otro curso u otro filtro de entrega.' : 'Asigna estudiantes a tus cursos para seguir su avance en el simulador 3D y calificar sus casas.',
      filtrando ? null : { icono: 'sonrisa', texto: 'Asignar alumno', accion: () => document.getElementById('btnAddUser')?.click() });
  }
  filas.forEach((tr) => {
    const [cNombre, , , cEstado, cEntrega, cCalif, cAcciones] = tr.cells;
    const nombre = limpiar(cNombre?.querySelector('div')?.textContent);
    ponerAvatar(cNombre, nombre);   // mismo color que en Entregas (se calcula con el nombre)
    // Estado: texto → insignia con icono
    if (cEstado && !cEstado.dataset.mv) {
      cEstado.dataset.mv = '1';
      // Estados sin etiqueta en maestro.js llegan crudos («sin_iniciar»): se muestran legibles («Sin iniciar»)
      const crudo = limpiar(cEstado.textContent).replace(/_/g, ' ');
      const t = crudo.charAt(0).toUpperCase() + crudo.slice(1);
      const tipo = /entreg|complet|termin|calific/i.test(t) ? ['ok', SVG.check] : /progreso|curso|activo/i.test(t) ? ['proceso', SVG.reloj] : ['neutro', SVG.pausa];
      cEstado.replaceChildren(insignia(tipo[0], tipo[1], t || 'En progreso'));
    }
    // Calificación pendiente → insignia
    const pend = cCalif?.querySelector('span');
    if (pend && !cCalif.querySelector('input') && !cCalif.dataset.mv) {
      cCalif.dataset.mv = '1';
      cCalif.replaceChildren(insignia('espera', SVG.espera, limpiar(pend.textContent) || 'Pendiente'));
    }
    // Botones con icono
    cAcciones?.querySelectorAll('button').forEach((b) => {
      const t = limpiar(b.textContent);
      iconoEnBoton(b, /desasignar/i.test(t) ? 'basura' : /simulador|casa/i.test(t) ? 'casa' : /guardar/i.test(t) ? 'check' : 'flecha-arriba');
    });
    void cEntrega;
  });

  // Contadores (solo con la lista completa, sin filtros)
  if (sinFiltros()) {
    const entregaron = filas.filter((tr) => tr.cells[4]?.querySelector('.estado-entregado')).length;
    totales = { todos: filas.length, entregaron, pendientes: filas.length - entregaron };
  }
  pintarChips();
  pintarPie(filas.length);
}

const CHIPS = [
  { valor: '', texto: 'Todos', clave: 'todos', svg: SVG.todos },
  { valor: 'entregado', texto: 'Entregaron', clave: 'entregaron', svg: SVG.casa },
  { valor: 'pendiente', texto: 'Sin entregar', clave: 'pendientes', svg: SVG.espera },
];
let cajaChips = null;
function crearChips() {
  const select = document.getElementById('filterStudentEntrega');
  const toolbar = document.querySelector('#tab-alumnos .table-toolbar');
  if (!select || !toolbar || cajaChips) return;
  select.classList.add('mv-oculto');
  select.setAttribute('aria-hidden', 'true');
  select.tabIndex = -1;
  cajaChips = document.createElement('div');
  cajaChips.className = 'mv-chips';
  cajaChips.setAttribute('role', 'group');
  cajaChips.setAttribute('aria-label', 'Filtrar por entrega');
  CHIPS.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mv-chip';
    b.dataset.valor = c.valor;
    b.innerHTML = c.svg;                                    // icono fijo
    b.appendChild(document.createTextNode(c.texto));
    const n = document.createElement('span');
    n.className = 'mv-num';
    b.appendChild(n);
    b.addEventListener('click', () => {
      select.value = c.valor;
      select.dispatchEvent(new Event('change'));          // usa el filtro que ya existe en maestro.js
      pintarChips();
    });
    cajaChips.appendChild(b);
  });
  toolbar.insertAdjacentElement('afterend', cajaChips);
}
function pintarChips() {
  if (!cajaChips) return;
  const actual = v('filterStudentEntrega');
  cajaChips.querySelectorAll('.mv-chip').forEach((b) => {
    const c = CHIPS.find((x) => x.valor === b.dataset.valor);
    b.setAttribute('aria-pressed', String(b.dataset.valor === actual));
    b.querySelector('.mv-num').textContent = totales[c.clave];
  });
}

let pie = null;
function pintarPie(mostrados) {
  const tarjeta = document.querySelector('#tab-alumnos .classroom-table-card');
  if (!tarjeta) return;
  if (!pie) {
    pie = document.createElement('div');
    pie.className = 'mv-pie';
    pie.setAttribute('aria-live', 'polite');
    tarjeta.appendChild(pie);
  }
  const b = (n) => { const e = document.createElement('b'); e.textContent = n; return e; };
  const total = Math.max(totales.todos, mostrados);
  const texto = document.createElement('span');
  texto.append('Mostrando ', b(mostrados), ` de ${total} ${total === 1 ? 'alumno' : 'alumnos'}`);
  pie.replaceChildren(texto);
}

/* ═════ Entregas ═════ */
function decorarEntregas() {
  const tbody = document.getElementById('entregasTableBody');
  if (!tbody) return;
  const filas = filasDe(tbody);
  if (!filas.length) {
    estadoVacio(tbody.querySelector('td.table-empty'), 'entregas', 'Aún no hay casas entregadas',
      'Cuando un alumno entregue su casa 3D desde el simulador aparecerá aquí para que la revises y la califiques.',
      { icono: 'sonrisa', texto: 'Ver mis alumnos', accion: () => window.switchTab?.('tab-alumnos') });
  }
  filas.forEach((tr) => {
    const td = tr.cells[0];
    ponerAvatar(td, limpiar(td?.textContent));
    tr.cells[tr.cells.length - 1]?.querySelectorAll('button').forEach((b) => iconoEnBoton(b, /guardar/i.test(b.textContent) ? 'check' : 'casa'));
  });
}

/* ═════ Encabezados con icono ═════ */
const ICONOS_CAB = {
  'tab-alumnos': ['', SVG.todos],
  'tab-cursos': ['azul', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>'],
  'tab-entregas': ['ambar', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/></svg>'],
  'general-section': ['morado', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>'],
};
function encabezados() {
  Object.entries(ICONOS_CAB).forEach(([id, [color, svg]]) => {
    const area = document.querySelector(`#${id} .table-title-area`);
    if (!area || area.parentElement.classList.contains('mv-cab')) return;
    const cab = document.createElement('div');
    cab.className = 'mv-cab';
    const icono = document.createElement('span');
    icono.className = `mv-cab-icono ${color}`;
    icono.setAttribute('aria-hidden', 'true');
    icono.innerHTML = svg;                                  // icono fijo
    area.replaceWith(cab);
    cab.append(icono, area);
  });
}

/* ── Vigilar las tablas: maestro.js las vuelve a pintar al cargar, filtrar o calificar ── */
function vigilar(id, fn) {
  const el = document.getElementById(id);
  if (!el) return;
  new MutationObserver(fn).observe(el, { childList: true });
  fn();
}

encabezados();
crearChips();
vigilar('alumnosTableBody', decorarAlumnos);
vigilar('entregasTableBody', decorarEntregas);
