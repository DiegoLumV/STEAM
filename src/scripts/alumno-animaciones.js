// Panel del alumno: animaciones al pasar el puntero e interactividad visual.
// Solo cambia cómo se ve y se siente el panel: no hace peticiones al servidor ni toca la lógica de alumno.js.
// Se engancha a lo que ese archivo ya hace (clase .active del menú) y usa su función pública window.switchTab.
// Los estilos están en Css/alumno-animaciones.css.

const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const sinMovimiento = () => reducirMovimiento.matches;
const limitar = (n) => Math.min(Math.max(n, 0), 1);

/* ── 1. Menú lateral: una píldora marca la sección activa y otra, más tenue, sigue al puntero ── */
function pildorasDelMenu() {
  const contenedor = document.querySelector('.classroom-sidebar .sidebar-scroll');
  if (!contenedor) return;
  const crear = (clase) => {
    const pieza = document.createElement('span');
    pieza.className = clase;
    pieza.setAttribute('aria-hidden', 'true');
    contenedor.prepend(pieza);
    return pieza;
  };
  const sombra = crear('nav-sombra');
  const indicador = crear('nav-indicador');
  contenedor.classList.add('con-indicador');

  const colocar = (pieza, boton) => {
    pieza.style.transform = `translate(${boton.offsetLeft}px, ${boton.offsetTop}px)`;
    pieza.style.width = `${boton.offsetWidth}px`;
    pieza.style.height = `${boton.offsetHeight}px`;
  };

  // Píldora de la sección activa
  const moverIndicador = () => {
    const activo = contenedor.querySelector('.nav-item-btn.active');
    indicador.style.opacity = activo ? '1' : '0';
    if (activo) colocar(indicador, activo);
  };
  contenedor.querySelectorAll('.nav-item-btn').forEach((boton) => {
    new MutationObserver(moverIndicador).observe(boton, { attributes: true, attributeFilter: ['class', 'style'] });
  });
  window.addEventListener('resize', moverIndicador);
  document.fonts?.ready.then(moverIndicador);
  if ('ResizeObserver' in window) new ResizeObserver(moverIndicador).observe(contenedor);
  moverIndicador();

  // Píldora que sigue al puntero: aparece en su lugar (sin volar desde lejos) y luego se desliza entre opciones
  let sombraVisible = false;
  const mostrarSombra = (boton) => {
    if (!sombraVisible) {
      sombra.classList.add('sin-transicion');
      colocar(sombra, boton);
      void sombra.offsetWidth; // aplica la posición antes de volver a encender las transiciones
      sombra.classList.remove('sin-transicion');
      sombraVisible = true;
    } else {
      colocar(sombra, boton);
    }
    sombra.style.opacity = '1';
  };
  const ocultarSombra = () => {
    sombraVisible = false;
    sombra.style.opacity = '0';
  };
  contenedor.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return; // en pantallas táctiles se quedaría "pegada"
    const boton = e.target.closest('.nav-item-btn');
    if (boton) mostrarSombra(boton);
    else if (e.target.closest('.nav-category-title')) ocultarSombra();
  });
  contenedor.addEventListener('pointerleave', ocultarSombra);
  // Con el teclado (Tab) también se mueve
  contenedor.addEventListener('focusin', (e) => {
    const boton = e.target.closest('.nav-item-btn');
    if (boton?.matches(':focus-visible')) mostrarSombra(boton);
  });
  contenedor.addEventListener('focusout', ocultarSombra);

  // Las transiciones se activan después de la primera colocación (para que nada "vuele" al cargar).
  requestAnimationFrame(() => requestAnimationFrame(() => {
    indicador.classList.add('listo');
    sombra.classList.add('listo');
  }));
}

/* ── 2. Onda al hacer clic en botones y tarjetas ── */
function ondasAlHacerClic() {
  const selector = '.btn-classroom-dark, .btn-classroom-primary, .btn-classroom-ghost, .nav-item-btn, .btn-sidebar-logout, .kpi-enlace, .card-quick-access, .chart-vacio a, .dash-aviso-btn, .pf-copiar, .pf-reintentar';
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

/* ── 3. Banner de bienvenida y portada del perfil: brillo que sigue al puntero y figuras STEAM flotando con paralaje ── */
function bannerInteractivo() {
  document.querySelectorAll('.classroom-hero-banner, .pf-portada').forEach((banner) => {
    const capa = document.createElement('div');
    capa.className = 'hero-formas';
    capa.setAttribute('aria-hidden', 'true');
    capa.innerHTML = '<span class="hero-forma f1"></span><span class="hero-forma f2"></span><span class="hero-forma f3"></span><span class="hero-forma f4"></span><span class="hero-forma f5"></span>';
    banner.prepend(capa);
    let caja = null;
    banner.addEventListener('pointerenter', () => { caja = banner.getBoundingClientRect(); });
    banner.addEventListener('pointermove', (e) => {
      if (sinMovimiento() || e.pointerType !== 'mouse') return;
      caja ??= banner.getBoundingClientRect();
      const x = limitar((e.clientX - caja.left) / caja.width);
      const y = limitar((e.clientY - caja.top) / caja.height);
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

/* ── 4. Tarjetas: un brillo sigue al puntero (--gx/--gy) y, en las de números y herramientas, se inclinan (--rx/--ry) ── */
let cajas = new WeakMap(); // tamaño y posición de cada tarjeta, medidos al entrar el puntero
// Al desplazar la página las posiciones cambian: se vuelven a medir.
document.addEventListener('scroll', () => { cajas = new WeakMap(); }, { capture: true, passive: true });

function sigueAlPuntero(tarjeta, inclinar) {
  const propiedades = inclinar ? ['--gx', '--gy', '--rx', '--ry'] : ['--gx', '--gy'];
  tarjeta.addEventListener('pointerenter', () => { cajas.set(tarjeta, tarjeta.getBoundingClientRect()); });
  tarjeta.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    let caja = cajas.get(tarjeta);
    if (!caja) {
      caja = tarjeta.getBoundingClientRect();
      cajas.set(tarjeta, caja);
    }
    const x = limitar((e.clientX - caja.left) / caja.width);
    const y = limitar((e.clientY - caja.top) / caja.height);
    tarjeta.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    tarjeta.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
    if (inclinar && !sinMovimiento()) {
      tarjeta.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
      tarjeta.style.setProperty('--ry', `${((x - 0.5) * 10).toFixed(2)}deg`);
    }
  });
  tarjeta.addEventListener('pointerleave', () => {
    cajas.delete(tarjeta);
    propiedades.forEach((p) => tarjeta.style.removeProperty(p));
  });
}

/* ── 5. Tarjetas de números: al hacer clic (o Enter) llevan a la sección donde está el detalle ── */
const DESTINOS = {
  statAlumnoProyectos: 'tab-mis-proyectos',
  statAlumnoObjetivos: 'tab-mis-proyectos',   // antes «Pendientes», que se quitó del menú
  statAlumnoEstadoExamen: 'tab-calificaciones',
  statAlumnoCalif: 'tab-calificaciones',
};

function irASeccion(pestana) {
  if (typeof window.switchTab !== 'function') return;
  window.switchTab(pestana);
  const comportamiento = sinMovimiento() ? 'auto' : 'smooth';
  document.querySelector('.classroom-main')?.scrollTo({ top: 0, behavior: comportamiento });
  window.scrollTo({ top: 0, behavior: comportamiento });
}

// Los valores que son palabras ("En progreso", "Pendiente", "1 entregados") van con letra más pequeña que los
// números ("0", "1/3", "92/100") para que quepan en la tarjeta. Se revisa cada vez que alumno.js cambia el valor.
const esNumero = (texto) => /^[\d\s.,/—–-]*$/.test(texto.trim());
function ajustarTamanoDelValor(valor) {
  const revisar = () => valor.classList.toggle('kpi-texto', !esNumero(valor.textContent));
  new MutationObserver(revisar).observe(valor, { childList: true, characterData: true, subtree: true });
  revisar();
}

function tarjetasDeNumeros() {
  document.querySelectorAll('.kpi-card').forEach((tarjeta) => {
    sigueAlPuntero(tarjeta, true);
    const valor = tarjeta.querySelector('.kpi-value');
    if (valor) ajustarTamanoDelValor(valor);
    const destino = DESTINOS[valor?.id];
    if (!destino) return;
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
    tarjeta.addEventListener('click', () => irASeccion(destino));
    tarjeta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        irASeccion(destino);
      }
    });
  });
}

/* ── 6. Herramientas del proyecto activo: se inclinan y muestran una flecha "abrir" ── */
function tarjetasDeHerramientas() {
  document.querySelectorAll('.card-quick-access').forEach((tarjeta) => {
    sigueAlPuntero(tarjeta, true);
    const pista = document.createElement('span');
    pista.className = 'acceso-pista';
    pista.setAttribute('aria-hidden', 'true');
    pista.textContent = '→';
    tarjeta.appendChild(pista);
  });
}

/* ── 7. Tarjetas de gráficas: solo el brillo (sin inclinación, para no estorbar al apuntar la gráfica) ── */
function tarjetasDeGraficas() {
  document.querySelectorAll('.chart-card').forEach((tarjeta) => sigueAlPuntero(tarjeta, false));
}

/* ── 8. Escenas animadas de los estados vacíos: sus capas siguen al cursor (profundidad); al hacer clic o
        tocarlas se activan un rato (claseActiva, porque en pantallas táctiles no hay "salir del cursor") y sueltan
        destellos (.festejo). alumno.js las inserta después, por eso los eventos se escuchan en el contenedor.
        - Notificaciones sin actividad (#notifList): la campana suena (.repica).
        - Mis proyectos sin proyectos (#alumnoProyectosCards): la casa se construye (.construye). ── */
function escenaVacia(idContenedor, selector, claseActiva) {
  const lista = document.getElementById(idContenedor);
  if (!lista) return;
  const escenaDe = (e) => e.target.closest?.(selector);
  lista.addEventListener('pointermove', (e) => {
    const escena = escenaDe(e);
    if (!escena || sinMovimiento()) return;
    const caja = escena.getBoundingClientRect();
    escena.style.setProperty('--mx', (limitar((e.clientX - caja.left) / caja.width) - 0.5).toFixed(3));
    escena.style.setProperty('--my', (limitar((e.clientY - caja.top) / caja.height) - 0.5).toFixed(3));
  });
  lista.addEventListener('pointerout', (e) => {
    const escena = escenaDe(e);
    if (!escena || escena.contains(e.relatedTarget)) return;
    escena.style.removeProperty('--mx');
    escena.style.removeProperty('--my');
  });
  let silencio = 0;
  lista.addEventListener('click', (e) => {
    const escena = escenaDe(e);
    if (!escena) return;
    escena.classList.remove('festejo');
    void escena.offsetWidth; // reinicia la animación si se hace clic varias veces
    escena.classList.add('festejo', claseActiva);
    clearTimeout(silencio);
    silencio = setTimeout(() => escena.classList.remove(claseActiva), 2800);
  });
  lista.addEventListener('animationend', (e) => {
    if (e.animationName === 'nv-festejo') escenaDe(e)?.classList.remove('festejo');
  });
}

/* ── 9. Mi perfil: las tarjetas de datos se inclinan con el cursor y el avatar da una vuelta al hacer clic.
        alumno.js pinta el perfil cuando llegan los datos, así que las tarjetas se enganchan al aparecer. ── */
// Tarjetas que alumno.js pinta después (perfil, metas): se inclinan con el cursor en cuanto aparecen.
function inclinarAlAparecer(idContenedor, selector) {
  const contenedor = document.getElementById(idContenedor);
  if (!contenedor) return null;
  const enganchar = () => {
    contenedor.querySelectorAll(`${selector}:not([data-puntero])`).forEach((tarjeta) => {
      tarjeta.dataset.puntero = '1';
      sigueAlPuntero(tarjeta, true);
    });
  };
  new MutationObserver(enganchar).observe(contenedor, { childList: true });
  enganchar();
  return contenedor;
}

function perfilInteractivo() {
  const contenedor = inclinarAlAparecer('alumnoProfileDetails', '.pf-dato');
  if (!contenedor) return;
  contenedor.addEventListener('click', (e) => {
    const avatar = e.target.closest('.pf-avatar');
    if (!avatar || sinMovimiento()) return;
    avatar.classList.remove('gira');
    void avatar.offsetWidth; // reinicia la vuelta si se hace clic varias veces
    avatar.classList.add('gira');
  });
  contenedor.addEventListener('animationend', (e) => {
    if (e.animationName === 'pf-voltea') e.target.classList.remove('gira');
  });
}

pildorasDelMenu();
ondasAlHacerClic();
escenaVacia('notifList', '.nv-escena', 'repica');
escenaVacia('alumnoProyectosCards', '.py-escena', 'construye');
perfilInteractivo();
inclinarAlAparecer('objetivosListaContainer', '.mt-meta'); // 10. Pendientes: tarjetas de metas
bannerInteractivo();
tarjetasDeNumeros();
tarjetasDeHerramientas();
tarjetasDeGraficas();
