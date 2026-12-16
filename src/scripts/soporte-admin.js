// Panel Administrativo · pestaña "Soporte" (#tab-soporte): reportes de alumnos y docentes.
// Lista con filtros por estado y búsqueda, conversación en tiempo real, estado, prioridad, eliminar y CSV.
// Contador en el menú (#badgeSoporte): pendientes + mensajes sin leer. Backend: server/routes/soporte.js
// (los permisos se validan allí). Estilos: Css/soporte.css.
import { CATEGORIAS, ESTADOS, api, el, svg, ICONOS, chipEstado, fechaCorta, iniciales, colorDe, conectarTiempoReal, ChatSoporte, token } from './soporte-chat.js';

const vistaTab = document.getElementById('tab-soporte');
if (vistaTab) iniciar();

function iniciar() {
  const $ = (id) => document.getElementById(id);
  const lista = $('soLista');
  const detalle = $('soDetalle');
  const buscar = $('soBuscar');
  const filtros = $('soFiltros');
  const badge = $('badgeSoporte');
  const conexion = $('soConexion');
  const layout = vistaTab.querySelector('.so-layout');

  let tickets = [];
  let conteos = { pendiente: 0, revisado: 0, resuelto: 0, sin_leer: 0 };
  let filtro = '';
  let seleccionado = null;
  let chat = null;
  let cargando = false;
  let pendienteRecarga = false;

  function avisar(texto, tipo = 'error') {
    const a = $('soAviso');
    a.textContent = texto;
    a.className = `so-aviso ${tipo}`;
    a.hidden = false;
    clearTimeout(avisar.t);
    avisar.t = setTimeout(() => { a.hidden = true; }, 4500);
  }

  /* ───────── Datos ───────── */
  async function cargar() {
    if (cargando) { pendienteRecarga = true; return; }
    cargando = true;
    try {
      const q = buscar.value.trim().slice(0, 80);
      const params = new URLSearchParams();
      if (filtro && filtro !== 'sin_leer') params.set('estado', filtro);
      if (q) params.set('q', q);
      const d = await api(`/admin/tickets?${params}`);
      tickets = d.tickets || [];
      conteos = d.conteos || conteos;
      pintarConteos();
      pintarLista();
    } catch (e) {
      lista.replaceChildren(estadoVacio('No se pudieron cargar los reportes', e.message, true));
    } finally {
      cargando = false;
      if (pendienteRecarga) { pendienteRecarga = false; cargar(); }
    }
  }
  const recargaSuave = (() => { let t; return () => { clearTimeout(t); t = setTimeout(cargar, 250); }; })();

  const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Cuenta de un número al siguiente en ~400 ms (los valores llegan del servidor; textContent, sin HTML)
  function contarA(n, fin) {
    const ini = Number(n.dataset.valor ?? n.textContent) || 0;
    n.dataset.valor = fin;
    if (sinMovimiento || ini === fin) { n.textContent = fin; return; }
    const t0 = performance.now();
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / 400);
      n.textContent = Math.round(ini + (fin - ini) * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
    n.closest('.so-stat')?.classList.remove('salta');
    void n.offsetWidth;
    n.closest('.so-stat')?.classList.add('salta');
  }
  function pintarConteos() {
    const total = conteos.pendiente + conteos.revisado + conteos.resuelto;
    filtros.querySelectorAll('[data-cuenta]').forEach((n) => {
      const k = n.dataset.cuenta;
      const v = k === 'todos' ? total : conteos[k] ?? 0;
      contarA(n, v);
      const tarjeta = n.closest('.so-stat');
      if (tarjeta) {
        tarjeta.style.setProperty('--p', `${total ? Math.round((v / total) * 100) : 0}%`);
        tarjeta.classList.toggle('hay', v > 0);
      }
    });
    const n = conteos.pendiente + conteos.sin_leer;
    if (badge) { badge.hidden = !n; badge.textContent = n > 99 ? '99+' : String(n); }
  }

  /* ───────── Lista ───────── */
  // Ilustraciones fijas (sin datos del usuario dentro)
  const ILUS_BANDEJA = '<svg class="so-ilus" viewBox="0 0 120 96" aria-hidden="true"><ellipse class="so-ilus-sombra" cx="60" cy="88" rx="38" ry="5"/><path class="so-ilus-caja" d="M18 50 30 22h60l12 28v26a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6z"/><path class="so-ilus-borde" d="M18 50h24l6 9h24l6-9h24"/><g class="so-ilus-check"><circle cx="86" cy="22" r="13"/><path d="m80 22 4.5 4.5L93 18"/></g><g class="so-ilus-chispas"><path d="M30 10v6M27 13h6"/><path d="M104 44v5M101.5 46.5h5"/></g></svg>';
  const ILUS_LUPA = '<svg class="so-ilus" viewBox="0 0 120 96" aria-hidden="true"><ellipse class="so-ilus-sombra" cx="60" cy="88" rx="34" ry="5"/><g class="so-ilus-lupa"><circle class="so-ilus-caja" cx="54" cy="42" r="24"/><path class="so-ilus-borde" d="m72 60 16 16"/><path class="so-ilus-borde" d="M46 36h16M46 46h10"/></g></svg>';
  const ILUS_CHAT = '<svg class="so-ilus grande" viewBox="0 0 160 120" aria-hidden="true"><ellipse class="so-ilus-sombra" cx="80" cy="112" rx="50" ry="5"/><g class="so-burbuja b1"><path class="so-ilus-caja" d="M20 22a10 10 0 0 1 10-10h56a10 10 0 0 1 10 10v26a10 10 0 0 1-10 10H44l-14 12V58a10 10 0 0 1-10-10z"/><path class="so-ilus-borde" d="M34 30h44M34 40h28"/></g><g class="so-burbuja b2"><path class="so-ilus-caja acento" d="M64 62a10 10 0 0 1 10-10h56a10 10 0 0 1 10 10v22a10 10 0 0 1-10 10h-4v12l-14-12H74a10 10 0 0 1-10-10z"/><circle class="so-ilus-punto" cx="88" cy="74" r="3.5"/><circle class="so-ilus-punto" cx="102" cy="74" r="3.5"/><circle class="so-ilus-punto" cx="116" cy="74" r="3.5"/></g></svg>';
  function estadoVacio(tituloTxt, texto, reintentar = false, ilus = null) {
    const c = el('div', 'so-vacio');
    if (ilus) c.insertAdjacentHTML('beforeend', ilus); else c.append(svg(ICONOS.salvavidas));
    c.append(el('strong', null, tituloTxt), el('span', null, texto));
    if (reintentar) {
      const b = el('button', 'so-btn', 'Reintentar');
      b.type = 'button';
      b.addEventListener('click', cargar);
      c.append(b);
    }
    return c;
  }

  function pintarLista() {
    const ver = filtro === 'sin_leer' ? tickets.filter((t) => t.sin_leer) : tickets;
    if (!ver.length) {
      const hay = buscar.value.trim() || filtro;
      lista.replaceChildren(estadoVacio(hay ? 'Sin resultados' : 'Todo al día', hay ? 'Prueba con otro filtro o búsqueda.' : 'No hay reportes. Cuando un alumno o docente reporte un problema, aparecerá aquí.', false, hay ? ILUS_LUPA : ILUS_BANDEJA));
      return;
    }
    const frag = document.createDocumentFragment();
    ver.forEach((t, i) => {
      const b = el('button', `so-item${t.id === seleccionado ? ' activo' : ''}${t.sin_leer ? ' nuevo' : ''}`);
      b.type = 'button';
      b.dataset.id = t.id;
      b.style.setProperty('--i', Math.min(i, 12));
      const nombre = t.usuario?.nombre || '(usuario eliminado)';
      const av = el('span', 'so-avatar', iniciales(nombre));
      av.style.setProperty('--av', colorDe(t.usuario?.email || nombre));
      const info = el('span', 'so-item-info');
      const f1 = el('span', 'so-fila');
      const quien = el('strong', 'so-nombre', nombre);
      f1.append(quien, el('span', 'so-fecha', fechaCorta(t.ultimo?.creado_en || t.actualizado_en)));
      const f2 = el('span', 'so-fila');
      const cat = CATEGORIAS[t.categoria] || CATEGORIAS.otro;
      const etiqueta = el('span', `so-cat c-${t.categoria}`);
      etiqueta.append(svg(cat.icono), document.createTextNode(cat.texto));
      f2.append(etiqueta);
      if (t.prioridad === 'alta') f2.append(el('span', 'so-prioridad alta', 'Alta'));
      const f3 = el('span', 'so-fila');
      const previa = t.ultimo ? `${t.ultimo.autor === 'admin' ? 'Tú: ' : ''}${t.ultimo.mensaje || (t.ultimo.archivo ? 'Envió un archivo' : '')}` : t.descripcion;
      f3.append(el('span', 'so-previa', previa));
      if (t.sin_leer) f3.append(el('span', 'so-nuevos', String(t.sin_leer)));
      const f4 = el('span', 'so-fila');
      f4.append(el('span', 'so-folio', `#${t.id}${t.usuario?.rol ? ` · ${t.usuario.rol === 'maestro' ? 'Docente' : t.usuario.rol === 'admin' ? 'Admin' : 'Alumno'}` : ''}`), chipEstado(t.estado));
      info.append(f1, f2, f3, f4);
      b.append(av, info);
      b.setAttribute('aria-label', `Reporte #${t.id} de ${nombre}, ${cat.texto}, ${ESTADOS[t.estado]}${t.sin_leer ? `, ${t.sin_leer} sin leer` : ''}`);
      b.addEventListener('click', () => abrir(t.id));
      frag.append(b);
    });
    lista.replaceChildren(frag);
  }

  /* ───────── Detalle ───────── */
  function detalleVacio() {
    seleccionado = null;
    chat?.cerrar();
    chat = null;
    layout.classList.remove('con-detalle');
    const c = el('div', 'so-detalle-vacio');
    c.insertAdjacentHTML('beforeend', ILUS_CHAT);
    c.append(el('strong', null, 'Elige un reporte'), el('span', null, 'Aquí verás la conversación y podrás responder, cambiar el estado o la prioridad.'));
    const pasos = el('ol', 'so-guia');
    [[ICONOS.salvavidas, 'Elige un reporte de la lista'], ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'Responde en el chat en tiempo real'], [ICONOS.check, 'Márcalo como resuelto al terminar']]
      .forEach(([ico, txt], i) => {
        const li = el('li');
        li.style.setProperty('--i', i);
        li.append(el('span', 'so-guia-num', String(i + 1)), svg(ico), el('span', null, txt));
        pasos.append(li);
      });
    const atajos = el('p', 'so-atajos');
    atajos.append(el('kbd', null, '/'), document.createTextNode(' buscar · '), el('kbd', null, '↑'), el('kbd', null, '↓'), document.createTextNode(' recorrer reportes'));
    c.append(pasos, atajos);
    detalle.replaceChildren(c);
  }

  async function abrir(id, { enfocarChat = true } = {}) {
    seleccionado = id;
    lista.querySelectorAll('.so-item').forEach((n) => n.classList.toggle('activo', Number(n.dataset.id) === id));
    layout.classList.add('con-detalle');
    chat?.cerrar();

    const cab = el('header', 'so-det-cabeza');
    const volver = el('button', 'so-icono-btn so-volver');
    volver.type = 'button';
    volver.setAttribute('aria-label', 'Volver a la lista');
    volver.append(svg(ICONOS.atras));
    volver.addEventListener('click', detalleVacio);
    const persona = el('div', 'so-persona');
    const cuerpo = el('div', 'so-det-cuerpo');
    const zonaChat = el('div', 'so-zona-chat');
    cab.append(volver, persona);
    detalle.replaceChildren(cab, cuerpo, zonaChat);
    persona.append(el('span', 'so-avatar so-esqueleto'), el('span', 'so-cargando', 'Cargando…'));

    chat = new ChatSoporte(zonaChat, {
      lado: 'admin',
      alError: avisar,
      alEnviar: () => recargaSuave(),
      // Resuelto: nadie puede escribir; el admin puede reabrirlo si se cerró por error
      pintarCerrado: (caja, textos) => {
        textos.lastChild.textContent = 'La conversación está cerrada: ni tú ni el usuario pueden escribir.';
        const reabrir = el('button', 'sc-cerrado-btn sc-cerrado-suave');
        reabrir.type = 'button';
        reabrir.append(svg('M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5'), document.createTextNode('Reabrir'));
        reabrir.addEventListener('click', () => cambiar({ estado: 'revisado' }, reabrir));
        caja.append(reabrir);
      },
    });
    let d;
    try {
      d = await chat.abrir(id);
    } catch (e) {
      cuerpo.replaceChildren(estadoVacio('No se pudo abrir el reporte', e.message));
      return;
    }
    if (seleccionado !== id) return;
    const t = d.ticket;
    const nombre = t.usuario?.nombre || '(usuario eliminado)';

    // Persona
    const av = el('span', 'so-avatar', iniciales(nombre));
    av.style.setProperty('--av', colorDe(t.usuario?.email || nombre));
    const datos = el('div', 'so-persona-datos');
    datos.append(el('strong', null, nombre));
    const sub = el('span');
    if (t.usuario?.email) {
      const correo = el('a', null, t.usuario.email);
      correo.href = `mailto:${t.usuario.email}`;
      sub.append(correo, document.createTextNode(' · '));
    }
    sub.append(document.createTextNode(`${t.usuario?.rol === 'maestro' ? 'Docente' : t.usuario?.rol === 'admin' ? 'Administrador' : 'Alumno'}${t.dispositivo ? ` · desde ${t.dispositivo}` : ''}`));
    datos.append(sub);
    persona.replaceChildren(av, datos);

    // Controles: un solo botón "Marcar como resuelto" (cierra la conversación), prioridad y eliminar
    const controles = el('div', 'so-controles');
    const seg = el('div', 'so-estado-zona');
    pintarResolver(seg, t.estado);
    const prio = el('select', 'so-select');
    prio.setAttribute('aria-label', 'Prioridad');
    [['baja', 'Prioridad baja'], ['normal', 'Prioridad normal'], ['alta', 'Prioridad alta']].forEach(([v, txt]) => {
      const o = el('option', null, txt);
      o.value = v;
      if (t.prioridad === v) o.selected = true;
      prio.append(o);
    });
    prio.dataset.valor = t.prioridad;
    prio.className = `so-select p-${t.prioridad}`;
    prio.addEventListener('change', () => cambiar({ prioridad: prio.value }, prio));
    const borrar = el('button', 'so-icono-btn so-borrar');
    borrar.type = 'button';
    borrar.title = 'Eliminar reporte';
    borrar.setAttribute('aria-label', 'Eliminar reporte');
    borrar.append(svg('M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'));
    borrar.addEventListener('click', () => eliminar(t, borrar));
    controles.append(seg, prio, borrar);

    // Lo reportado
    const cat = CATEGORIAS[t.categoria] || CATEGORIAS.otro;
    const reporte = el('div', 'so-reporte');
    const cabRep = el('div', 'so-reporte-cabeza');
    const etiqueta = el('span', `so-cat c-${t.categoria}`);
    etiqueta.append(svg(cat.icono), document.createTextNode(cat.texto));
    const fecha = new Date(t.creado_en);
    cabRep.append(etiqueta, el('span', 'so-folio', `#${t.id} · ${fecha.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}`));
    reporte.append(cabRep, el('p', null, t.descripcion));
    cuerpo.replaceChildren(controles, reporte);

    // Ya se leyó
    const local = tickets.find((x) => x.id === id);
    if (local && local.sin_leer) { conteos.sin_leer = Math.max(0, conteos.sin_leer - local.sin_leer); local.sin_leer = 0; pintarConteos(); pintarLista(); }
    if (enfocarChat) chat.texto.focus();
    else lista.querySelector(`.so-item[data-id="${id}"]`)?.focus();        // navegando con ↑/↓: el foco sigue en la lista
  }

  // Botón único de estado. Abierto: "Marcar como resuelto" (pide confirmar con un segundo clic, porque cierra
  // la conversación). Resuelto: etiqueta "Resuelto" (reabrir está en el aviso de conversación cerrada).
  function pintarResolver(zona, estado) {
    zona.replaceChildren();
    if (estado === 'resuelto') {
      const listo = el('span', 'so-resuelto-chip');
      listo.append(svg(ICONOS.check), document.createTextNode('Resuelto'));
      zona.append(listo);
      return;
    }
    const b = el('button', 'so-resolver');
    b.type = 'button';
    const etiqueta = el('span', null, 'Marcar como resuelto');
    b.append(svg(ICONOS.check), etiqueta);
    b.addEventListener('click', () => {
      if (!b.classList.contains('confirmar')) {
        b.classList.add('confirmar');
        etiqueta.textContent = '¿Cerrar la conversación? Confirmar';
        clearTimeout(b.t);
        b.t = setTimeout(() => { b.classList.remove('confirmar'); etiqueta.textContent = 'Marcar como resuelto'; }, 4000);
        return;
      }
      clearTimeout(b.t);
      cambiar({ estado: 'resuelto' }, b);
    });
    zona.append(b);
  }

  // Refleja un estado nuevo en el detalle abierto (botón + caja del chat)
  function reflejarEstado(estado) {
    const zona = detalle.querySelector('.so-estado-zona');
    if (zona) pintarResolver(zona, estado);
    chat?.aplicarEstado(estado);
  }

  async function cambiar(cambio, origen) {
    if (!seleccionado) return;
    const id = seleccionado;
    origen.disabled = true;
    try {
      const r = await api(`/admin/tickets/${id}`, { method: 'PATCH', json: cambio });
      if (seleccionado === id) {
        reflejarEstado(r.estado);
        const sel = detalle.querySelector('.so-select');
        if (sel) { sel.value = r.prioridad; sel.className = `so-select p-${r.prioridad}`; }
      }
      avisar(cambio.estado === 'resuelto' ? 'Reporte resuelto: la conversación quedó cerrada'
        : cambio.estado ? 'Reporte reabierto: ya se puede escribir otra vez'
        : `Prioridad ${r.prioridad}`, 'ok');
      recargaSuave();
    } catch (e) {
      avisar(e.message);
      const sel = detalle.querySelector('.so-select');
      if (sel && cambio.prioridad) sel.value = tickets.find((x) => x.id === id)?.prioridad || 'normal';
    } finally {
      origen.disabled = false;
    }
  }

  // Eliminar en dos pasos (sin ventana del navegador): el primer clic pide confirmar
  async function eliminar(t, boton) {
    if (!boton.classList.contains('confirmar')) {
      boton.classList.add('confirmar');
      boton.title = 'Clic otra vez para eliminar';
      boton.setAttribute('aria-label', 'Confirmar: eliminar reporte y sus archivos');
      avisar(`¿Eliminar el reporte #${t.id} con su conversación y archivos? Vuelve a pulsar el botón rojo para confirmar.`, 'info');
      clearTimeout(boton.t);
      boton.t = setTimeout(() => { boton.classList.remove('confirmar'); boton.title = 'Eliminar reporte'; boton.setAttribute('aria-label', 'Eliminar reporte'); }, 4000);
      return;
    }
    boton.disabled = true;
    try {
      await api(`/admin/tickets/${t.id}`, { method: 'DELETE' });
      avisar(`Reporte #${t.id} eliminado`, 'ok');
      detalleVacio();
      cargar();
    } catch (e) {
      avisar(e.message);
      boton.disabled = false;
    }
  }

  /* ───────── Controles de la lista ───────── */
  filtros.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filtro]');
    if (!chip) return;
    filtro = chip.dataset.filtro;
    filtros.querySelectorAll('[data-filtro]').forEach((c) => {
      c.classList.toggle('activo', c === chip);
      c.setAttribute('aria-pressed', String(c === chip));
    });
    cargar();
  });
  let tBuscar;
  const limpiar = $('soLimpiar');
  const marcarBusqueda = () => { if (limpiar) limpiar.hidden = !buscar.value; };
  buscar.addEventListener('input', () => { marcarBusqueda(); clearTimeout(tBuscar); tBuscar = setTimeout(cargar, 280); });
  buscar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && buscar.value) { e.preventDefault(); buscar.value = ''; marcarBusqueda(); cargar(); }
    if (e.key === 'ArrowDown') { const p = lista.querySelector('.so-item[data-id]'); if (p) { e.preventDefault(); p.focus(); } }
  });
  limpiar?.addEventListener('click', () => { buscar.value = ''; marcarBusqueda(); buscar.focus(); cargar(); });
  // «/» lleva al buscador (si no se está escribiendo en otro campo)
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || !vistaTab.classList.contains('active')) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault();
    buscar.focus();
    buscar.select();
  });
  // ↑ / ↓ recorren la lista y abren el reporte enfocado
  lista.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...lista.querySelectorAll('.so-item[data-id]')];
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const sig = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (sig === items[i]) return;
    sig.focus();
    sig.scrollIntoView({ block: 'nearest' });
    abrir(Number(sig.dataset.id), { enfocarChat: false });
  });

  $('soExportar').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const r = await fetch('/api/soporte/admin/exportar.csv', { headers: { Authorization: `Bearer ${token()}` } });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      const a = el('a');
      a.href = url;
      a.download = `soporte-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      avisar(`No se pudo exportar: ${err.message}`);
    } finally {
      b.disabled = false;
    }
  });

  /* ───────── Tiempo real ───────── */
  conectarTiempoReal((evento, datos) => {
    if (evento === 'conectado') { conexion.classList.add('en-linea'); conexion.lastChild.textContent = 'En vivo'; cargar(); return; }
    if (evento === 'desconectado') { conexion.classList.remove('en-linea'); conexion.lastChild.textContent = 'Reconectando…'; return; }
    if (evento === 'mensaje') {
      const abierto = chat?.recibir('mensaje', datos);
      const viendo = abierto && vistaTab.classList.contains('active') && !document.hidden;
      if (viendo && datos.autor === 'usuario') chat.refrescar(); // marca como leído
      recargaSuave();
      return;
    }
    if (evento === 'ticket') {
      if (datos.eliminado && datos.id === seleccionado) { avisar(`El reporte #${datos.id} fue eliminado`, 'info'); detalleVacio(); }
      else if (datos.estado && datos.id === seleccionado) reflejarEstado(datos.estado); // p. ej. desde otra pestaña
      if (datos.nuevo) avisar('Llegó un nuevo reporte de soporte', 'info');
      recargaSuave();
      return;
    }
    if (evento === 'leido' || evento === 'escribiendo') chat?.recibir(evento, datos);
  });

  // Al abrir la pestaña o volver a la ventana con un reporte abierto: se actualiza y se marca como leído
  new MutationObserver(() => { if (vistaTab.classList.contains('active')) { cargar(); if (seleccionado) chat?.refrescar(); } })
    .observe(vistaTab, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && vistaTab.classList.contains('active') && seleccionado) chat?.refrescar().then(recargaSuave);
  });

  detalleVacio();
  cargar();
}
