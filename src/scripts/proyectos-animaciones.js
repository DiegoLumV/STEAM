// Animaciones e iconos de la página de proyectos (proyectos.html).
// No cambia la lógica de proyectos.js: solo decora lo que ese archivo pinta (saludo, tarjetas, botones).

window.__proyAnim = true;
const raiz = document.documentElement;
const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const sinMovimiento = reducirMovimiento.matches;
if (sinMovimiento) raiz.classList.remove('proy-anim');

const normalizar = (texto) => (texto ?? '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const icono = (cuerpo, clase = '', tam = 14) =>
  `<svg class="ico ${clase}" viewBox="0 0 24 24" width="${tam}" height="${tam}" aria-hidden="true" focusable="false">${cuerpo}</svg>`;

// Iconos de las etiquetas de cada proyecto (texto normalizado -> dibujo)
const ICONOS_ETIQUETA = {
  geometria: '<path d="M4 20h16L4 4z"/><path d="M4 9.5h2.2M4 13h2.2M4 16.5h2.2"/><path class="angulo" d="M15 20a5 5 0 0 1 1.46-3.54"/>',
  materiales: '<path d="M12 3 3 7.5l9 4.5 9-4.5z"/><path class="capa" d="M3 12l9 4.5 9-4.5"/><path class="capa c2" d="M3 16.5 12 21l9-4.5"/>',
  'diseno 3d': '<g class="cubo"><path d="M12 2.8 20 7.3v9.4l-8 4.5-8-4.5V7.3z"/><path d="M4 7.3l8 4.5 8-4.5M12 11.8v9.4"/></g>',
  programacion: '<path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5"/><path class="barra" d="M13.5 4.5l-3 15"/>',
};

// Qué etiquetas de los proyectos se relacionan con cada disciplina (al pasar el puntero se resaltan juntas)
const RELACION = {
  ciencia: ['materiales'],
  tecnologia: ['programacion', 'diseno 3d'],
  ingenieria: ['materiales', 'geometria'],
  arte: ['diseno 3d'],
  matematicas: ['geometria'],
};

// Herramientas que flotan alrededor de la ilustración del proyecto
const FLOTANTES = [
  ['regla', '<path d="M3 16.5 16.5 3 21 7.5 7.5 21z"/><path d="M6 13.5l1.8 1.8M9 10.5l2.4 2.4M12 7.5l1.8 1.8"/>'],
  ['engrane', '<g class="gira"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></g>'],
  ['lapiz', '<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M14 6.5l3 3"/>'],
  ['ladrillo', '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M3 12h18M9 6v6M15 12v6"/>'],
];

/* ---------- Aparecer al bajar (se repite cada vez que la sección vuelve a entrar) ---------- */
const grupos = new Map();
const alEntrar = 'IntersectionObserver' in window && new IntersectionObserver((entradas) => {
  entradas.forEach((entrada) => {
    if (entrada.isIntersecting) (grupos.get(entrada.target) || []).forEach((el) => el.classList.add('visible'));
  });
}, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
const alSalir = 'IntersectionObserver' in window && new IntersectionObserver((entradas) => {
  entradas.forEach((entrada) => {
    if (entrada.isIntersecting) return;
    const salioPorArriba = entrada.boundingClientRect.bottom <= 0;
    (grupos.get(entrada.target) || []).forEach((el) => {
      el.classList.remove('visible');
      el.classList.toggle('desde-arriba', salioPorArriba);
    });
  });
}, { threshold: 0 });

function vigilar(disparador, elementos) {
  if (!disparador) return;
  const lista = elementos.filter(Boolean);
  if (sinMovimiento || !alEntrar) { lista.forEach((el) => el.classList.add('visible')); return; }
  grupos.set(disparador, lista);
  alEntrar.observe(disparador);
  alSalir.observe(disparador);
}

function revelarAlBajar() {
  vigilar(document.querySelector('.section-heading'), [document.querySelector('.section-heading')]);
  vigilar(document.getElementById('resume'), [document.getElementById('resume')]);
  vigilar(document.querySelector('.coming'), [document.querySelector('.coming')]);
  const camino = document.querySelector('.journey');
  if (camino) vigilar(camino, [camino.querySelector('h2'), ...camino.querySelectorAll('li')]);
}

/* ---------- Logotipo: las letras rebotan al pasar el puntero ---------- */
function animarMarca() {
  const marca = document.querySelector('.topbar .brand');
  const texto = marca?.firstChild;
  if (!texto || texto.nodeType !== Node.TEXT_NODE || !texto.textContent.trim()) return;
  const letras = texto.textContent.trim();
  marca.setAttribute('aria-label', `${letras}, ${marca.querySelector('span')?.textContent.trim() || ''}`.replace(/,\s*$/, ''));
  const piezas = document.createDocumentFragment();
  [...letras].forEach((letra, i) => {
    const s = document.createElement('span');
    s.className = 'letra-marca';
    s.setAttribute('aria-hidden', 'true');
    s.style.setProperty('--i', i);
    s.textContent = letra;
    piezas.append(s);
  });
  texto.replaceWith(piezas);
}

/* ---------- Saludo: entra palabra por palabra y el nombre se subraya con marcatextos ---------- */
function animarSaludo() {
  const h1 = document.getElementById('greeting');
  if (!h1) { raiz.classList.remove('saludo-pendiente'); return; }
  let espera = 0;
  const observador = new MutationObserver(() => pintar());
  const vigilarCambios = () => observador.observe(h1, { childList: true, characterData: true, subtree: true });

  function pintar() {
    clearTimeout(espera);
    observador.disconnect();
    const texto = h1.textContent.trim();
    const nombre = texto.match(/^Hola, ([^.\s]+)\./)?.[1];
    h1.replaceChildren();
    let indice = 0;
    texto.split(/(\s+)/).forEach((trozo) => {
      if (!trozo) return;
      if (/^\s+$/.test(trozo)) { h1.append(' '); return; }
      const palabra = document.createElement('span');
      palabra.className = 'palabra-saludo';
      palabra.style.setProperty('--i', indice++);
      if (nombre && trozo === `${nombre}.`) {
        const resaltado = document.createElement('span');
        resaltado.className = 'nombre-saludo';
        resaltado.textContent = nombre;
        palabra.append(resaltado, '.');
      } else {
        palabra.textContent = trozo;
      }
      h1.append(palabra);
    });
    h1.classList.remove('saludo-listo');
    void h1.offsetWidth; // reinicia la animación si el saludo cambia (p. ej. llega el nombre tarde)
    h1.classList.add('saludo-listo');
    raiz.classList.remove('saludo-pendiente');
    vigilarCambios();
  }

  vigilarCambios();
  // Si el nombre tarda en llegar, se muestra el saludo genérico; cuando llegue el nombre se vuelve a animar.
  espera = setTimeout(pintar, 900);
}

/* ---------- Disciplinas y etiquetas que se resaltan entre sí ---------- */
function relacionar(disciplina, encendido) {
  const etiquetas = RELACION[disciplina] || [];
  document.querySelectorAll('.project-card .tag').forEach((t) => t.classList.toggle('tag-relacionada', encendido && etiquetas.includes(t.dataset.tag)));
}

function chipsDisciplinas() {
  document.querySelectorAll('.disciplines [data-disciplina]').forEach((chip) => {
    chip.addEventListener('pointerenter', () => relacionar(chip.dataset.disciplina, true));
    chip.addEventListener('pointerleave', () => relacionar(chip.dataset.disciplina, false));
  });
}

function etiquetaConIcono(etiqueta, i) {
  if (etiqueta.querySelector('.ico')) return;
  const clave = normalizar(etiqueta.textContent);
  etiqueta.dataset.tag = clave;
  etiqueta.style.setProperty('--i', i);
  if (ICONOS_ETIQUETA[clave]) etiqueta.insertAdjacentHTML('afterbegin', icono(ICONOS_ETIQUETA[clave], `ico-etiqueta ico-${clave.replace(/\s+/g, '-')}`, 13));
  const disciplinas = Object.keys(RELACION).filter((d) => RELACION[d].includes(clave));
  etiqueta.addEventListener('pointerenter', () => document.querySelectorAll('.disciplines [data-disciplina]').forEach((c) => c.classList.toggle('chip-relacionado', disciplinas.includes(c.dataset.disciplina))));
  etiqueta.addEventListener('pointerleave', () => document.querySelectorAll('.chip-relacionado').forEach((c) => c.classList.remove('chip-relacionado')));
}

/* ---------- Botones: flecha animada y onda al hacer clic ---------- */
function flechaEnBoton(boton) {
  if (!boton || boton.querySelector('.flecha')) return;
  const ultimo = boton.lastChild;
  if (ultimo?.nodeType !== Node.TEXT_NODE || !ultimo.textContent.includes('→')) return;
  ultimo.textContent = ultimo.textContent.replace(/\s*→\s*$/, ' ');
  const flecha = document.createElement('span');
  flecha.className = 'flecha';
  flecha.setAttribute('aria-hidden', 'true');
  flecha.textContent = '→';
  boton.append(flecha);
}

function ondasAlHacerClic() {
  document.addEventListener('pointerdown', (e) => {
    const boton = e.target.closest?.('.button, .secondary');
    if (!boton || sinMovimiento) return;
    const r = boton.getBoundingClientRect();
    const lado = Math.max(r.width, r.height) * 2;
    const onda = document.createElement('span');
    onda.className = 'onda-clic';
    onda.setAttribute('aria-hidden', 'true');
    onda.style.cssText = `width:${lado}px;height:${lado}px;left:${e.clientX - r.left - lado / 2}px;top:${e.clientY - r.top - lado / 2}px`;
    boton.append(onda);
    onda.addEventListener('animationend', () => onda.remove());
  });
}

/* ---------- Tarjeta de proyecto: la casa se construye pieza por pieza al aparecer ---------- */
const obra = 'IntersectionObserver' in window && new IntersectionObserver((entradas) => {
  entradas.forEach((e) => {
    if (e.isIntersecting && e.intersectionRatio >= 0.35) e.target.classList.add('construir');
    else if (!e.isIntersecting) e.target.classList.remove('construir');
  });
}, { threshold: [0, 0.35] });

function decorarTarjeta(tarjeta) {
  if (tarjeta.dataset.decorada) return;
  tarjeta.dataset.decorada = '1';
  const arte = tarjeta.querySelector('.art');
  const cuerpo = tarjeta.querySelector('.card-body');

  [...(cuerpo?.children || [])].forEach((hijo, j) => hijo.style.setProperty('--j', j));
  tarjeta.querySelectorAll('.tag').forEach(etiquetaConIcono);
  tarjeta.querySelectorAll('.button').forEach(flechaEnBoton);
  const insignia = tarjeta.querySelector('.badge');
  if (insignia && !insignia.querySelector('.badge-punto')) insignia.insertAdjacentHTML('afterbegin', '<span class="badge-punto" aria-hidden="true"></span>');

  if (arte) {
    const capa = document.createElement('div');
    capa.className = 'art-flotantes';
    capa.setAttribute('aria-hidden', 'true');
    capa.innerHTML = FLOTANTES.map(([nombre, dibujo], i) => `<span class="flotante f-${nombre}" style="--i:${i}">${icono(dibujo, '', 22)}</span>`).join('');
    arte.append(capa);
    if (!sinMovimiento && obra) { arte.classList.add('preparada'); obra.observe(arte); }

    // La ilustración se inclina siguiendo al puntero y las herramientas se mueven a distinta profundidad.
    arte.addEventListener('pointermove', (e) => {
      const r = arte.getBoundingClientRect();
      arte.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      arte.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    arte.addEventListener('pointerleave', () => { arte.style.setProperty('--px', 0); arte.style.setProperty('--py', 0); });
  }

  // Luz suave que sigue al puntero sobre la tarjeta
  tarjeta.addEventListener('pointermove', (e) => {
    const r = tarjeta.getBoundingClientRect();
    tarjeta.style.setProperty('--sx', `${Math.round(e.clientX - r.left)}px`);
    tarjeta.style.setProperty('--sy', `${Math.round(e.clientY - r.top)}px`);
  });

  vigilar(tarjeta, [tarjeta]);
}

function tarjetasDeProyecto() {
  const contenedor = document.getElementById('projects');
  if (!contenedor) return;
  const revisar = () => contenedor.querySelectorAll('.project-card').forEach(decorarTarjeta);
  // El observador corre antes del siguiente pintado, así la tarjeta nunca se ve "completa" antes de animarse.
  new MutationObserver(revisar).observe(contenedor, { childList: true });
  revisar();
}

animarMarca();
animarSaludo();
chipsDisciplinas();
flechaEnBoton(document.getElementById('resume-link'));
ondasAlHacerClic();
tarjetasDeProyecto();
revelarAlBajar();
