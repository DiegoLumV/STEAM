// Panel Administrativo: buscador superior con resultados al instante y tolerante a errores de escritura.
// Busca secciones y acciones del panel, usuarios, proyectos y actividad reciente.
// Solo lee datos con las mismas rutas GET que ya usa el panel (no cambia nada del servidor) y,
// al elegir un resultado, usa lo que ya existe: window.switchTab, el filtro de la tabla de usuarios y los botones.
// Estilos en Css/panel-animaciones.css (sección "Buscador con resultados").

const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ── Comparación tolerante a errores ── */
// Minúsculas y sin acentos: "Estadísticas" y "estadisticas" son lo mismo.
const normalizar = (texto) => (texto ?? '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Distancia entre dos palabras: cuántas letras hay que cambiar, quitar, poner o intercambiar (Damerau-Levenshtein).
// Se corta en cuanto supera "maximo" para que sea rápida.
function distancia(a, b, maximo) {
  if (Math.abs(a.length - b.length) > maximo) return maximo + 1;
  let anterior2 = null;
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const actual = [i];
    let menorDeLaFila = i;
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      let valor = Math.min(anterior[j] + 1, actual[j - 1] + 1, anterior[j - 1] + costo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) valor = Math.min(valor, anterior2[j - 2] + 1);
      actual[j] = valor;
      if (valor < menorDeLaFila) menorDeLaFila = valor;
    }
    if (menorDeLaFila > maximo) return maximo + 1;
    anterior2 = anterior;
    anterior = actual;
  }
  return anterior[b.length];
}

// Cuántos errores se perdonan según el largo de la palabra escrita.
const erroresPermitidos = (largo) => (largo <= 3 ? 0 : largo <= 5 ? 1 : largo <= 9 ? 2 : 3);

// Puntúa qué tan bien coincide la búsqueda con un texto. Devuelve null si no coincide.
function puntuar(consulta, texto) {
  if (!consulta || !texto) return null;
  const posicion = texto.indexOf(consulta);
  if (posicion === 0) return { puntos: 100, aproximado: false };
  if (posicion > 0) return { puntos: /[\s@._-]/.test(texto[posicion - 1]) ? 90 : 75, aproximado: false };
  // Palabra por palabra: cada palabra buscada debe parecerse a alguna palabra del texto.
  const buscadas = consulta.split(/\s+/).filter(Boolean);
  const delTexto = texto.split(/[\s@._/-]+/).filter(Boolean);
  let total = 0;
  for (const buscada of buscadas) {
    let mejor = 0;
    for (const palabra of delTexto) {
      if (palabra.startsWith(buscada)) { mejor = Math.max(mejor, 70); continue; }
      const permitidos = erroresPermitidos(buscada.length);
      if (!permitidos) continue;
      // Se compara con la palabra completa y con su inicio (por si aún no se termina de escribir).
      for (const candidata of [palabra, palabra.slice(0, buscada.length), palabra.slice(0, buscada.length + 1)]) {
        const d = distancia(buscada, candidata, permitidos);
        if (d <= permitidos) mejor = Math.max(mejor, 60 - d * 12);
      }
    }
    if (!mejor) return null;
    total += mejor;
  }
  return { puntos: total / buscadas.length, aproximado: true };
}

/* ── Qué se puede buscar ── */
const ir = (pestana) => window.switchTab?.(pestana);
const pulsar = (selector) => document.querySelector(selector)?.click();

const SECCIONES = [
  { titulo: 'Inicio', sub: 'Resumen del panel', claves: 'inicio resumen panel principal tablero', icono: 'seccion', accion: () => ir('tab-resumen') },
  { titulo: 'Usuarios', sub: 'Directorio de cuentas y roles', claves: 'usuarios alumnos maestros docentes cuentas directorio roles', icono: 'seccion', accion: () => ir('tab-usuarios') },
  { titulo: 'Proyectos', sub: 'Catálogo de proyectos STEAM', claves: 'proyectos simuladores catalogo rutas cursos', icono: 'seccion', accion: () => ir('tab-proyectos') },
  { titulo: 'Estadísticas', sub: 'Gráficas y reporte de calificaciones', claves: 'estadisticas graficas metricas reporte calificaciones', icono: 'seccion', accion: () => ir('tab-estadisticas') },
  { titulo: 'Actividad y Logs', sub: 'Registro de actividad del sistema', claves: 'actividad logs registro auditoria historial bitacora', icono: 'seccion', accion: () => ir('tab-actividad') },
  { titulo: 'Configuración', sub: 'Parámetros del sistema y tu perfil', claves: 'configuracion ajustes perfil sistema parametros', icono: 'seccion', accion: () => ir('tab-configuracion') },
  { titulo: 'Nuevo usuario', sub: 'Acción · abre el formulario', claves: 'nuevo usuario agregar crear alta registrar cuenta', icono: 'accion', accion: () => pulsar('#btnAddUser') },
  { titulo: 'Nuevo proyecto', sub: 'Acción · abre el formulario', claves: 'nuevo proyecto agregar crear simulador', icono: 'accion', accion: () => { ir('tab-proyectos'); pulsar('#btnCreateProject'); } },
  { titulo: 'Exportar reporte (CSV)', sub: 'Acción · descarga el reporte de alumnos', claves: 'exportar reporte csv descargar excel calificaciones alumnos', icono: 'accion', accion: () => pulsar('#btnExportCSV') },
];

const NOMBRE_ROL = { alumno: 'Alumno', maestro: 'Docente', admin: 'Administrador' };

// Datos leídos con las mismas rutas GET que usa el panel; se guardan un minuto.
const datos = { usuarios: [], proyectos: [], actividad: [], hora: 0, pendiente: null };
function cargarDatos() {
  if (Date.now() - datos.hora < 60000) return Promise.resolve();
  if (datos.pendiente) return datos.pendiente;
  const token = localStorage.getItem('token');
  if (!token) return Promise.resolve();
  const pedir = (ruta, clave) => fetch(ruta, { headers: { Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : {}))
    .then((d) => (Array.isArray(d?.[clave]) ? d[clave] : []))
    .catch(() => []);
  datos.pendiente = Promise.all([
    pedir('/api/admin/users', 'users'),
    pedir('/api/admin/proyectos', 'proyectos'),
    pedir('/api/admin/actividad?limit=50', 'actividad'),
  ]).then(([usuarios, proyectos, actividad]) => {
    Object.assign(datos, { usuarios, proyectos, actividad, hora: Date.now(), pendiente: null });
  });
  return datos.pendiente;
}

// Todas las cosas buscables, con los textos contra los que se compara.
function indice() {
  const usuarios = datos.usuarios.map((u) => ({
    grupo: 'Usuarios',
    titulo: u.nombre_completo || u.email,
    sub: `${u.email} · ${NOMBRE_ROL[u.rol] || u.rol}`,
    textos: [u.nombre_completo, u.email, NOMBRE_ROL[u.rol], u.rol],
    icono: 'usuario',
    rol: u.rol,
    accion: () => verUsuario(u),
  }));
  const proyectos = datos.proyectos.map((p) => ({
    grupo: 'Proyectos',
    titulo: p.nombre,
    sub: `${p.activo ? 'Activo' : 'Inactivo'}${p.descripcion ? ` · ${p.descripcion}` : ''}`,
    textos: [p.nombre, p.descripcion],
    icono: 'proyecto',
    accion: () => verProyecto(p),
  }));
  const actividad = datos.actividad.map((a) => {
    const accionTexto = (a.tipo_accion || '').replace(/_/g, ' ');
    return {
      grupo: 'Actividad',
      titulo: `${a.usuario || 'Sistema'}: ${accionTexto}`,
      sub: a.creado_en ? new Date(a.creado_en).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '',
      textos: [a.usuario, accionTexto],
      icono: 'actividad',
      accion: () => ir('tab-actividad'),
    };
  });
  const secciones = SECCIONES.map((s) => ({ ...s, grupo: 'Secciones y acciones', textos: [s.titulo, s.claves] }));
  return [...secciones, ...usuarios, ...proyectos, ...actividad];
}

const LIMITE_POR_GRUPO = { 'Secciones y acciones': 4, Usuarios: 5, Proyectos: 4, Actividad: 3 };

function buscar(consultaOriginal) {
  const consulta = normalizar(consultaOriginal);
  if (!consulta) return { grupos: [], aproximado: false, total: 0 };
  const encontrados = [];
  for (const item of indice()) {
    let mejor = null;
    item.textos.forEach((t, i) => {
      const r = puntuar(consulta, normalizar(t));
      if (!r) return;
      const puntos = r.puntos * (i === 0 ? 1 : 0.85); // el título pesa más
      if (!mejor || puntos > mejor.puntos) mejor = { puntos, aproximado: r.aproximado };
    });
    if (mejor) encontrados.push({ ...item, ...mejor });
  }
  encontrados.sort((a, b) => b.puntos - a.puntos);
  const grupos = [];
  for (const nombre of Object.keys(LIMITE_POR_GRUPO)) {
    const items = encontrados.filter((e) => e.grupo === nombre).slice(0, LIMITE_POR_GRUPO[nombre]);
    if (items.length) grupos.push({ nombre, items });
  }
  const mostrados = grupos.flatMap((g) => g.items);
  return { grupos, total: mostrados.length, aproximado: mostrados.length > 0 && mostrados.every((e) => e.aproximado) };
}

/* ── Qué pasa al elegir un usuario o un proyecto ── */
function destacar(el, clase) {
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: reducirMovimiento.matches ? 'auto' : 'smooth' });
  el.classList.remove(clase);
  void el.offsetWidth;
  el.classList.add(clase);
}

function verUsuario(u) {
  ir('tab-usuarios');
  const filtroRol = document.getElementById('filterUserRole');
  if (filtroRol && filtroRol.value) {
    filtroRol.value = '';
    filtroRol.dispatchEvent(new Event('change'));
  }
  const filtroTabla = document.getElementById('searchInput');
  if (filtroTabla) {
    filtroTabla.value = u.email; // usa el filtro que ya tiene la tabla
    filtroTabla.dispatchEvent(new Event('input'));
  }
  requestAnimationFrame(() => {
    const fila = [...document.querySelectorAll('#usersTableBody tr')].find((tr) => tr.textContent.includes(u.email));
    destacar(fila, 'fila-destacada');
  });
}

function verProyecto(p) {
  ir('tab-proyectos');
  requestAnimationFrame(() => {
    const tarjeta = [...document.querySelectorAll('#projectsCardsContainer .course-card-item')]
      .find((t) => normalizar(t.querySelector('.course-card-title')?.textContent) === normalizar(p.nombre));
    destacar(tarjeta, 'tarjeta-destacada');
  });
}

/* ── Cuadro de resultados ── */
const ICONOS = {
  seccion: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  accion: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  proyecto: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  actividad: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};

function iniciales(nombre) {
  return (nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}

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
    // Se limpia el buscador (y con él el filtro de la tabla que administracion.js le copia) antes de ir al resultado.
    buscador.value = '';
    buscador.dispatchEvent(new Event('input'));
    buscador.blur();
    opcion.item.accion();
  };

  const pintar = () => {
    const consulta = buscador.value;
    if (!normalizar(consulta)) { cerrar(); return; }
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
      vacio.textContent = datos.pendiente ? 'Buscando…' : `Sin resultados para «${consulta.trim()}». Prueba con otra palabra.`;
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
        icono.className = `res-icono res-${item.icono}${item.rol ? ` rol-${item.rol}` : ''}`;
        if (item.icono === 'usuario') icono.textContent = iniciales(item.titulo);
        else icono.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[item.icono]}</svg>`; // íconos fijos, sin datos del usuario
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
    if (total) {
      const pie = document.createElement('div');
      pie.className = 'res-pie';
      pie.innerHTML = '<span><kbd>↑</kbd><kbd>↓</kbd> moverse</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> cerrar</span>';
      panel.appendChild(pie);
    }
    panel.hidden = false;
    buscador.setAttribute('aria-expanded', 'true');
    marcar(opciones.length ? 0 : -1);
  };

  buscador.addEventListener('focus', () => {
    cargarDatos().then(() => { if (document.activeElement === buscador) pintar(); });
    if (buscador.value) pintar();
  });
  buscador.addEventListener('input', () => {
    pintar();
    if (datos.pendiente || Date.now() - datos.hora >= 60000) cargarDatos().then(() => { if (!panel.hidden) pintar(); });
  });
  buscador.addEventListener('keydown', (e) => {
    if (panel.hidden) return;
    if (e.key === 'ArrowDown' && opciones.length) { e.preventDefault(); marcar((elegido + 1) % opciones.length); }
    else if (e.key === 'ArrowUp' && opciones.length) { e.preventDefault(); marcar((elegido - 1 + opciones.length) % opciones.length); }
    else if (e.key === 'Enter' && elegido >= 0) { e.preventDefault(); elegir(elegido); }
    else if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } // el primer Esc cierra los resultados; el segundo sale del buscador
  });
  buscador.addEventListener('blur', () => setTimeout(cerrar, 120));
}

iniciarBuscador();
