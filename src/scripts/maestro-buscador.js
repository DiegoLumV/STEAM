// Panel Docente (maestro.html): buscador superior con resultados al instante, tolerante a acentos y errores de
// escritura (la misma idea que los del Panel Administrativo y del alumno; comparación en busqueda-difusa.js).
// Busca secciones y acciones del panel, tus alumnos, sus entregas y tus cursos.
// No pide datos al servidor: lee lo que maestro.js ya pintó. Ojo: maestro.js filtra la tabla de alumnos mientras
// se escribe en este mismo buscador, así que la lista de alumnos se guarda cuando la tabla se pinta SIN filtros.
// Al elegir un resultado se limpia el buscador (la tabla vuelve completa), se cambia de pestaña con
// window.switchTab y se resalta lo encontrado. Estilos: Css/panel-animaciones.css («Buscador con resultados»).
// El atajo Ctrl+K / «/» ya lo pone panel-animaciones.js.
import { normalizar, puntuar } from './busqueda-difusa.js';

const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const ir = (pestana) => window.switchTab?.(pestana);
const abrir = (pagina) => { window.location.href = pagina; };
const limpiar = (texto) => (texto ?? '').replace(/\s+/g, ' ').trim();
const textoDe = (el, selector) => limpiar(el?.querySelector(selector)?.textContent);
const clic = (id) => document.getElementById(id)?.click();

/* ── Secciones del panel y acciones ── */
const SECCIONES = [
  { titulo: 'Inicio', sub: 'Resumen del grupo y gráficas', claves: 'inicio resumen panel principal tablero graficas estadisticas', icono: 'seccion', accion: () => ir('tab-inicio') },
  { titulo: 'Mis alumnos', sub: 'Lista, avance y calificaciones', claves: 'alumnos estudiantes lista grupo avance progreso', icono: 'seccion', accion: () => ir('tab-alumnos') },
  { titulo: 'Mis proyectos / Cursos', sub: 'Cursos que impartes', claves: 'cursos proyectos materias grupos rutas', icono: 'seccion', accion: () => ir('tab-cursos') },
  { titulo: 'Revisar entregas', sub: 'Casas 3D entregadas para calificar', claves: 'entregas examen revisar calificar casa 3d notas evaluacion', icono: 'seccion', accion: () => ir('tab-entregas') },
  { titulo: 'Calendario y fechas', sub: 'Fechas importantes del curso', claves: 'calendario fechas agenda entrega limite', icono: 'seccion', accion: () => ir('tab-calendario') },
  { titulo: 'Simuladores 3D', sub: 'Catálogo de proyectos STEAM', claves: 'simuladores 3d catalogo proyectos retos', icono: 'seccion', accion: () => ir('tab-catalogo') },
  { titulo: 'Asignar alumno', sub: 'Agregar un alumno a un curso', claves: 'asignar agregar inscribir nuevo alumno', icono: 'accion', accion: () => clic('btnAddUser') },
  { titulo: 'Actividad reciente', sub: 'Abre las notificaciones', claves: 'actividad notificaciones avisos campana', icono: 'aviso', accion: () => clic('btnNotifications') },
  { titulo: 'Ver lecciones', sub: 'Módulos del curso', claves: 'lecciones modulos clases ruta aprendizaje', icono: 'pagina', accion: () => abrir('learn.html') },
  { titulo: 'Página de inicio', sub: 'Portada de STEAM', claves: 'portada inicio pagina principal home', icono: 'pagina', accion: () => abrir('index.html') },
];
const ACCESOS_RAPIDOS = ['Revisar entregas', 'Mis alumnos', 'Asignar alumno', 'Mis proyectos / Cursos'];

/* ── Resaltar lo encontrado ── */
function destacar(el, clase) {
  if (!el?.isConnected) return;
  el.scrollIntoView({ block: 'center', behavior: reducirMovimiento.matches ? 'auto' : 'smooth' });
  el.classList.remove(clase);
  void el.offsetWidth; // reinicia la animación
  el.classList.add(clase);
}
// Cambia de pestaña y resalta; el elemento se busca DESPUÉS (la tabla de alumnos se vuelve a pintar al limpiar el filtro)
const verEn = (pestana, buscarEl, clase) => {
  ir(pestana);
  requestAnimationFrame(() => requestAnimationFrame(() => destacar(buscarEl(), clase)));
};
const filas = (tbody) => [...document.querySelectorAll(`${tbody} tr`)].filter((tr) => tr.cells.length > 1 && !tr.querySelector('.table-empty'));
// Nombre de la primera celda: data-nombre (lo pone maestro-vistas.js; el avatar agrega las iniciales al texto)
const nombreDe = (td) => limpiar(td?.dataset.nombre || td?.querySelector('div')?.textContent || td?.textContent);
const filaDe = (tbody, nombre) => () => filas(tbody).find((tr) => nombreDe(tr.cells[0]) === nombre);

/* ── Alumnos: se guardan cuando la tabla se pinta sin ningún filtro ── */
let alumnosGuardados = [];
function sinFiltros() {
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  return !v('globalSearchInput') && !v('searchInput') && !v('filterStudentCourse') && !v('filterStudentEntrega');
}
function guardarAlumnos() {
  if (!sinFiltros()) return;
  alumnosGuardados = filas('#alumnosTableBody').map((tr) => {
    const celda = tr.cells[0];
    const nombre = nombreDe(celda);
    const email = limpiar(celda?.querySelectorAll('div')[1]?.textContent);
    const curso = textoDe(tr, '.curso-pill');
    const avance = limpiar([...tr.querySelectorAll('span')].map((s) => s.textContent).find((t) => /^\d+%$/.test(t.trim())));
    return { nombre, email, curso, avance };
  }).filter((a) => a.nombre);
}
function vigilarTablaAlumnos() {
  const tbody = document.getElementById('alumnosTableBody');
  if (!tbody) return;
  new MutationObserver(guardarAlumnos).observe(tbody, { childList: true });
  guardarAlumnos();
}

function deLaPagina() {
  const items = [];
  alumnosGuardados.forEach((a) => {
    items.push({
      grupo: 'Alumnos', titulo: a.nombre, icono: 'alumno',
      sub: [a.email, a.curso, a.avance && `Avance ${a.avance}`].filter(Boolean).join(' · '),
      textos: [a.nombre, `${a.email} ${a.curso}`],
      accion: () => verEn('tab-alumnos', filaDe('#alumnosTableBody', a.nombre), 'fila-destacada'),
    });
  });
  filas('#entregasTableBody').forEach((tr) => {
    const nombre = nombreDe(tr.cells[0]);
    if (!nombre) return;
    const estado = textoDe(tr, '.status-pill');
    items.push({
      grupo: 'Entregas', titulo: `Entrega de ${nombre}`, icono: 'entrega',
      sub: [estado, limpiar(tr.cells[2]?.textContent)].filter(Boolean).join(' · '),
      textos: [nombre, `entrega ${estado}`],
      accion: () => verEn('tab-entregas', filaDe('#entregasTableBody', nombre), 'fila-destacada'),
    });
  });
  document.querySelectorAll('#cursosCardsContainer .course-card-item').forEach((tarjeta) => {
    const titulo = textoDe(tarjeta, '.course-card-title');
    if (!titulo) return;
    items.push({
      grupo: 'Cursos', titulo, icono: 'curso',
      sub: [textoDe(tarjeta, '.course-status-badge'), textoDe(tarjeta, '.course-meta-text')].filter(Boolean).join(' · '),
      textos: [titulo, textoDe(tarjeta, '.course-desc')],
      accion: () => verEn('tab-cursos', () => tarjeta, 'tarjeta-destacada'),
    });
  });
  return items;
}

/* ── Búsqueda ── */
const LIMITE_POR_GRUPO = { 'Secciones y acciones': 4, Alumnos: 5, Entregas: 4, Cursos: 3 };

function buscar(consultaOriginal) {
  const consulta = normalizar(consultaOriginal);
  if (!consulta) {
    const items = ACCESOS_RAPIDOS.map((t) => SECCIONES.find((s) => s.titulo === t)).filter(Boolean);
    return { grupos: [{ nombre: 'Accesos rápidos', items }], total: items.length, aproximado: false };
  }
  const indice = [...SECCIONES.map((s) => ({ ...s, grupo: 'Secciones y acciones', textos: [s.titulo, s.claves] })), ...deLaPagina()];
  const encontrados = [];
  for (const item of indice) {
    let mejor = null;
    item.textos.forEach((t, i) => {
      const r = puntuar(consulta, normalizar(t));
      if (!r) return;
      const puntos = r.puntos * (i === 0 ? 1 : 0.85); // el título pesa más
      if (!mejor || puntos > mejor.puntos) mejor = { puntos, aproximado: r.aproximado };
    });
    if (mejor) encontrados.push({ ...item, ...mejor });
  }
  // Si algo coincide tal cual, no se mezclan los parecidos
  const hayExactos = encontrados.some((e) => !e.aproximado);
  const validos = hayExactos ? encontrados.filter((e) => !e.aproximado) : encontrados;
  validos.sort((a, b) => b.puntos - a.puntos);
  const grupos = [];
  for (const nombre of Object.keys(LIMITE_POR_GRUPO)) {
    const items = validos.filter((e) => e.grupo === nombre).slice(0, LIMITE_POR_GRUPO[nombre]);
    if (items.length) grupos.push({ nombre, items });
  }
  grupos.sort((a, b) => b.items[0].puntos - a.items[0].puntos); // Enter abre lo más parecido
  const mostrados = grupos.flatMap((g) => g.items);
  return { grupos, total: mostrados.length, aproximado: mostrados.length > 0 && mostrados.every((e) => e.aproximado) };
}

/* ── Cuadro de resultados ── */
const ICONOS = {
  seccion: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  pagina: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  accion: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  aviso: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  alumno: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  entrega: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/>',
  curso: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
};

// Título con la parte que coincide resaltada (solo si coincide tal cual)
function tituloResaltado(titulo, consulta) {
  const span = document.createElement('span');
  span.className = 'res-titulo';
  const normal = normalizar(titulo);
  const q = normalizar(consulta);
  const posicion = q ? normal.indexOf(q) : -1;
  if (posicion < 0 || normal.length !== titulo.length) {
    span.textContent = titulo;
    return span;
  }
  const marca = document.createElement('mark');
  marca.textContent = titulo.slice(posicion, posicion + q.length);
  span.append(titulo.slice(0, posicion), marca, titulo.slice(posicion + q.length));
  return span;
}

function iniciarBuscador() {
  const buscador = document.getElementById('globalSearchInput');
  const envoltura = buscador?.closest('.topbar-search-wrapper');
  if (!buscador || !envoltura) return;

  const panel = document.createElement('div');
  panel.className = 'buscador-resultados';
  panel.id = 'buscadorResultados';
  panel.setAttribute('role', 'listbox');
  panel.setAttribute('aria-label', 'Resultados de la búsqueda');
  panel.hidden = true;
  envoltura.appendChild(panel);
  buscador.setAttribute('role', 'combobox');
  buscador.setAttribute('aria-autocomplete', 'list');
  buscador.setAttribute('aria-controls', panel.id);
  buscador.setAttribute('aria-expanded', 'false');
  buscador.setAttribute('autocomplete', 'off');
  buscador.placeholder = 'Buscar alumnos, entregas, cursos o secciones…';

  let opciones = [];
  let elegido = -1;
  let silencio = false;

  const cerrar = () => {
    panel.hidden = true;
    buscador.setAttribute('aria-expanded', 'false');
    buscador.removeAttribute('aria-activedescendant');
    elegido = -1;
  };
  const marcar = (i) => {
    opciones.forEach((o, k) => o.el.classList.toggle('activo', k === i));
    elegido = i;
    const actual = opciones[i];
    if (actual) {
      buscador.setAttribute('aria-activedescendant', actual.el.id);
      actual.el.scrollIntoView({ block: 'nearest' });
    }
  };
  const elegir = (i) => {
    const opcion = opciones[i];
    if (!opcion) return;
    cerrar();
    // Limpia el buscador y avisa a maestro.js para que la tabla de alumnos vuelva a mostrarse completa
    buscador.value = '';
    silencio = true;
    buscador.dispatchEvent(new Event('input', { bubbles: true }));
    silencio = false;
    buscador.blur();
    setTimeout(() => opcion.item.accion(), 0); // después del clic (si abre algo, ese clic ya no lo cierra)
  };

  const pintar = () => {
    if (silencio) return;
    const consulta = buscador.value;
    const { grupos, total, aproximado } = buscar(consulta);
    panel.replaceChildren();
    opciones = [];
    if (aproximado) {
      const aviso = document.createElement('div');
      aviso.className = 'res-aviso';
      aviso.textContent = `Resultados parecidos a «${consulta.trim()}»`;
      panel.appendChild(aviso);
    }
    if (!total) {
      const vacio = document.createElement('div');
      vacio.className = 'res-vacio';
      vacio.textContent = `Sin resultados para «${consulta.trim()}». Prueba con otra palabra.`;
      panel.appendChild(vacio);
    }
    let n = 0;
    grupos.forEach((grupo) => {
      const titulo = document.createElement('div');
      titulo.className = 'res-grupo';
      titulo.textContent = grupo.nombre;
      panel.appendChild(titulo);
      grupo.items.forEach((item) => {
        const fila = document.createElement('div');
        fila.className = 'res-item';
        fila.id = `res-${n}`;
        fila.setAttribute('role', 'option');
        fila.style.setProperty('--i', n);
        const icono = document.createElement('span');
        icono.className = `res-icono res-${item.icono}`;
        icono.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[item.icono]}</svg>`; // íconos fijos, sin datos del usuario
        const texto = document.createElement('span');
        texto.className = 'res-texto';
        const sub = document.createElement('span');
        sub.className = 'res-sub';
        sub.textContent = item.sub;
        texto.append(tituloResaltado(item.titulo, consulta), sub);
        const pista = document.createElement('span');
        pista.className = 'res-ir';
        pista.setAttribute('aria-hidden', 'true');
        pista.textContent = 'Enter ↵';
        fila.append(icono, texto, pista);
        const indiceOpcion = n;
        fila.addEventListener('pointerdown', (e) => e.preventDefault()); // que el buscador no pierda el foco antes del clic
        fila.addEventListener('click', () => elegir(indiceOpcion));
        fila.addEventListener('pointermove', () => { if (elegido !== indiceOpcion) marcar(indiceOpcion); });
        panel.appendChild(fila);
        opciones.push({ el: fila, item });
        n += 1;
      });
    });
    const pie = document.createElement('div');
    pie.className = 'res-pie';
    pie.innerHTML = '<span><kbd>↑</kbd><kbd>↓</kbd> moverse</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> cerrar</span>';
    panel.appendChild(pie);
    panel.hidden = false;
    buscador.setAttribute('aria-expanded', 'true');
    marcar(opciones.length ? 0 : -1);
  };

  buscador.addEventListener('focus', pintar);
  buscador.addEventListener('input', pintar);
  buscador.addEventListener('keydown', (e) => {
    if (panel.hidden) return;
    if (e.key === 'ArrowDown' && opciones.length) { e.preventDefault(); marcar((elegido + 1) % opciones.length); }
    else if (e.key === 'ArrowUp' && opciones.length) { e.preventDefault(); marcar((elegido - 1 + opciones.length) % opciones.length); }
    else if (e.key === 'Enter' && elegido >= 0) { e.preventDefault(); elegir(elegido); }
    else if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } // el primer Esc cierra los resultados; el segundo sale
  });
  buscador.addEventListener('blur', () => setTimeout(cerrar, 120));
}

vigilarTablaAlumnos();
iniciarBuscador();
