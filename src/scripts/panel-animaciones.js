// Panel Administrativo (y Panel Docente, maestro.html): animaciones e interactividad visual.
// Solo cambia cómo se ve y se siente el panel: no hace peticiones al servidor ni toca la lógica de administracion.js.
// Se engancha a lo que ese archivo ya hace (clases .active/.visible/.show, números y tablas que se rellenan)
// observando el DOM, y usa su función pública window.switchTab para los atajos.
// Los estilos están en Css/panel-animaciones.css.
import { Chart } from 'chart.js';

const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const sinMovimiento = () => reducirMovimiento.matches;

const reiniciarAnimacion = (el, clase) => {
  el.classList.remove(clase);
  void el.offsetWidth; // fuerza a que la animación vuelva a empezar
  el.classList.add(clase);
};

/* ── 1. Gráficas: animación más suave, tooltips con el estilo del panel y realce al pasar el puntero ── */
function estiloDeGraficas() {
  const d = Chart.defaults;
  d.font.family = "'Google Sans', Roboto, 'Segoe UI', Arial, sans-serif"; // misma tipografía que la app (Css/tipografia.css)
  if (sinMovimiento()) d.animation = false;
  else Object.assign(d.animation, { duration: 1100, easing: 'easeOutQuart' });
  Object.assign(d.plugins.tooltip, {
    backgroundColor: 'rgba(22, 58, 46, 0.94)',
    titleColor: '#ffffff',
    bodyColor: '#e4eee8',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    padding: 12,
    cornerRadius: 10,
    boxPadding: 5,
    caretSize: 6,
  });
  d.elements.arc.hoverOffset = 14; // la rebanada de la dona "sale" al apuntarla
  Object.assign(d.elements.point, { hoverRadius: 7, hoverBorderWidth: 3 });
  // En la gráfica de línea, el tooltip aparece en cualquier punto de la columna (no hay que atinarle al punto).
  if (Chart.overrides?.line) Chart.overrides.line.interaction = { mode: 'index', intersect: false };
  d.onHover = (evento, elementos) => {
    const lienzo = evento?.native?.target;
    if (lienzo) lienzo.style.cursor = elementos.length ? 'pointer' : 'default';
  };
  if (sinMovimiento()) return;
  // Entrada escalonada: cada barra, punto o rebanada empieza un poco después que la anterior.
  // Solo en la animación normal ("default"), no al pasar el puntero ni al cambiar el tamaño.
  d.animation.delay = (ctx) => {
    if (ctx.type !== 'data' || ctx.mode !== 'default') return 0;
    const paso = ctx.chart.config.type === 'line' ? 70 : 120;
    return ctx.dataIndex * paso + ctx.datasetIndex * 60;
  };
  // La dona, además de girar, crece desde el centro.
  const dona = Chart.defaults.datasets?.doughnut;
  if (dona?.animation) dona.animation.animateScale = true;
}

/* ── Mientras llegan los datos, la tarjeta muestra un brillo de "cargando"; al crearse la gráfica, aparece ── */
function esqueletoDeGraficas() {
  const lista = (lienzo) => lienzo?.closest('.chart-canvas-container')?.classList.add('grafica-lista');
  Chart.register({ id: 'panelGraficaLista', afterInit: (grafica) => lista(grafica.canvas) });
  // Por si alguna gráfica ya existía antes de cargar este archivo
  document.querySelectorAll('.chart-canvas-container canvas').forEach((lienzo) => {
    if (Chart.getChart(lienzo)) lista(lienzo);
  });
  // Si los datos no llegan (error del servidor), el brillo no se queda para siempre.
  setTimeout(() => document.querySelectorAll('.chart-canvas-container').forEach((c) => c.classList.add('grafica-lista')), 10000);
}

/* ── Cada gráfica anima cuando se ve: al entrar en pantalla con el scroll o al abrir su pestaña ──
   La primera vez que ya está a la vista, basta su animación al crearse. Se espera un momento antes de
   repetirla porque, al mostrarse una pestaña, Chart.js recalcula el tamaño y eso cortaría la animación. */
// La gráfica crece desde vacía (una sola vez, ya a la vista).
function animarGrafica(lienzo) {
  // Dos cuadros de espera para que el navegador ya haya colocado la pestaña recién mostrada.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const grafica = Chart.getChart(lienzo);
    if (!grafica) return;
    grafica.$panelVista = true;
    grafica.resize(); // ajusta el tamaño primero: así el ajuste automático de Chart.js ya no corta la animación
    grafica.reset();
    grafica.update();
  }));
}

// Deja la gráfica vacía (barras en cero, dona sin rebanadas, puntos abajo) sin animar, esperando a verse.
function vaciarGrafica(lienzo) {
  const grafica = Chart.getChart(lienzo);
  if (!grafica) return;
  grafica.$panelVista = false;
  grafica.stop();
  grafica.reset();
  grafica.draw();
}

// ¿La tarjeta de la gráfica todavía está entrando (subiendo y apareciendo)?
const tarjetaEntrando = (lienzo) => {
  const tarjeta = lienzo.closest('.chart-card');
  return !!tarjeta?.getAnimations?.().some((a) => a.animationName === 'panel-sube' && a.playState === 'running');
};

const enPantalla = (lienzo) => {
  const caja = lienzo.getBoundingClientRect();
  return caja.width > 0 && caja.bottom > 0 && caja.top < window.innerHeight;
};

function graficasAlAparecer() {
  if (sinMovimiento()) return;
  // 0) Cuando Chart.js dibuja una gráfica que todavía no se ve bien (su tarjeta está entrando, está oculta en otra
  //    pestaña o fuera de la pantalla), se queda vacía. Así nunca aparece completa "de golpe" para luego vaciarse.
  Chart.register({
    id: 'panelEsperaVerse',
    afterUpdate: (grafica) => {
      if (grafica.$panelVista) return;
      const lienzo = grafica.canvas;
      if (!tarjetaEntrando(lienzo) && enPantalla(lienzo)) {
        grafica.$panelVista = true; // ya se ve: su animación normal es la que vale
        return;
      }
      grafica.stop();
      grafica.reset(); // queda vacía; Chart.js la dibuja así justo después
    },
  });
  // 1) Cuando la tarjeta termina de entrar (al cargar o al abrir la pestaña), su gráfica se anima a la vista.
  //    Antes la gráfica se animaba mientras la tarjeta seguía invisible y no se alcanzaba a ver.
  document.querySelectorAll('.chart-card').forEach((tarjeta) => {
    tarjeta.addEventListener('animationend', (e) => {
      if (e.target !== tarjeta || e.animationName !== 'panel-sube') return;
      tarjeta.querySelectorAll('.chart-canvas-container canvas').forEach(animarGrafica);
    });
  });
  // 2) Al volver a verla con el scroll después de haber salido de la pantalla.
  if (!('IntersectionObserver' in window)) return;
  const observador = new IntersectionObserver((entradas) => {
    entradas.forEach((entrada) => {
      const lienzo = entrada.target;
      if (!entrada.isIntersecting) {
        lienzo.dataset.fuera = '1';
        vaciarGrafica(lienzo); // fuera de la pantalla se deja vacía para que al volver crezca desde cero
        return;
      }
      if (lienzo.dataset.fuera !== '1') return;
      delete lienzo.dataset.fuera;
      if (tarjetaEntrando(lienzo)) return; // la animará el paso 1 cuando termine de entrar
      animarGrafica(lienzo);
    });
  }, { threshold: 0.3 });
  document.querySelectorAll('.chart-canvas-container canvas').forEach((lienzo) => observador.observe(lienzo));
}

/* ── 2. Números que cuentan desde 0 cuando llegan los datos (KPIs y contador del menú) ── */
function contar(el, final, numero, sufijo) {
  const objetivo = parseFloat(numero.replace(',', '.'));
  const decimales = (numero.split(/[.,]/)[1] || '').length;
  const duracion = 1000;
  const inicio = performance.now();
  el.dataset.contando = '1';
  const paso = (ahora) => {
    const avance = Math.min((ahora - inicio) / duracion, 1);
    const suave = 1 - (1 - avance) ** 3;
    el.textContent = (objetivo * suave).toFixed(decimales) + sufijo;
    if (avance < 1) {
      requestAnimationFrame(paso);
    } else {
      el.textContent = final;
      requestAnimationFrame(() => { delete el.dataset.contando; });
      reiniciarAnimacion(el, 'cifra-lista');
    }
  };
  requestAnimationFrame(paso);
}

function contadoresAnimados() {
  document.querySelectorAll('.kpi-value, #badgeTotalUsers').forEach((el) => {
    new MutationObserver(() => {
      if (el.dataset.contando) return; // es nuestro propio conteo
      const texto = el.textContent.trim();
      const partes = texto.match(/^(\d+(?:[.,]\d+)?)(.*)$/);
      if (!partes || sinMovimiento()) return;
      contar(el, texto, partes[1], partes[2]);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
}

/* ── 3. Al abrir una pestaña, sus tarjetas, gráficas y tablas entran escalonadas ── */
function entradaDeVistas() {
  const animar = (vista) => {
    if (sinMovimiento()) return;
    const piezas = [];
    [...vista.children].forEach((hijo) => {
      if (hijo.matches('.kpi-grid, .charts-grid')) piezas.push(...hijo.children);
      else piezas.push(hijo);
    });
    piezas.forEach((pieza, i) => {
      pieza.style.setProperty('--i', i);
      pieza.classList.remove('pieza-entra');
    });
    void vista.offsetWidth;
    piezas.forEach((pieza) => pieza.classList.add('pieza-entra'));
    // Sus gráficas entran vacías y crecen cuando su tarjeta termina de entrar (graficasAlAparecer).
    vista.querySelectorAll('.chart-canvas-container canvas').forEach(vaciarGrafica);
  };
  document.querySelectorAll('.dash-view').forEach((vista) => {
    let estabaActiva = vista.classList.contains('active');
    new MutationObserver(() => {
      const activa = vista.classList.contains('active');
      if (activa && !estabaActiva) animar(vista);
      estabaActiva = activa;
    }).observe(vista, { attributes: true, attributeFilter: ['class'] });
    if (estabaActiva) animar(vista);
  });
}

/* ── 4. Filas de tablas, tarjetas de proyectos y notificaciones aparecen una tras otra ── */
function listasEscalonadas() {
  document.querySelectorAll('.classroom-table tbody, #projectsCardsContainer, #notifList').forEach((lista) => {
    new MutationObserver(() => {
      if (sinMovimiento()) return;
      [...lista.children].forEach((fila, i) => {
        fila.style.setProperty('--i', Math.min(i, 12));
        fila.classList.add('fila-entra');
      });
    }).observe(lista, { childList: true });
  });
}

/* ── 5. Menú lateral: una "píldora" se desliza hasta la sección activa ── */
function indicadorDelMenu() {
  const contenedor = document.querySelector('.sidebar-scroll');
  if (!contenedor) return;
  const indicador = document.createElement('span');
  indicador.className = 'nav-indicador';
  indicador.setAttribute('aria-hidden', 'true');
  contenedor.prepend(indicador);
  contenedor.classList.add('con-indicador');
  const mover = () => {
    const activo = contenedor.querySelector('.nav-item-btn.active');
    if (!activo) {
      indicador.style.opacity = '0';
      return;
    }
    indicador.style.opacity = '1';
    indicador.style.transform = `translate(${activo.offsetLeft}px, ${activo.offsetTop}px)`;
    indicador.style.width = `${activo.offsetWidth}px`;
    indicador.style.height = `${activo.offsetHeight}px`;
  };
  contenedor.querySelectorAll('.nav-item-btn').forEach((boton) => {
    new MutationObserver(mover).observe(boton, { attributes: true, attributeFilter: ['class'] });
  });
  window.addEventListener('resize', mover);
  document.fonts?.ready.then(mover);
  mover();
  // Las transiciones se activan después de la primera colocación (para que no "vuele" al cargar).
  requestAnimationFrame(() => requestAnimationFrame(() => indicador.classList.add('listo')));
}

/* ── 6. Onda al hacer clic en los botones ── */
function ondasAlHacerClic() {
  const selector = '.btn-classroom-dark, .btn-classroom-primary, .btn-classroom-ghost, .nav-item-btn, .btn-submit, .btn-page, .btn-edit, .btn-delete, .btn-sidebar-logout, .btn-cancel, .btn-confirm-delete';
  document.addEventListener('pointerdown', (e) => {
    const boton = e.target.closest(selector);
    if (!boton || boton.disabled || sinMovimiento()) return;
    const caja = boton.getBoundingClientRect();
    const tam = Math.max(caja.width, caja.height) * 2.2;
    const onda = document.createElement('span');
    onda.className = 'onda-clic';
    onda.setAttribute('aria-hidden', 'true');
    onda.style.width = onda.style.height = `${tam}px`;
    onda.style.left = `${e.clientX - caja.left - tam / 2}px`;
    onda.style.top = `${e.clientY - caja.top - tam / 2}px`;
    boton.appendChild(onda);
    onda.addEventListener('animationend', () => onda.remove());
  });
}

/* ── 7. Banner de bienvenida: brillo que sigue al puntero y figuras STEAM flotando con paralaje ── */
function bannerInteractivo() {
  document.querySelectorAll('.classroom-hero-banner').forEach((banner) => {
    const capa = document.createElement('div');
    capa.className = 'hero-formas';
    capa.setAttribute('aria-hidden', 'true');
    capa.innerHTML = '<span class="hero-forma f1"></span><span class="hero-forma f2"></span><span class="hero-forma f3"></span><span class="hero-forma f4"></span><span class="hero-forma f5"></span>';
    banner.prepend(capa);
    let caja = null;
    banner.addEventListener('pointerenter', () => { caja = banner.getBoundingClientRect(); });
    banner.addEventListener('pointermove', (e) => {
      if (sinMovimiento() || e.pointerType !== 'mouse' || !caja) return;
      const x = (e.clientX - caja.left) / caja.width;
      const y = (e.clientY - caja.top) / caja.height;
      banner.style.setProperty('--hx', `${(x * 100).toFixed(1)}%`);
      banner.style.setProperty('--hy', `${(y * 100).toFixed(1)}%`);
      banner.style.setProperty('--px', (x - 0.5).toFixed(3));
      banner.style.setProperty('--py', (y - 0.5).toFixed(3));
    });
    banner.addEventListener('pointerleave', () => {
      caja = null;
      ['--hx', '--hy', '--px', '--py'].forEach((p) => banner.style.removeProperty(p));
    });
  });
}

/* ── 8. Tarjetas de números: se inclinan con el puntero y al hacer clic llevan a su sección ── */
function tarjetasKpi() {
  // id del número -> [pestaña, filtro de rol (solo para usuarios)]
  const destinos = {
    'stat-total': ['tab-usuarios', ''],
    'stat-alumnos': ['tab-usuarios', 'alumno'],
    'stat-maestros': ['tab-usuarios', 'maestro'],
    'stat-rutas': ['tab-proyectos'],
    'stat-avg': ['tab-estadisticas'],
  };
  document.querySelectorAll('.kpi-card').forEach((tarjeta) => {
    const valor = tarjeta.querySelector('.kpi-value');
    // Otros paneles (p. ej. maestro.html) indican la pestaña en la propia tarjeta: data-destino="tab-…"
    const destino = destinos[valor?.id] || (tarjeta.dataset.destino ? [tarjeta.dataset.destino] : null);
    if (destino && typeof window.switchTab === 'function') {
      const etiqueta = tarjeta.querySelector('.kpi-label')?.textContent.trim() || 'detalle';
      tarjeta.classList.add('kpi-enlace');
      tarjeta.tabIndex = 0;
      tarjeta.setAttribute('role', 'button');
      tarjeta.setAttribute('aria-label', `${etiqueta}: ver detalle`);
      const pista = document.createElement('span');
      pista.className = 'kpi-pista';
      pista.setAttribute('aria-hidden', 'true');
      pista.textContent = '→';
      tarjeta.appendChild(pista);
      const ir = () => {
        const [pestana, rol] = destino;
        if (rol !== undefined) {
          const filtro = document.getElementById('filterUserRole');
          if (filtro) {
            filtro.value = rol;
            filtro.dispatchEvent(new Event('change')); // usa el filtro que ya existe en administracion.js
          }
        }
        window.switchTab(pestana);
        window.scrollTo({ top: 0, behavior: sinMovimiento() ? 'auto' : 'smooth' });
      };
      tarjeta.addEventListener('click', ir);
      tarjeta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          ir();
        }
      });
    }
    // Inclinación 3D y brillo que siguen al puntero
    let caja = null;
    tarjeta.addEventListener('pointerenter', () => { caja = tarjeta.getBoundingClientRect(); });
    tarjeta.addEventListener('pointermove', (e) => {
      if (sinMovimiento() || e.pointerType !== 'mouse' || !caja) return;
      const x = Math.min(Math.max((e.clientX - caja.left) / caja.width, 0), 1);
      const y = Math.min(Math.max((e.clientY - caja.top) / caja.height, 0), 1);
      tarjeta.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
      tarjeta.style.setProperty('--ry', `${((x - 0.5) * 10).toFixed(2)}deg`);
      tarjeta.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
      tarjeta.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
    });
    tarjeta.addEventListener('pointerleave', () => {
      caja = null;
      ['--rx', '--ry', '--gx', '--gy'].forEach((p) => tarjeta.style.removeProperty(p));
    });
  });
}

/* ── 9. Buscador superior: atajo Ctrl+K o "/" para enfocarlo, Esc para salir ── */
function atajoDelBuscador() {
  const buscador = document.getElementById('globalSearchInput');
  if (!buscador) return;
  const tecla = document.createElement('kbd');
  tecla.className = 'buscador-atajo';
  tecla.setAttribute('aria-hidden', 'true');
  tecla.textContent = /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  buscador.closest('.topbar-search-wrapper')?.appendChild(tecla);
  buscador.setAttribute('aria-keyshortcuts', 'Control+K /');
  document.addEventListener('keydown', (e) => {
    // Algunos eventos llegan sin tecla (p. ej. cuando el navegador autocompleta un campo): se ignoran.
    const teclaPulsada = typeof e.key === 'string' ? e.key : '';
    if (!teclaPulsada) return;
    const activo = document.activeElement;
    const escribiendo = activo && (/^(INPUT|TEXTAREA|SELECT)$/.test(activo.tagName) || activo.isContentEditable);
    const ctrlK = teclaPulsada.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey);
    if (ctrlK || (teclaPulsada === '/' && !escribiendo)) {
      e.preventDefault();
      buscador.focus();
      buscador.select();
    } else if (teclaPulsada === 'Escape' && activo === buscador) {
      buscador.blur();
    }
  });
}

/* ── 10. Barra superior: sombra suave cuando el contenido se desplaza debajo de ella ── */
function sombraDeLaBarra() {
  const area = document.querySelector('.classroom-main');
  const barra = document.querySelector('.classroom-topbar');
  if (!area || !barra) return;
  const actualizar = () => barra.classList.toggle('con-sombra', area.scrollTop > 4);
  area.addEventListener('scroll', actualizar, { passive: true });
  actualizar();
}

estiloDeGraficas();
esqueletoDeGraficas();
graficasAlAparecer();
sombraDeLaBarra();
contadoresAnimados();
entradaDeVistas();
listasEscalonadas();
indicadorDelMenu();
ondasAlHacerClic();
bannerInteractivo();
tarjetasKpi();
atajoDelBuscador();
