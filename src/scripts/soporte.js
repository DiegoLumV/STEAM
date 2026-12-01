// Soporte técnico para alumnos y docentes: botón flotante "Ayuda" con un panel para
//   1) ver sus reportes (estado y mensajes sin leer),
//   2) crear un reporte (categoría, descripción y captura opcional),
//   3) platicar con el administrador en tiempo real (texto, fotos y PDF).
// Se incluye en alumno.html y maestro.html. Backend: server/routes/soporte.js. Estilos: Css/soporte.css.
import { CATEGORIAS, LIMITES, TIPOS_OK, esVideo, api, el, svg, ICONOS, chipEstado, fechaCorta, errorArchivo, subirAdjunto, peso, conectarTiempoReal, ChatSoporte } from './soporte-chat.js';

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

  function avisar(texto, tipo = 'error') {
    aviso.textContent = texto;
    aviso.className = `sp-aviso ${tipo}`;
    aviso.hidden = false;
    clearTimeout(avisar.t);
    avisar.t = setTimeout(() => { aviso.hidden = true; }, 4500);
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
    if (nueva === 'nuevo') pintarNuevo();
    if (nueva === 'chat') abrirChat(datos);
  }

  /* ───────── Vista: lista ───────── */
  function pintarError(msg) {
    const caja = el('div', 'sp-vacio error');
    const btn = el('button', 'sp-btn sp-btn-suave', 'Reintentar');
    btn.type = 'button';
    btn.addEventListener('click', () => { pintarLista(true); cargarTickets(); });
    caja.append(el('strong', null, 'No pudimos cargar tus reportes'), el('span', null, msg), btn);
    cuerpo.replaceChildren(caja);
  }

  function pintarLista(forzarCarga = false) {
    const frag = document.createDocumentFragment();
    const intro = el('div', 'sp-intro');
    intro.append(el('strong', null, '¿Algo no funciona?'), el('span', null, 'Cuéntanos qué pasó y lo resolvemos contigo. Puedes adjuntar una captura.'));
    const nuevo = el('button', 'sp-btn sp-btn-principal sp-enfoque');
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
      const vacio = el('div', 'sp-vacio');
      vacio.append(svg(ICONOS.salvavidas), el('strong', null, 'Aún no tienes reportes'), el('span', null, 'Cuando envíes uno, aquí verás su estado y las respuestas.'));
      frag.append(vacio);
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
  function pintarNuevo() {
    titulo.textContent = 'Nuevo reporte';
    subTexto.textContent = 'Entre más detalles, más rápido lo resolvemos';
    const form = el('form', 'sp-form');
    form.noValidate = true;

    const g1 = el('fieldset', 'sp-campo');
    g1.append(el('legend', null, '¿De qué trata?'));
    const cats = el('div', 'sp-categorias');
    Object.entries(CATEGORIAS).forEach(([clave, c], i) => {
      const lab = el('label', `sp-cat c-${clave}`);
      const r = el('input');
      Object.assign(r, { type: 'radio', name: 'categoria', value: clave });
      if (i === 0) r.classList.add('sp-enfoque');
      lab.append(r, svg(c.icono), el('span', null, c.texto));
      cats.append(lab);
    });
    g1.append(cats);

    const g2 = el('div', 'sp-campo');
    const lbl = el('label', null, 'Describe el problema');
    lbl.htmlFor = 'spDescripcion';
    const area = el('textarea', 'sp-area');
    Object.assign(area, { id: 'spDescripcion', rows: 5, maxLength: LIMITES.DESC_MAX, placeholder: '¿Qué estabas haciendo? ¿Qué esperabas que pasara y qué pasó? ¿Sale algún mensaje de error?' });
    const pie = el('div', 'sp-area-pie');
    const ayuda = el('span', 'sp-area-ayuda');
    const cuenta = el('span', 'sp-area-cuenta');
    pie.append(ayuda, cuenta);
    g2.append(lbl, area, pie);

    // Captura opcional
    const g3 = el('div', 'sp-campo');
    g3.append(el('span', 'sp-etiqueta', 'Captura o video (opcional)'));
    const zona = el('button', 'sp-zona');
    zona.type = 'button';
    const zonaVacia = el('span', 'sp-zona-vacia');
    zonaVacia.append(svg('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12'), el('span', null, 'Elige, arrastra o pega (Ctrl+V) una imagen o PDF (20 MB) o un video que muestre el problema (25 MB)'));
    zona.append(zonaVacia);
    const entrada = el('input');
    Object.assign(entrada, { type: 'file', accept: TIPOS_OK.join(','), hidden: true });
    g3.append(zona, entrada);
    let captura = null;

    const ponerCaptura = (f) => {
      const err = errorArchivo(f);
      if (err) { avisar(err); return; }
      captura = f;
      zona.classList.add('con-archivo');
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
      const sacar = (e) => { e.stopPropagation(); captura = null; zona.classList.remove('con-archivo'); zona.replaceChildren(zonaVacia); };
      quitar.addEventListener('click', sacar);
      quitar.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sacar(e); } });
      vistaPrevia.append(datos, quitar);
      zona.replaceChildren(vistaPrevia);
    };
    zona.addEventListener('click', () => entrada.click());
    entrada.addEventListener('change', () => { if (entrada.files[0]) ponerCaptura(entrada.files[0]); entrada.value = ''; });
    zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('arrastrando'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('arrastrando'));
    zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('arrastrando'); if (e.dataTransfer.files[0]) ponerCaptura(e.dataTransfer.files[0]); });
    form.addEventListener('paste', (e) => { const f = e.clipboardData?.files?.[0]; if (f) { e.preventDefault(); ponerCaptura(f); } });

    const enviar = el('button', 'sp-btn sp-btn-principal sp-btn-ancho');
    enviar.type = 'submit';
    enviar.append(svg(ICONOS.enviar), el('span', null, 'Enviar reporte'));
    form.append(g1, g2, g3, enviar);
    cuerpo.replaceChildren(form);

    const revisar = () => {
      const n = area.value.trim().length;
      cuenta.textContent = `${area.value.length}/${LIMITES.DESC_MAX}`;
      ayuda.textContent = n && n < LIMITES.DESC_MIN ? `Faltan ${LIMITES.DESC_MIN - n} caracteres` : '';
      ayuda.className = `sp-area-ayuda${n && n < LIMITES.DESC_MIN ? ' aviso' : ''}`;
    };
    area.addEventListener('input', revisar);
    revisar();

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
