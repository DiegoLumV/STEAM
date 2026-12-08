// Mapa de lecciones (learn.html) · capa de presentación e interacción.
// - Resumen de la ruta (anillo general, "Continuar donde te quedaste", tarjetas por módulo).
// - Encabezado de cada módulo con ícono, anillo de avance, botón de acción y barra de 6 segmentos.
// - Cada lección como tarjeta (estado, descripción, pasos y minutos) al lado de su nodo; teclado (Enter/Espacio).
// - Avance por módulo en el menú lateral y aviso de guardado (con "Reintentar" y detección de conexión).
// No decide nada: el orden, los candados y el guardado siguen en el script de learn.html, que expone
// window.steamRuta y avisa con los eventos "lecciones:actualizadas", "progreso:guardando", "progreso:guardado"
// y "progreso:cargado". Estilos: Css/learn-mapa.css.

const ruta = window.steamRuta;
const TOTAL = 6;
const ICONOS = { intro: 'mapa', math: 'regla', science: 'concreto', engineering: 'ladrillo', tech: 'foco', arts: 'paleta' };
const COLOR = { intro: 'intro', math: 'math', science: 'science', engineering: 'eng', tech: 'tech', arts: 'arts' };

const ic = nombre => `<i class="ic ic-${nombre}" aria-hidden="true"></i>`;
const crear = (tag, clase, html) => { const e = document.createElement(tag); if (clase) e.className = clase; if (html != null) e.innerHTML = html; return e; };
const colorModulo = (e, key) => { e.style.setProperty('--m', `var(--${COLOR[key]}-accent)`); e.style.setProperty('--m-suave', `var(--${COLOR[key]}-soft)`); };
const cubo = (key, n) => document.querySelector(`.lesson-cube[data-module="${key}"][data-lesson="${n}"]`);
const datosLeccion = (key, n) => ruta.lessons?.[key]?.[n] || null;
const tituloLeccion = (key, n) => cubo(key, n)?.closest('.node-col')?.querySelector('.sub-title')?.textContent.trim() || datosLeccion(key, n)?.title || `Lección ${n}`;
const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function anillo(clase, r, grosor, extra = '') {
  const c = 2 * Math.PI * r, lado = (r + grosor) * 2;
  return `<svg viewBox="0 0 ${lado} ${lado}" aria-hidden="true">${extra}
    <circle class="pista" cx="${lado / 2}" cy="${lado / 2}" r="${r}" fill="none" stroke-width="${grosor}"/>
    <circle class="valor ${clase}" cx="${lado / 2}" cy="${lado / 2}" r="${r}" fill="none" stroke-width="${grosor}"
      stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-c="${c}"/></svg>`;
}
function ponerAnillo(cont, fraccion) {
  const v = cont.querySelector('circle.valor');
  if (!v) return;
  const f = Math.min(1, Math.max(0, Number.isFinite(fraccion) ? fraccion : 0));
  v.setAttribute('stroke-dashoffset', String(Number(v.dataset.c) * (1 - f)));
}

// Estado de una lección leído de las clases que pone updateNodes()
function estado(c) {
  if (!c) return 'bloqueada';
  if (c.classList.contains('completed')) return 'completada';
  if (c.classList.contains('next-up')) return 'actual';
  if (c.classList.contains('locked')) return 'bloqueada';
  return 'disponible';
}
const ESTADO_UI = {
  completada: { texto: 'Completada', icono: 'check' },
  actual: { texto: 'Te toca', icono: 'reproducir' },
  disponible: { texto: 'Disponible', icono: 'libro' },
  bloqueada: { texto: 'Bloqueada', icono: 'candado' },
};

// Lleva la vista a una lección y hace brillar su tarjeta (sin abrirla)
function irALeccion(key, n) {
  const c = cubo(key, n);
  if (!c) return;
  const col = c.closest('.node-col');
  c.scrollIntoView({ behavior: reducido() ? 'auto' : 'smooth', block: 'center' });
  col.classList.remove('destello'); void col.offsetWidth; col.classList.add('destello');
  setTimeout(() => col.classList.remove('destello'), 1300);
  c.focus({ preventScroll: true });
}

// ═════════ Resumen general ═════════
function crearResumen() {
  const cont = crear('section', 'ruta-resumen');
  cont.setAttribute('aria-label', 'Resumen de tu ruta de aprendizaje');
  const degradado = `<defs><linearGradient id="lm-degradado-ruta" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#e5a900"/><stop offset="1" stop-color="#2e915f"/></linearGradient></defs>`;
  cont.innerHTML = `
    <div class="ruta-cabeza">
      <div class="ruta-anillo">${anillo('', 38, 8, degradado)}<strong>0%</strong></div>
      <div class="ruta-texto">
        <div class="eyebrow">${ic('mapa')} Tu ruta de aprendizaje</div>
        <h1>Aprende a construir tu casa</h1>
        <p class="ruta-cifras"></p>
      </div>
      <button type="button" class="boton-ruta ruta-continuar"></button>
    </div>
    <ul class="ruta-modulos"></ul>`;
  const lista = cont.querySelector('.ruta-modulos');
  ruta.moduleKeys.forEach(key => {
    const li = crear('li');
    const b = crear('button', 'ruta-modulo');
    b.type = 'button';
    b.dataset.key = key;
    colorModulo(b, key);
    b.innerHTML = `<span class="fila"><span class="modulo-icono">${ic(ICONOS[key])}</span><span class="estado"></span></span>
      <span class="nombre"></span><span class="barra"><i></i></span>`;
    b.querySelector('.nombre').textContent = ruta.nombreModulo(key);
    b.addEventListener('click', () => document.getElementById(`section-${key}`)?.scrollIntoView({ behavior: reducido() ? 'auto' : 'smooth' }));
    li.append(b);
    lista.append(li);
  });
  cont.querySelector('.ruta-continuar').addEventListener('click', () => {
    const actual = ruta.leccionActual();
    if (!actual) { document.getElementById('btn-examen')?.click(); return; }
    const c = cubo(actual.key, actual.n);
    if (c) { irALeccion(actual.key, actual.n); c.click(); }
  });
  const topbar = document.querySelector('.learn-topbar');
  topbar ? topbar.after(cont) : document.getElementById('mainScroll')?.prepend(cont);
  return cont;
}

function pintarResumen(cont) {
  let hechas = 0, modulosHechos = 0;
  ruta.moduleKeys.forEach(key => {
    const n = document.querySelectorAll(`.lesson-cube.completed[data-module="${key}"]`).length;
    hechas += n;
    const completo = ruta.moduloCompleto(key), disponible = ruta.moduloDisponible(key);
    if (completo) modulosHechos++;
    const b = cont.querySelector(`.ruta-modulo[data-key="${key}"]`);
    b.classList.toggle('completo', completo);
    b.classList.toggle('bloqueado', !disponible && !n);
    b.classList.toggle('actual', ruta.leccionActual()?.key === key);
    b.querySelector('.estado').innerHTML = completo ? `${ic('check')} Listo` : (!disponible && !n ? `${ic('candado')}` : `${n}/${TOTAL}`);
    b.querySelector('.barra i').style.width = `${(n / TOTAL) * 100}%`;
    b.setAttribute('aria-label', `${ruta.nombreModulo(key)}: ${completo ? 'completado' : (!disponible && !n ? 'bloqueado' : `${n} de ${TOTAL} lecciones`)}. Ir al módulo`);
  });
  const total = ruta.moduleKeys.length * TOTAL;
  const pct = Math.round((hechas / total) * 100);
  ponerAnillo(cont.querySelector('.ruta-anillo'), hechas / total);
  cont.querySelector('.ruta-anillo strong').textContent = `${pct}%`;
  cont.querySelector('.ruta-cifras').innerHTML = `<b>${hechas}</b> de ${total} lecciones · <b>${modulosHechos}</b> de ${ruta.moduleKeys.length} módulos completados`;

  const boton = cont.querySelector('.ruta-continuar');
  const actual = ruta.leccionActual();
  if (actual) {
    colorModulo(boton, actual.key);
    const empezar = hechas === 0;
    boton.innerHTML = `${ic('reproducir')}<span>${empezar ? 'Empezar ahora' : 'Continuar donde te quedaste'}<small></small></span>`;
    boton.querySelector('small').textContent = `Lección ${actual.n} · ${tituloLeccion(actual.key, actual.n)}`;
  } else {
    boton.style.setProperty('--m', 'var(--science-accent)');
    boton.innerHTML = `${ic('trofeo')}<span>¡Ruta completada!<small>Ir al Examen Final</small></span>`;
  }
}

// ═════════ Encabezado de cada módulo ═════════
function prepararModulo(sec, key) {
  const header = sec.querySelector('.module-header');
  const badge = header.querySelector('.module-badge');
  const titulo = header.querySelector('.module-title');
  const chip = header.querySelector('.progress-chip');
  const sub = sec.querySelector('.module-subtitle');

  const hero = crear('div', 'modulo-hero');
  const texto = crear('div', 'modulo-texto');
  texto.append(badge, titulo);
  if (sub) texto.append(sub);
  const lado = crear('div', 'modulo-lado');
  const fila = crear('div', 'fila');
  const an = crear('div', 'modulo-anillo', `${anillo('', 22, 6)}<span>0/6</span>`);
  fila.append(chip, an);
  const cta = crear('button', 'boton-ruta modulo-cta');
  cta.type = 'button';
  cta.addEventListener('click', () => {
    const n = Number(cta.dataset.leccion);
    if (!n) return;
    irALeccion(key, n);
    cubo(key, n)?.click();
  });
  lado.append(fila, cta);

  const segs = crear('div', 'segmentos');
  segs.setAttribute('role', 'group');
  segs.setAttribute('aria-label', 'Lecciones del módulo');
  for (let n = 1; n <= TOTAL; n++) {
    const s = crear('button', 'segmento');
    s.type = 'button';
    s.dataset.leccion = n;
    s.addEventListener('click', () => irALeccion(key, n));
    segs.append(s);
  }
  hero.append(crear('span', 'modulo-icono grande', ic(ICONOS[key])), texto, lado, segs);
  header.append(hero);
}

function pintarModulo(sec, key) {
  const n = sec.querySelectorAll('.lesson-cube.completed').length;
  const an = sec.querySelector('.modulo-anillo');
  ponerAnillo(an, n / TOTAL);
  an.querySelector('span').textContent = `${n}/${TOTAL}`;
  an.setAttribute('aria-label', `${n} de ${TOTAL} lecciones completadas`);
  an.setAttribute('role', 'img');

  sec.querySelectorAll('.segmento').forEach(s => {
    const l = Number(s.dataset.leccion), e = estado(cubo(key, l));
    s.classList.toggle('hecho', e === 'completada');
    s.classList.toggle('actual', e === 'actual');
    const t = `Lección ${l} · ${tituloLeccion(key, l)} (${ESTADO_UI[e].texto.toLowerCase()})`;
    s.title = t;
    s.setAttribute('aria-label', t);
  });

  const cta = sec.querySelector('.modulo-cta');
  const anterior = ruta.moduleKeys[ruta.moduleKeys.indexOf(key) - 1];
  if (ruta.moduloCompleto(key)) {
    cta.disabled = false; cta.dataset.leccion = 1;
    cta.innerHTML = `${ic('reiniciar')}<span>Repasar módulo</span>`;
  } else if (ruta.moduloDisponible(key)) {
    const sig = Math.min(TOTAL, ruta.siguienteLeccion(key));
    cta.disabled = false; cta.dataset.leccion = sig;
    cta.innerHTML = `${ic('reproducir')}<span>${n ? 'Continuar' : 'Empezar'}<small></small></span>`;
    cta.querySelector('small').textContent = `Lección ${sig}`;
  } else {
    cta.disabled = true; delete cta.dataset.leccion;
    cta.innerHTML = `${ic('candado')}<span>Bloqueado<small></small></span>`;
    cta.querySelector('small').textContent = anterior ? `Termina «${ruta.nombreModulo(anterior)}»` : '';
  }
}

// ═════════ Tarjeta de cada lección ═════════
function prepararLeccion(col) {
  const c = col.querySelector('.lesson-cube');
  const card = col.querySelector('.node-subtitle');
  if (!c || !card) return;
  const key = c.dataset.module, n = Number(c.dataset.lesson);
  const datos = datosLeccion(key, n);

  c.tabIndex = 0;
  c.setAttribute('role', 'button');
  c.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); }
  });

  const cabeza = crear('div', 'tarjeta-cabeza');
  const linea = card.querySelector('.sub-line');
  if (linea) cabeza.append(linea);
  const etiqueta = c.querySelector('.lesson-label')?.textContent.trim();
  if (etiqueta) { const t = crear('span', 'leccion-etiqueta'); t.textContent = etiqueta; cabeza.append(t); }
  cabeza.append(crear('span', 'leccion-estado'));
  card.prepend(cabeza);

  const desc = crear('p', 'leccion-desc');
  desc.textContent = datos?.subtitle || 'Contenido en preparación.';
  const pasos = Array.isArray(datos?.steps) ? datos.steps.length : 0;
  const meta = crear('div', 'leccion-meta',
    `<span>${ic('libro')} <b></b></span><span>${ic('cronometro')} <b></b></span>`);
  const [bPasos, bMin] = meta.querySelectorAll('b');
  bPasos.textContent = pasos === 1 ? '1 paso' : `${pasos} pasos`;
  bMin.textContent = `~${Math.max(3, pasos * 3)} min`;
  card.append(desc, meta, crear('span', 'leccion-ir', ic('flecha-arriba')));

  // La tarjeta abre la lección igual que el nodo (pasa por las mismas validaciones)
  card.addEventListener('click', () => c.click());
}

function pintarLeccion(col) {
  const c = col.querySelector('.lesson-cube');
  if (!c) return;
  const e = estado(c);
  col.classList.toggle('es-completada', e === 'completada');
  col.classList.toggle('es-actual', e === 'actual');
  col.classList.toggle('es-bloqueada', e === 'bloqueada');
  const pill = col.querySelector('.leccion-estado');
  if (pill) pill.innerHTML = `${ic(ESTADO_UI[e].icono)} ${ESTADO_UI[e].texto}`;
  const key = c.dataset.module, n = Number(c.dataset.lesson);
  const motivo = e === 'bloqueada' && c.dataset.bloqueo ? `. ${c.dataset.bloqueo}` : '';
  c.setAttribute('aria-label', `Lección ${n}: ${tituloLeccion(key, n)} · ${ESTADO_UI[e].texto}${motivo}`);
  c.setAttribute('aria-disabled', String(e === 'bloqueada'));
}

// ═════════ Menú lateral ═════════
function pintarMenu() {
  document.querySelectorAll('.nav-btn[data-module]').forEach(btn => {
    const key = btn.dataset.module;
    let p = btn.querySelector('.nav-progreso');
    if (!p) { p = crear('span', 'nav-progreso'); btn.append(p); }
    const n = document.querySelectorAll(`.lesson-cube.completed[data-module="${key}"]`).length;
    const completo = ruta.moduloCompleto(key), bloqueado = !ruta.moduloDisponible(key) && !n;
    p.classList.toggle('completo', completo);
    p.innerHTML = completo ? ic('check') : bloqueado ? ic('candado') : `${n}/${TOTAL}`;
    p.title = completo ? 'Módulo completado' : bloqueado ? 'Módulo bloqueado' : `${n} de ${TOTAL} lecciones`;
  });
}

// ═════════ Aviso de guardado ═════════
function crearAvisoGuardado() {
  const aviso = crear('div', 'guardado-estado');
  aviso.setAttribute('role', 'status');
  aviso.setAttribute('aria-live', 'polite');
  document.querySelector('.learn-topbar')?.prepend(aviso);
  let ocultar = 0, fallo = false;

  const mostrar = (estadoAviso, icono, texto, accion) => {
    clearTimeout(ocultar);
    aviso.dataset.estado = estadoAviso;
    aviso.innerHTML = `${ic(icono)} <span></span>`;
    aviso.querySelector('span').textContent = texto;
    if (accion) {
      const b = crear('button');
      b.type = 'button';
      b.textContent = accion.texto;
      b.addEventListener('click', accion.hacer);
      aviso.append(b);
    }
    if (estadoAviso === 'ok') ocultar = setTimeout(() => delete aviso.dataset.estado, 3500);
  };
  const reintentar = { texto: 'Reintentar', hacer: () => ruta.guardarProgresoModulos() };

  document.addEventListener('progreso:guardando', () => mostrar('guardando', 'actualizar', 'Guardando tu avance…'));
  document.addEventListener('progreso:guardado', e => {
    fallo = !e.detail?.ok;
    if (fallo) mostrar('error', 'alerta', navigator.onLine ? 'No se pudo guardar tu avance' : 'Sin conexión: tu avance no se guardó', reintentar);
    else mostrar('ok', 'check-circulo', 'Avance guardado');
  });
  document.addEventListener('progreso:cargado', e => {
    if (!e.detail?.ok) mostrar('error', 'alerta', 'No se pudo cargar tu avance guardado', { texto: 'Recargar', hacer: () => location.reload() });
  });
  window.addEventListener('offline', () => mostrar('error', 'alerta', 'Sin conexión a internet'));
  window.addEventListener('online', () => {
    if (fallo) ruta.guardarProgresoModulos();   // reintento automático del guardado que falló
    else mostrar('ok', 'check-circulo', 'Conexión recuperada');
  });
}

// ═════════ Arranque ═════════
function sincronizar(resumen) {
  ruta.moduleKeys.forEach(key => {
    const sec = document.getElementById(`section-${key}`);
    if (!sec) return;
    sec.querySelectorAll('.node-col').forEach(pintarLeccion);
    pintarModulo(sec, key);
  });
  pintarResumen(resumen);
  pintarMenu();
}

if (!ruta || !Array.isArray(ruta.moduleKeys)) {
  console.warn('learn-mapa: falta window.steamRuta; el mapa se queda con el diseño básico.');
} else {
  ruta.moduleKeys.forEach(key => {
    const sec = document.getElementById(`section-${key}`);
    if (!sec) return;
    prepararModulo(sec, key);
    sec.querySelectorAll('.node-col').forEach(prepararLeccion);
  });
  const resumen = crearResumen();
  crearAvisoGuardado();
  sincronizar(resumen);
  document.addEventListener('lecciones:actualizadas', () => sincronizar(resumen));
  // El alto de las tarjetas cambió: se vuelve a trazar el camino entre lecciones
  requestAnimationFrame(() => ruta.dibujarCaminos());
  document.fonts?.ready.then(() => ruta.dibujarCaminos());
}
