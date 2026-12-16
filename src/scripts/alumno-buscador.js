// Panel del alumno: buscador superior con resultados al instante, tolerante a acentos y errores de escritura
// (la misma idea que el del Panel Administrativo, scripts/panel-buscador.js).
// Busca secciones y páginas, tus proyectos, metas pendientes, calificaciones, actividad y las lecciones del curso.
// No pide datos nuevos al servidor: lee lo que alumno.js ya pintó en la página, y los módulos y lecciones
// directamente de learn.html (así siempre coinciden con esa página). Al elegir un resultado usa window.switchTab
// (de alumno.js) y resalta lo encontrado, o abre la página. Estilos en Css/alumno-animaciones.css (sección "Buscador").
import { normalizar, puntuar } from './busqueda-difusa.js';

const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const ir = (pestana) => window.switchTab?.(pestana);
const abrir = (pagina) => { window.location.href = pagina; };
const limpiar = (texto) => (texto ?? '').replace(/\s+/g, ' ').trim();
const textoDe = (el, selector) => limpiar(el.querySelector(selector)?.textContent);

/* ── Secciones del panel y páginas ── */
const SECCIONES = [
  { titulo: 'Inicio', sub: 'Resumen de tu avance', claves: 'inicio resumen panel principal tablero graficas', icono: 'seccion', accion: () => ir('tab-inicio') },
  { titulo: 'Mis proyectos', sub: 'Proyectos en los que estás inscrito', claves: 'mis proyectos cursos inscrito inscripcion', icono: 'seccion', accion: () => ir('tab-mis-proyectos') },
  { titulo: 'Pendientes', sub: 'Metas para la entrega final', claves: 'pendientes metas objetivos tareas requisitos muros puertas ventanas', icono: 'seccion', accion: () => ir('tab-pendientes') },
  { titulo: 'Mis calificaciones', sub: 'Notas y actividad reciente', claves: 'calificaciones notas boleta resultados historial actividad evaluacion', icono: 'seccion', accion: () => ir('tab-calificaciones') },
  { titulo: 'Mi perfil', sub: 'Tus datos en la plataforma', claves: 'perfil cuenta correo carrera datos privacidad', icono: 'seccion', accion: () => ir('tab-perfil') },
  { titulo: 'Abrir Simulador 3D', sub: 'Construye y entrega tu casa', claves: 'simulador 3d construir casa examen obra entrega', icono: 'pagina', accion: () => abrir('sandbox.html') },
  { titulo: 'Ir a Lecciones', sub: 'Módulos del curso', claves: 'lecciones curso modulos aprender estudiar clases', icono: 'pagina', accion: () => abrir('learn.html') },
  { titulo: 'Explorar proyectos', sub: 'Catálogo de proyectos STEAM', claves: 'explorar catalogo inscribirme nuevos proyectos retos', icono: 'seccion', accion: () => ir('tab-explorar') },
  { titulo: 'Foro de preguntas', sub: 'Dudas y respuestas con tus compañeros', claves: 'foro preguntas dudas cuestionario comunidad', icono: 'pagina', accion: () => abrir('cuestionario.html') },
  { titulo: 'Actividad reciente', sub: 'Abre tus notificaciones', claves: 'notificaciones avisos actividad campana', icono: 'accion', accion: () => document.getElementById('btnNotifications')?.click() },
];
// Lo que se muestra al enfocar el buscador sin haber escrito nada
const ACCESOS_RAPIDOS = ['Abrir Simulador 3D', 'Ir a Lecciones', 'Mis proyectos', 'Mis calificaciones'];

/* ── Lo que ya está en la página (lo pintó alumno.js): proyectos, metas, calificaciones y actividad ── */
function destacar(el, clase) {
  if (!el?.isConnected) return;
  el.scrollIntoView({ block: 'center', behavior: reducirMovimiento.matches ? 'auto' : 'smooth' });
  el.classList.remove(clase);
  void el.offsetWidth; // reinicia la animación
  el.classList.add(clase);
}
const verEn = (pestana, el, clase) => {
  ir(pestana);
  requestAnimationFrame(() => destacar(el, clase));
};
// Filas reales de una tabla (sin la fila de "cargando" o "sin datos")
const filas = (tbody) => [...document.querySelectorAll(`${tbody} tr`)].filter((tr) => tr.cells.length > 1 && !tr.querySelector('.table-empty'));

function deLaPagina() {
  const items = [];
  document.querySelectorAll('#alumnoProyectosCards .course-card-item').forEach((tarjeta) => {
    const titulo = textoDe(tarjeta, '.course-card-title');
    if (!titulo) return;
    const avance = textoDe(tarjeta, '.course-progress-label span:last-child');
    items.push({
      grupo: 'Mis proyectos', titulo, icono: 'proyecto',
      sub: [textoDe(tarjeta, '.course-status-badge'), avance && `Avance ${avance}`].filter(Boolean).join(' · '),
      textos: [titulo, textoDe(tarjeta, '.course-desc')],
      accion: () => verEn('tab-mis-proyectos', tarjeta, 'tarjeta-destacada'),
    });
  });
  document.querySelectorAll('#objetivosListaContainer .mt-meta').forEach((meta) => {
    const titulo = textoDe(meta, '.mt-titulo');
    if (!titulo) return;
    items.push({
      grupo: 'Pendientes', titulo, icono: 'pendiente',
      sub: [textoDe(meta, '.mt-estado'), textoDe(meta, '.mt-pie span')].filter(Boolean).join(' · '),
      textos: [titulo, textoDe(meta, '.mt-texto')],
      accion: () => verEn('tab-pendientes', meta, 'tarjeta-destacada'),
    });
  });
  document.querySelectorAll('#calificacionesTableBody .cf-item').forEach((item) => {
    const practica = textoDe(item, '.cf-practica');
    if (!practica) return;
    const curso = textoDe(item, '.cf-curso');
    const nota = item.querySelector('.cf-nota-cifra') ? `${textoDe(item, '.cf-nota-cifra strong')}/100` : textoDe(item, '.cf-revision');
    items.push({
      grupo: 'Calificaciones', titulo: practica, icono: 'calificacion',
      sub: [curso, nota].filter(Boolean).join(' · '),
      textos: [practica, curso],
      accion: () => verEn('tab-calificaciones', item, 'tarjeta-destacada'),
    });
  });
  filas('#alumnoActividadTableBody').forEach((tr) => {
    const [fecha, evento] = [...tr.cells].map((c) => limpiar(c.textContent));
    items.push({
      grupo: 'Actividad', titulo: evento, sub: fecha, icono: 'actividad',
      textos: [evento],
      accion: () => verEn('tab-calificaciones', tr, 'fila-destacada'),
    });
  });
  return items;
}

/* ── Módulos y lecciones: se leen de learn.html una sola vez (sin ejecutar su código) ── */
const lecciones = { items: [], pendiente: null, listas: false };
function cargarLecciones() {
  if (lecciones.listas || lecciones.pendiente) return lecciones.pendiente || Promise.resolve();
  lecciones.pendiente = fetch('learn.html')
    .then((r) => (r.ok ? r.text() : ''))
    .then((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('.module-section[id]').forEach((seccion) => {
        const modulo = textoDe(seccion, '.module-title').replace(/\.$/, '');
        if (!modulo) return;
        const temas = textoDe(seccion, '.module-subtitle');
        const destino = `learn.html#${encodeURIComponent(seccion.id)}`;
        lecciones.items.push({
          grupo: 'Lecciones', titulo: modulo, icono: 'modulo',
          sub: [textoDe(seccion, '.module-badge'), temas].filter(Boolean).join(' · '),
          textos: [modulo, temas],
          accion: () => abrir(destino),
        });
        seccion.querySelectorAll('.node-col').forEach((nodo) => {
          const titulo = textoDe(nodo, '.sub-title');
          if (!titulo) return;
          lecciones.items.push({
            grupo: 'Lecciones', titulo, icono: 'leccion',
            sub: [textoDe(nodo, '.sub-line'), modulo].filter(Boolean).join(' · '),
            textos: [titulo, modulo],
            accion: () => abrir(destino),
          });
        });
      });
    })
    .catch(() => {})
    .finally(() => { lecciones.listas = true; lecciones.pendiente = null; });
  return lecciones.pendiente;
}

/* ── Búsqueda ── */
const LIMITE_POR_GRUPO = { 'Secciones y páginas': 4, 'Mis proyectos': 4, Pendientes: 3, Lecciones: 5, Calificaciones: 3, Actividad: 3 };

function buscar(consultaOriginal) {
  const consulta = normalizar(consultaOriginal);
  if (!consulta) {
    const items = ACCESOS_RAPIDOS.map((t) => SECCIONES.find((s) => s.titulo === t)).filter(Boolean);
    return { grupos: [{ nombre: 'Accesos rápidos', items }], total: items.length, aproximado: false };
  }
  const indice = [
    ...SECCIONES.map((s) => ({ ...s, grupo: 'Secciones y páginas', textos: [s.titulo, s.claves] })),
    ...deLaPagina(),
    ...lecciones.items,
  ];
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
  // Si algo coincide tal cual, no se mezclan los parecidos (p. ej. "cabana" no debe traer "campana").
  const hayExactos = encontrados.some((e) => !e.aproximado);
  const validos = hayExactos ? encontrados.filter((e) => !e.aproximado) : encontrados;
  validos.sort((a, b) => b.puntos - a.puntos);
  const grupos = [];
  for (const nombre of Object.keys(LIMITE_POR_GRUPO)) {
    const items = validos.filter((e) => e.grupo === nombre).slice(0, LIMITE_POR_GRUPO[nombre]);
    if (items.length) grupos.push({ nombre, items });
  }
  // El grupo con la mejor coincidencia va primero, así Enter abre lo más parecido a lo escrito
  grupos.sort((a, b) => b.items[0].puntos - a.items[0].puntos);
  const mostrados = grupos.flatMap((g) => g.items);
  return { grupos, total: mostrados.length, aproximado: mostrados.length > 0 && mostrados.every((e) => e.aproximado) };
}

/* ── Cuadro de resultados ── */
const ICONOS = {
  seccion: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  pagina: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  accion: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  proyecto: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  pendiente: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  calificacion: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
  actividad: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  modulo: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  leccion: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
};

// Título con la parte que coincide resaltada (solo cuando coincide tal cual; con errores no se resalta).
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

  let opciones = [];
  let elegido = -1;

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
    buscador.value = '';
    buscador.blur();
    // Después del clic: si la acción abre algo (p. ej. las notificaciones), ese mismo clic ya no lo cierra.
    setTimeout(() => opcion.item.accion(), 0);
  };

  const pintar = () => {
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
      vacio.textContent = lecciones.pendiente ? 'Buscando…' : `Sin resultados para «${consulta.trim()}». Prueba con otra palabra.`;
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

  buscador.addEventListener('focus', () => {
    pintar();
    cargarLecciones().then(() => { if (document.activeElement === buscador && buscador.value) pintar(); });
  });
  buscador.addEventListener('input', pintar);
  buscador.addEventListener('keydown', (e) => {
    if (panel.hidden) return;
    if (e.key === 'ArrowDown' && opciones.length) { e.preventDefault(); marcar((elegido + 1) % opciones.length); }
    else if (e.key === 'ArrowUp' && opciones.length) { e.preventDefault(); marcar((elegido - 1 + opciones.length) % opciones.length); }
    else if (e.key === 'Enter' && elegido >= 0) { e.preventDefault(); elegir(elegido); }
    else if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } // el primer Esc cierra los resultados; el segundo sale del buscador
  });
  buscador.addEventListener('blur', () => setTimeout(cerrar, 120));

  // Atajo: Ctrl+K (⌘K en Mac) o "/" para buscar; Esc para salir
  const tecla = document.createElement('kbd');
  tecla.className = 'buscador-atajo';
  tecla.setAttribute('aria-hidden', 'true');
  tecla.textContent = /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  envoltura.appendChild(tecla);
  buscador.setAttribute('aria-keyshortcuts', 'Control+K /');
  document.addEventListener('keydown', (e) => {
    const pulsada = typeof e.key === 'string' ? e.key : ''; // el autocompletado del navegador manda eventos sin tecla
    if (!pulsada) return;
    const activo = document.activeElement;
    const escribiendo = activo && (/^(INPUT|TEXTAREA|SELECT)$/.test(activo.tagName) || activo.isContentEditable);
    const ctrlK = pulsada.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey);
    if (ctrlK || (pulsada === '/' && !escribiendo)) {
      e.preventDefault();
      buscador.focus();
      buscador.select();
    } else if (pulsada === 'Escape' && activo === buscador) {
      buscador.blur();
    }
  });
}

iniciarBuscador();
