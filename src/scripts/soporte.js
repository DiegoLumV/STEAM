// Soporte técnico para alumnos y docentes: botón flotante "Ayuda" con un panel para
//   1) ver sus reportes (estado y mensajes sin leer),
//   2) crear un reporte (categoría, descripción y captura opcional),
//   3) platicar con el administrador en tiempo real (texto, fotos y PDF).
// Se incluye en alumno.html y maestro.html. Backend: server/routes/soporte.js. Estilos: Css/soporte.css.
import { CATEGORIAS, LIMITES, TIPOS_OK, esVideo, api, el, svg, ICONOS, chipEstado, fechaCorta, errorArchivo, subirAdjunto, peso, conectarTiempoReal, ChatSoporte } from './soporte-chat.js';
import { crearCanasta } from './soporte-canasta.js';

if (localStorage.getItem('token') && !document.querySelector('.sp-lanzador')) iniciar();

function iniciar() {
  /* ───────── Estructura ───────── */
  const lanzador = el('button', 'sp-lanzador');
  lanzador.type = 'button';
  lanzador.setAttribute('aria-haspopup', 'dialog');
  lanzador.setAttribute('aria-expanded', 'false');
  lanzador.append(svg(ICONOS.salvavidas), el('span', 'sp-lanzador-texto', 'Ayuda'));
  const globo = el('span', 'sp-globo');
  globo.hidden = true;
  lanzador.append(globo);

  const panel = el('section', 'sp-panel');
  panel.id = 'soportePanel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.setAttribute('aria-labelledby', 'spTitulo');
  panel.hidden = true;
  lanzador.setAttribute('aria-controls', panel.id);

  const cabeza = el('header', 'sp-cabeza');
  const atras = el('button', 'sp-icono-btn sp-atras');
  atras.type = 'button';
  atras.setAttribute('aria-label', 'Volver a mis reportes');
  atras.append(svg(ICONOS.atras));
  const titulos = el('div', 'sp-titulos');
  const titulo = el('h2', null, 'Soporte técnico');
  titulo.id = 'spTitulo';
  const sub = el('p', 'sp-sub');
  const estadoConexion = el('span', 'sp-conexion');
  estadoConexion.title = 'Conectando…';
  sub.append(estadoConexion, el('span', 'sp-sub-texto', 'Te respondemos aquí mismo'));
  titulos.append(titulo, sub);
  const cerrarBtn = el('button', 'sp-icono-btn');
  cerrarBtn.type = 'button';
  cerrarBtn.setAttribute('aria-label', 'Cerrar soporte');
  cerrarBtn.append(svg(ICONOS.cerrar));
  cabeza.append(atras, titulos, cerrarBtn);

  const cuerpo = el('div', 'sp-cuerpo');
  const aviso = el('div', 'sp-aviso');
  aviso.setAttribute('role', 'status');
  aviso.hidden = true;
  panel.append(cabeza, cuerpo, aviso);
  document.body.append(lanzador, panel);

  /* ───────── Estado ───────── */
  let vista = 'lista';
  let tickets = [];
  let cargado = false;
  const subTexto = sub.querySelector('.sp-sub-texto');

  /* Alertas: icono según el tipo, botón para cerrar y barra de tiempo (se pausa al pasar el ratón).
     Se cierra sola cuando la barra termina su animación. */
  const ICO_AVISO = {
    error: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 8v5M12 16h.01',
    ok: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  };
  let avisoN = 0;
  function ocultarAviso(n) {
    if (n !== avisoN || aviso.hidden) return;
    aviso.classList.add('sale');
    setTimeout(() => { if (n === avisoN) { aviso.hidden = true; aviso.classList.remove('sale'); } }, 200);
  }
  function avisar(texto, tipo = 'error') {
    const n = ++avisoN;
    const ico = el('span', 'sp-aviso-ico');
    ico.append(svg(ICO_AVISO[tipo] || ICO_AVISO.info));
    const cerrar = el('button', 'sp-aviso-cerrar');
    cerrar.type = 'button';
    cerrar.setAttribute('aria-label', 'Cerrar aviso');
    cerrar.append(svg(ICONOS.cerrar));
    cerrar.addEventListener('click', () => ocultarAviso(n));
    const barra = el('span', 'sp-aviso-barra');
    barra.style.animationDuration = `${tipo === 'error' ? 6500 : 4500}ms`;
    barra.addEventListener('animationend', () => ocultarAviso(n));
    aviso.replaceChildren(ico, el('span', 'sp-aviso-texto', texto), cerrar, barra);
    aviso.className = `sp-aviso ${tipo}`;
    aviso.hidden = false;
    aviso.style.animation = 'none'; void aviso.offsetWidth; aviso.style.animation = '';   // repite la entrada
  }

  function pintarGlobo() {
    const n = tickets.reduce((s, t) => s + (t.sin_leer || 0), 0);
    globo.hidden = !n;
    globo.textContent = n > 9 ? '9+' : String(n);
    lanzador.setAttribute('aria-label', n ? `Soporte técnico: ${n} ${n === 1 ? 'mensaje nuevo' : 'mensajes nuevos'}` : 'Soporte técnico');
    lanzador.classList.toggle('con-nuevos', !!n);
  }

  async function cargarTickets() {
    try {
      const d = await api('/mios');
      tickets = d.tickets || [];
      cargado = true;
      pintarGlobo();
      if (vista === 'lista' && !panel.hidden) pintarLista();
    } catch (e) {
      if (vista === 'lista' && !panel.hidden) pintarError(e.message);
    }
  }

  /* ───────── Abrir / cerrar ───────── */
  function abrirPanel() {
    panel.hidden = false;
    requestAnimationFrame(() => panel.classList.add('abierto'));
    lanzador.setAttribute('aria-expanded', 'true');
    lanzador.classList.add('activo');
    if (vista === 'lista') { pintarLista(); cargarTickets(); }
    setTimeout(() => (panel.querySelector('.sp-enfoque') || cerrarBtn).focus(), 60);
  }
  function cerrarPanel() {
    panel.classList.remove('abierto');
    lanzador.setAttribute('aria-expanded', 'false');
    lanzador.classList.remove('activo');
    setTimeout(() => { if (!panel.classList.contains('abierto')) panel.hidden = true; }, 220);
    if (vista === 'chat') irA('lista');
  }
  lanzador.addEventListener('click', () => (panel.hidden ? abrirPanel() : cerrarPanel()));
  cerrarBtn.addEventListener('click', () => { cerrarPanel(); lanzador.focus(); });
  atras.addEventListener('click', () => irA('lista'));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrarPanel(); lanzador.focus(); } });

  function irA(nueva, datos) {
    if (vista === 'chat' && nueva !== 'chat') chat?.cerrar();
    vista = nueva;
    panel.dataset.vista = nueva;
    atras.hidden = nueva === 'lista';
    if (nueva === 'lista') { titulo.textContent = 'Soporte técnico'; subTexto.textContent = 'Te respondemos aquí mismo'; pintarLista(); cargarTickets(); }
    if (nueva === 'nuevo') pintarNuevo(datos);
    if (nueva === 'chat') abrirChat(datos);
  }

  /* ───────── Vista: lista ───────── */
  function pintarError(msg) {
    const caja = el('div', 'sp-vacio error');
    const btn = el('button', 'sp-btn sp-btn-suave');
    btn.type = 'button';
    btn.append(svg('M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5', 'sp-giro'), document.createTextNode('Reintentar'));
    btn.addEventListener('click', () => { pintarLista(true); cargarTickets(); });
    caja.append(svg(ICO_AVISO.error, 'sp-vacio-ico'), el('strong', null, 'No pudimos cargar tus reportes'), el('span', null, msg), btn);
    cuerpo.replaceChildren(caja);
  }

  // Ilustración del estado vacío: tu mensaje y la respuesta de soporte «escribiendo…»
  function ilustracionVacia() {
    const caja = el('div', 'sp-ilus');
    caja.setAttribute('aria-hidden', 'true');
    caja.innerHTML = `
      <svg viewBox="0 0 170 104">
        <circle class="sp-ilus-fondo" cx="85" cy="54" r="48"/>
        <g class="sp-ilus-b1">
          <path class="sp-ilus-tu" d="M22 14h80a14 14 0 0 1 14 14v12a14 14 0 0 1-14 14H40l-12 9v-9h-6A14 14 0 0 1 8 40V28a14 14 0 0 1 14-14z"/>
          <path class="sp-ilus-linea" d="M24 30h62M24 40h40"/>
        </g>
        <g class="sp-ilus-b2">
          <path class="sp-ilus-sop" d="M68 52h80a14 14 0 0 1 14 14v10a14 14 0 0 1-14 14h-6v9l-12-9H68a14 14 0 0 1-14-14V66a14 14 0 0 1 14-14z"/>
          <circle class="sp-ilus-punto" cx="92" cy="71" r="4"/><circle class="sp-ilus-punto" cx="108" cy="71" r="4"/><circle class="sp-ilus-punto" cx="124" cy="71" r="4"/>
        </g>
        <path class="sp-ilus-chispa" d="M150 18v10M145 23h10"/>
      </svg>`;
    return caja;
  }

  // Atajos por tema: abren el formulario con la categoría ya elegida
  const CORTO = { acceso: 'Mi cuenta', simulador: 'Simulador', lecciones: 'Lecciones', entregas: 'Entregas', sugerencia: 'Una idea', otro: 'Otra cosa' };
  function atajosCategorias() {
    const caja = el('div', 'sp-atajos');
    caja.append(el('span', 'sp-atajos-titulo', '¿Sobre qué es?'));
    const rejilla = el('div', 'sp-atajos-rejilla');
    Object.entries(CATEGORIAS).forEach(([clave, c], i) => {
      const b = el('button', `sp-atajo c-${clave}`);
      b.type = 'button';
      b.style.setProperty('--i', i);
      b.title = c.texto;
      b.setAttribute('aria-label', `Reportar: ${c.texto}`);
      const ico = el('span', 'sp-atajo-ico');
      ico.append(svg(c.icono));
      b.append(ico, el('span', null, CORTO[clave] || c.texto));
      b.addEventListener('click', () => irA('nuevo', clave));
      rejilla.append(b);
    });
    caja.append(rejilla);
    return caja;
  }

  function pintarLista(forzarCarga = false) {
    const frag = document.createDocumentFragment();
    const intro = el('div', 'sp-intro');
    const introCab = el('div', 'sp-intro-cab');
    const introIco = el('span', 'sp-intro-ico');
    introIco.append(svg('M3 14v-2a9 9 0 0 1 18 0v2M21 14v3a2 2 0 0 1-2 2h-1v-7h3zM3 14v3a2 2 0 0 0 2 2h1v-7H3zM18 19a3 3 0 0 1-3 3h-2'));
    const introTxt = el('div', 'sp-intro-txt');
    introTxt.append(el('strong', null, '¿Algo no funciona?'), el('span', null, 'Cuéntanos qué pasó y lo resolvemos contigo. Puedes adjuntar una captura.'));
    introCab.append(introIco, introTxt);
    intro.append(introCab);
    const nuevo = el('button', 'sp-btn sp-btn-principal sp-enfoque sp-btn-nuevo');
    nuevo.type = 'button';
    nuevo.append(svg('M12 5v14M5 12h14'), document.createTextNode('Reportar un problema'));
    nuevo.addEventListener('click', () => irA('nuevo'));
    intro.append(nuevo);
    frag.append(intro);

    if (!cargado || forzarCarga) {
      const esq = el('div', 'sp-lista');
      for (let i = 0; i < 3; i++) esq.append(el('div', 'sp-ticket sp-esqueleto'));
      frag.append(esq);
    } else if (!tickets.length) {
      const vacio = el('div', 'sp-vacio sp-vacio-ilus');
      vacio.append(ilustracionVacia(), el('strong', null, 'Aún no tienes reportes'), el('span', null, 'Cuando envíes uno, aquí verás su estado y las respuestas.'));
      frag.append(vacio, atajosCategorias());
    } else {
      frag.append(el('h3', 'sp-seccion', 'Mis reportes'));
      const lista = el('div', 'sp-lista');
      tickets.forEach((t, i) => {
        const b = el('button', `sp-ticket${t.sin_leer ? ' nuevo' : ''}`);
        b.type = 'button';
        b.style.setProperty('--i', i);
        const cat = CATEGORIAS[t.categoria] || CATEGORIAS.otro;
        const ico = el('span', `sp-ticket-icono c-${t.categoria}`);
        ico.append(svg(cat.icono));
        const info = el('span', 'sp-ticket-info');
        const fila1 = el('span', 'sp-ticket-fila');
        fila1.append(el('strong', null, cat.texto), el('span', 'sp-ticket-fecha', fechaCorta(t.ultimo?.creado_en || t.actualizado_en)));
        const fila2 = el('span', 'sp-ticket-fila');
        const previa = t.ultimo
          ? `${t.ultimo.autor === 'usuario' ? 'Tú: ' : t.ultimo.autor === 'admin' ? 'Soporte: ' : ''}${t.ultimo.mensaje || (t.ultimo.archivo ? 'Envió un archivo' : '')}`
          : t.descripcion;
        fila2.append(el('span', 'sp-ticket-previa', previa));
        if (t.sin_leer) fila2.append(el('span', 'sp-ticket-nuevos', String(t.sin_leer)));
        const fila3 = el('span', 'sp-ticket-fila');
        fila3.append(el('span', 'sp-folio', `#${t.id}`), chipEstado(t.estado));
        info.append(fila1, fila2, fila3);
        b.append(ico, info);
        b.setAttribute('aria-label', `Reporte #${t.id}, ${cat.texto}, ${t.estado}${t.sin_leer ? `, ${t.sin_leer} sin leer` : ''}`);
        b.addEventListener('click', () => irA('chat', t));
        lista.append(b);
      });
      frag.append(lista);
    }
    cuerpo.replaceChildren(frag);
  }

  /* ───────── Vista: nuevo reporte ───────── */
  function pintarNuevo(catInicial) {
    titulo.textContent = 'Nuevo reporte';
    subTexto.textContent = 'Entre más detalles, más rápido lo resolvemos';
    const form = el('form', 'sp-form');
    form.noValidate = true;

    // Progreso: 1 tema · 2 descripción · 3 captura (opcional). Se marca cada paso al completarlo.
    const PASOS = [
      { texto: 'Tema', icono: 'M4 6h16M4 12h10M4 18h7' },
      { texto: 'Detalles', icono: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z' },
      { texto: 'Captura', icono: 'M3 7h3l2-3h8l2 3h3v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
    ];
    const prog = el('ol', 'sp-prog');
    prog.setAttribute('aria-label', 'Progreso del reporte');
    const pasosEl = PASOS.map((p) => {
      const li = el('li', 'sp-prog-paso');
      const ico = el('span', 'sp-prog-ico');
      ico.append(svg(p.icono), svg(ICONOS.check, 'sp-prog-ok'));
      li.append(ico, el('span', 'sp-prog-txt', p.texto));
      prog.append(li);
      return li;
    });
    const progBarra = el('span', 'sp-prog-barra');
    progBarra.append(el('i'));
    prog.append(progBarra);

    const g1 = el('fieldset', 'sp-campo');
    const leyenda = el('legend', 'sp-leyenda');
    leyenda.append(el('span', 'sp-num', '1'), document.createTextNode('¿De qué trata?'));
    g1.append(leyenda);
    const cats = el('div', 'sp-categorias');
    Object.entries(CATEGORIAS).forEach(([clave, c], i) => {
      const lab = el('label', `sp-cat c-${clave}`);
      const r = el('input');
      Object.assign(r, { type: 'radio', name: 'categoria', value: clave });
      if (clave === catInicial) r.checked = true;
      else if (i === 0 && !CATEGORIAS[catInicial]) r.classList.add('sp-enfoque');
      const ico = el('span', 'sp-cat-ico');
      ico.append(svg(c.icono));
      const marca = el('span', 'sp-cat-marca');
      marca.append(svg(ICONOS.check));
      lab.append(r, ico, el('span', 'sp-cat-txt', c.texto), marca);
      cats.append(lab);
    });
    g1.append(cats);

    const g2 = el('div', 'sp-campo');
    const lbl = el('label', 'sp-leyenda');
    lbl.htmlFor = 'spDescripcion';
    lbl.append(el('span', 'sp-num', '2'), document.createTextNode('Describe el problema'));
    // Ideas para empezar: dependen del tema elegido; al tocar una se escribe en la descripción
    const IDEAS = {
      acceso: ['No puedo entrar a mi cuenta', 'Olvidé mi contraseña', 'Se cierra mi sesión sola'],
      simulador: ['El simulador 3D no carga', 'Se traba o va muy lento', 'No se guardó mi avance'],
      lecciones: ['Una lección no avanza', 'Perdí mi progreso', 'Mi respuesta no cuenta'],
      entregas: ['No puedo entregar mi proyecto', 'No veo mi calificación', 'Mi nota parece incorrecta'],
      sugerencia: ['Me gustaría que se pudiera', 'Sería útil tener'],
      otro: ['Tengo una duda sobre'],
    };
    const ideas = el('div', 'sp-ideas');
    ideas.setAttribute('aria-label', 'Ideas para empezar');
    const area = el('textarea', 'sp-area');
    Object.assign(area, { id: 'spDescripcion', rows: 5, maxLength: LIMITES.DESC_MAX, placeholder: '¿Qué estabas haciendo? ¿Qué esperabas que pasara y qué pasó? ¿Sale algún mensaje de error?' });
    const pintarIdeas = (clave) => {
      ideas.replaceChildren();
      (IDEAS[clave] || []).forEach((txt, i) => {
        const b = el('button', 'sp-idea');
        b.type = 'button';
        b.style.setProperty('--i', i);
        b.append(svg('M12 5v14M5 12h14'), el('span', null, txt));
        b.addEventListener('click', () => {
          const actual = area.value.trim();
          area.value = actual ? `${actual}${/[.!?:]$/.test(actual) ? '' : '.'} ${txt}` : `${txt}: `;
          area.focus();
          area.setSelectionRange(area.value.length, area.value.length);
          area.dispatchEvent(new Event('input'));
        });
        ideas.append(b);
      });
      ideas.hidden = !ideas.childElementCount;
    };
    const medidor = el('span', 'sp-medidor');
    medidor.append(el('i'));
    const pie = el('div', 'sp-area-pie');
    const ayuda = el('span', 'sp-area-ayuda');
    const cuenta = el('span', 'sp-area-cuenta');
    pie.append(ayuda, cuenta);
    g2.append(lbl, ideas, area, medidor, pie);

    // Captura opcional
    const g3 = el('div', 'sp-campo');
    const etq = el('span', 'sp-etiqueta sp-leyenda');
    etq.append(el('span', 'sp-num', '3'), document.createTextNode('Captura o video'), el('small', 'sp-opcional', 'Opcional'));
    g3.append(etq);
    // El archivo se elige (clic, arrastrar o Ctrl+V) y se lanza a la canasta; al encestar queda adjunto.
    // Ya adjunto se ve la tarjeta de siempre (vista previa, «toca para cambiar», quitar). Css/soporte.css (.sp-cancha).
    const entrada = el('input');
    Object.assign(entrada, { type: 'file', accept: TIPOS_OK.join(','), hidden: true });
    const zona = el('button', 'sp-zona con-archivo');
    zona.type = 'button';
    zona.hidden = true;
    let captura = null;
    let mostrarTarjeta = 0;

    // Valida el archivo (tipo y peso, igual que antes) y lo pone en la esquina de la cancha
    const recibir = (f) => {
      const err = errorArchivo(f);
      if (err) { avisar(err); return; }
      clearTimeout(mostrarTarjeta);
      captura = null;
      zona.hidden = true;
      canasta.el.hidden = false;
      canasta.cargar(f);
      revisar();
    };
    const pintarTarjeta = (f) => {
      const vistaPrevia = el('span', 'sp-zona-archivo');
      if (f.type.startsWith('image/')) {
        const img = el('img');
        img.alt = '';
        img.src = URL.createObjectURL(f);
        img.onload = () => URL.revokeObjectURL(img.src);
        vistaPrevia.append(img);
      } else if (esVideo(f.type)) {
        const v = el('video', 'sp-zona-video');
        Object.assign(v, { muted: true, playsInline: true, preload: 'metadata' });
        v.src = URL.createObjectURL(f);
        v.addEventListener('loadeddata', () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); }, { once: true });
        v.addEventListener('error', () => v.replaceWith(svg(ICONOS.video, 'sp-zona-pdf sp-zona-icono-video')), { once: true });
        vistaPrevia.append(v);
      } else vistaPrevia.append(svg(ICONOS.pdf, 'sp-zona-pdf'));
      const datos = el('span', 'sp-zona-datos');
      datos.append(el('strong', null, f.name), el('small', null, `${peso(f.size)} · toca para cambiar`));
      const quitar = el('span', 'sp-zona-quitar');
      quitar.setAttribute('role', 'button');
      quitar.tabIndex = 0;
      quitar.setAttribute('aria-label', 'Quitar captura');
      quitar.append(svg(ICONOS.cerrar));
      const sacar = (e) => { e.stopPropagation(); captura = null; zona.hidden = true; canasta.el.hidden = false; canasta.vaciar(); revisar(); };
      quitar.addEventListener('click', sacar);
      quitar.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sacar(e); } });
      vistaPrevia.append(datos, quitar);
      zona.replaceChildren(vistaPrevia);
      zona.hidden = false;
      canasta.el.hidden = true;
    };
    // ¡Canasta! El archivo queda adjunto al momento; la tarjeta aparece cuando termina la animación
    const ponerCaptura = (f) => {
      captura = f;
      revisar();
      clearTimeout(mostrarTarjeta);
      mostrarTarjeta = setTimeout(() => { if (captura === f) pintarTarjeta(f); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 950);
    };
    const canasta = crearCanasta({ elegir: () => entrada.click(), recibir, encestar: ponerCaptura });
    g3.append(canasta.el, zona, entrada);

    zona.addEventListener('click', () => entrada.click());
    entrada.addEventListener('change', () => { if (entrada.files[0]) recibir(entrada.files[0]); entrada.value = ''; });
    zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('arrastrando'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('arrastrando'));
    zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('arrastrando'); if (e.dataTransfer.files[0]) recibir(e.dataTransfer.files[0]); });
    form.addEventListener('paste', (e) => { const f = e.clipboardData?.files?.[0]; if (f) { e.preventDefault(); recibir(f); } });

    const enviar = el('button', 'sp-btn sp-btn-principal sp-btn-ancho');
    enviar.type = 'submit';
    enviar.append(svg(ICONOS.enviar), el('span', null, 'Enviar reporte'));
    form.append(prog, g1, g2, g3, enviar);
    cuerpo.replaceChildren(form);

    // Revisa todo el formulario: pasos hechos, medidor de caracteres, ideas del tema y botón listo
    function revisar() {
      const n = area.value.trim().length;
      const cat = form.querySelector('input[name="categoria"]:checked')?.value;
      const descOk = n >= LIMITES.DESC_MIN;
      cuenta.textContent = `${area.value.length}/${LIMITES.DESC_MAX}`;
      ayuda.replaceChildren();
      if (descOk) ayuda.append(svg(ICONOS.check), document.createTextNode('¡Bien! Ya se entiende'));
      else if (n) ayuda.append(document.createTextNode(`Faltan ${LIMITES.DESC_MIN - n} ${LIMITES.DESC_MIN - n === 1 ? 'carácter' : 'caracteres'}`));
      ayuda.className = `sp-area-ayuda${descOk ? ' ok' : n ? ' aviso' : ''}`;
      medidor.firstChild.style.width = `${Math.min(100, (n / LIMITES.DESC_MIN) * 100)}%`;
      medidor.classList.toggle('ok', descOk);
      const hechos = [!!cat, descOk, !!captura];
      pasosEl.forEach((li, i) => li.classList.toggle('hecho', hechos[i]));
      progBarra.firstChild.style.width = `${(hechos.filter(Boolean).length / 3) * 100}%`;
      g1.classList.toggle('hecho', !!cat);
      g2.classList.toggle('hecho', descOk);
      g3.classList.toggle('hecho', !!captura);
      enviar.classList.toggle('listo', !!cat && descOk);
      if (cat !== revisar.cat) { revisar.cat = cat; pintarIdeas(cat); }
    }
    area.addEventListener('input', revisar);
    cats.addEventListener('change', revisar);
    revisar();
    // Si llegó desde un atajo, la categoría ya está elegida: se empieza escribiendo
    if (CATEGORIAS[catInicial]) setTimeout(() => area.focus(), 60);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const categoria = form.querySelector('input[name="categoria"]:checked')?.value;
      const descripcion = area.value.trim();
      if (!categoria) { avisar('Elige de qué trata el problema'); cats.querySelector('input')?.focus(); return; }
      if (descripcion.length < LIMITES.DESC_MIN) { avisar(`Cuéntanos un poco más (mínimo ${LIMITES.DESC_MIN} caracteres)`); area.focus(); return; }
      enviar.disabled = true;
      enviar.classList.add('cargando');
      enviar.lastChild.textContent = 'Enviando…';
      try {
        const { ticket } = await api('/tickets', { method: 'POST', json: { categoria, descripcion } });
        let fallo = '';
        if (captura) {
          const etiqueta = enviar.lastChild;
          try {
            await subirAdjunto('/tickets', ticket.id, captura, '', (p) => { etiqueta.textContent = p < 100 ? `Subiendo ${esVideo(captura.type) ? 'video' : 'archivo'}… ${p}%` : 'Procesando…'; });
          } catch (err) { fallo = err.message; }
        }
        await cargarTickets();
        irA('chat', ticket);
        if (fallo) avisar(`El reporte se envió, pero la captura no: ${fallo}. Puedes adjuntarla en el chat.`);
        else avisar('¡Reporte enviado! Te avisaremos aquí cuando respondamos.', 'ok');
      } catch (err) {
        avisar(err.message);
        enviar.disabled = false;
        enviar.classList.remove('cargando');
        enviar.lastChild.textContent = 'Enviar reporte';
      }
    });
  }

  /* ───────── Vista: chat ───────── */
  let chat = null;
  let cajaChat = null;
  async function abrirChat(t) {
    const cat = CATEGORIAS[t.categoria] || CATEGORIAS.otro;
    titulo.textContent = `${cat.texto}`;
    subTexto.textContent = `Reporte #${t.id}`;
    cajaChat = el('div', 'sp-chat');
    const resumen = el('details', 'sp-resumen');
    const sumario = el('summary');
    const estadoChip = chipEstado(t.estado);
    sumario.append(estadoChip, el('span', null, 'Ver lo que reportaste'));
    resumen.append(sumario, el('p', null, t.descripcion));
    const zonaChat = el('div', 'sp-zona-chat');
    cajaChat.append(resumen, zonaChat);
    cuerpo.replaceChildren(cajaChat);
    chat = new ChatSoporte(zonaChat, {
      lado: 'usuario',
      alError: avisar,
      alEnviar: () => cargarTickets(),
      // Resuelto: ya no se puede escribir aquí; si el problema sigue, se crea otro reporte
      pintarCerrado: (caja, textos) => {
        textos.lastChild.textContent = 'Ya no se pueden enviar mensajes. Si el problema sigue, crea un nuevo reporte.';
        const otro = el('button', 'sc-cerrado-btn');
        otro.type = 'button';
        otro.append(svg('M12 5v14M5 12h14'), document.createTextNode('Nuevo reporte'));
        otro.addEventListener('click', () => irA('nuevo'));
        caja.append(otro);
      },
    });
    chat.pintarEstado = (estado) => { sumario.firstChild.replaceWith(chipEstado(estado)); chat.aplicarEstado(estado); };
    try {
      const d = await chat.abrir(t.id);
      chat.pintarEstado(d.ticket.estado);
      resumen.querySelector('p').textContent = d.ticket.descripcion;
      // Ya se leyó: se quita su globito
      const local = tickets.find((x) => x.id === t.id);
      if (local) { local.sin_leer = 0; pintarGlobo(); }
      if (d.ticket.estado !== 'resuelto') chat.texto.focus();
    } catch (e) {
      zonaChat.replaceChildren(el('div', 'sp-vacio error', e.message));
    }
  }

  /* ───────── Tiempo real ───────── */
  conectarTiempoReal((evento, datos) => {
    if (evento === 'conectado') { estadoConexion.classList.add('en-linea'); estadoConexion.title = 'Conectado en tiempo real'; cargarTickets(); return; }
    if (evento === 'desconectado') { estadoConexion.classList.remove('en-linea'); estadoConexion.title = 'Reconectando…'; return; }
    if (evento === 'mensaje') {
      const visible = vista === 'chat' && !panel.hidden && !document.hidden && chat?.ticket?.id === datos.ticket_id;
      if (chat?.recibir('mensaje', datos) && visible) {
        // Lo está viendo: se marca como leído y se actualiza el globito
        if (datos.autor !== 'usuario') chat.refrescar().then((d) => { if (d) chat.pintarEstado(d.ticket.estado); cargarTickets(); });
        return;
      }
      if (datos.autor !== 'usuario') {
        cargarTickets();
        if (panel.hidden) { lanzador.classList.remove('rebote'); void lanzador.offsetWidth; lanzador.classList.add('rebote'); }
      }
      return;
    }
    if (evento === 'ticket') {
      if (chat?.ticket?.id === datos.id && datos.estado) chat.pintarEstado(datos.estado);
      if (datos.eliminado && chat?.ticket?.id === datos.id) { avisar('Este reporte fue eliminado', 'info'); irA('lista'); }
      cargarTickets();
      return;
    }
    if (evento === 'leido' || evento === 'escribiendo') chat?.recibir(evento, datos);
  });

  // Al volver a la pestaña, si el chat está abierto, marca lo nuevo como leído
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && vista === 'chat' && !panel.hidden) chat?.refrescar().then(() => cargarTickets());
  });

  irA('lista');
  panel.hidden = true;
}
