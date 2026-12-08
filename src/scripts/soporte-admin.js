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

  function pintarConteos() {
    filtros.querySelectorAll('[data-cuenta]').forEach((n) => {
      const k = n.dataset.cuenta;
      n.textContent = k === 'todos' ? conteos.pendiente + conteos.revisado + conteos.resuelto : conteos[k] ?? 0;
    });
    const n = conteos.pendiente + conteos.sin_leer;
    if (badge) { badge.hidden = !n; badge.textContent = n > 99 ? '99+' : String(n); }
  }

  /* ───────── Lista ───────── */
  function estadoVacio(tituloTxt, texto, reintentar = false) {
    const c = el('div', 'so-vacio');
    c.append(svg(ICONOS.salvavidas), el('strong', null, tituloTxt), el('span', null, texto));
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
      lista.replaceChildren(estadoVacio(hay ? 'Sin resultados' : 'No hay reportes', hay ? 'Prueba con otro filtro o búsqueda.' : 'Cuando un alumno o docente reporte un problema, aparecerá aquí.'));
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
    c.append(svg('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'), el('strong', null, 'Elige un reporte'), el('span', null, 'Aquí verás la conversación y podrás responder, cambiar el estado o la prioridad.'));
    detalle.replaceChildren(c);
  }

  async function abrir(id) {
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
    chat.texto.focus();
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
  buscar.addEventListener('input', () => { clearTimeout(tBuscar); tBuscar = setTimeout(cargar, 280); });
  buscar.addEventListener('keydown', (e) => { if (e.key === 'Escape' && buscar.value) { e.preventDefault(); buscar.value = ''; cargar(); } });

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
