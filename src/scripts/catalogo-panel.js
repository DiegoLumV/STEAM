// Catálogo de proyectos DENTRO de los paneles (alumno, docente y administrador), para no salir del menú
// vertical: antes el menú llevaba a proyectos.html, otra página con otra barra y menos opciones.
// Se monta en cada <section data-catalogo="alumno|docente|admin" data-hash="…"> y busca sus partes por clase
// (.ex-lista, .ex-cuenta, .ex-aviso, .ex-continuar).
// - Alumno: su avance en cada proyecto (lecciones, objetivos, "donde te quedaste") y botones para continuar.
// - Docente y administrador: el catálogo tal como lo ven los alumnos, sin datos personales.
// Mismos estados y enlaces que proyectos.html (scripts/proyectos-catalogo.js). Solo lee (GET) y solo al abrir
// la pestaña. Los enlaces del panel a proyectos.html abren esta pestaña. Estilos en Css/catalogo-panel.css.
import { ILUSTRACION_CASA, DESCRIPCION_CASA, ETIQUETAS_CASA, leccionesCompletas, describirProyecto } from './proyectos-catalogo.js';
import { icono } from './iconos.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RECARGA = 60000; // al volver a la pestaña, se actualiza si los datos tienen más de 1 min
const CLASE_ESTADO = { Entregado: 'entregado', 'En curso': 'progreso', 'Sin iniciar': 'pendiente', 'Progreso no disponible': 'pendiente', Disponible: 'progreso' };

async function get(url) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, signal: AbortSignal.timeout(12000) });
  if (r.status === 401) { location.replace('index.html'); throw new Error('Sesión vencida'); }
  if (!r.ok) throw new Error('No disponible');
  return r.json();
}

function tarjeta(project, d, i, alumno) {
  const objetivos = d.guardado ? `
    <div class="ex-avance">
      <div class="ex-avance-texto"><span>Objetivos de construcción</span><strong>${esc(d.guardado.objetivos_completos)} de ${esc(d.guardado.objetivos_total)}</strong></div>
      <div class="ex-barra"><span style="--avance:${d.guardado.objetivos_total ? Math.round((d.guardado.objetivos_completos / d.guardado.objetivos_total) * 100) : 0}"></span></div>
    </div>` : '';
  // El conteo de objetivos ya va en la barra; el resto de detalles, en líneas
  const detalles = d.detalles.filter((t) => !/objetivos de construcción/.test(t));
  return `
    <article class="ex-proyecto${d.entregado ? ' entregado' : d.iniciado ? ' en-curso' : ''}" style="--i:${i}">
      <div class="ex-arte${project.imagen_v ? ' con-portada' : ''}">
        ${project.imagen_v
          // Portada subida por el administrador; si no carga, vuelve a la ilustración de siempre
          ? `<img class="ex-arte-foto" src="/api/proyectos/${encodeURIComponent(project.id)}/imagen?v=${encodeURIComponent(project.imagen_v)}" alt="" loading="lazy" onerror="this.parentElement.classList.remove('con-portada');this.remove()">`
          : d.casa ? ILUSTRACION_CASA : `<span class="ex-arte-icono">${icono('destellos')}</span>`}
        <span class="ex-arte-etiqueta">${d.casa ? 'Diseña · Construye · Experimenta' : 'Un nuevo reto STEAM'}</span>
      </div>
      <div class="ex-cuerpo">
        <span class="status-pill status-${CLASE_ESTADO[d.estado] || 'pendiente'}">${esc(d.estado)}</span>
        <h3>${esc(project.nombre)}</h3>
        <p class="ex-descripcion">${esc(d.casa ? DESCRIPCION_CASA : project.descripcion || 'Explora este proyecto y descubre su reto.')}</p>
        ${d.casa ? `<div class="ex-etiquetas">${ETIQUETAS_CASA.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
        ${objetivos}
        ${detalles.length ? `<ul class="ex-detalles">${detalles.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        <div class="ex-acciones">
          ${d.href ? `<a class="btn-classroom-dark ex-principal" href="${esc(d.href)}">${esc(d.accion)} <span aria-hidden="true">→</span></a>` : '<span class="ex-sin-acceso">Acceso aún no disponible</span>'}
          ${alumno && !d.entregado ? `<a class="btn-card-action" href="alumno.html?proyecto=${encodeURIComponent(project.id)}">Ver mi progreso</a>` : ''}
        </div>
      </div>
    </article>`;
}

function montar(vista) {
  const alumno = vista.dataset.catalogo === 'alumno';
  const parte = (clase) => vista.querySelector(`.${clase}`);
  const lista = parte('ex-lista');
  const aviso = parte('ex-aviso');
  const cuenta = parte('ex-cuenta');
  const continuar = parte('ex-continuar');
  if (!lista) return;
  let cargando = false;
  let ultimaCarga = 0;

  async function cargar() {
    if (cargando) return;
    cargando = true;
    if (aviso) aviso.hidden = true;
    if (!ultimaCarga) lista.innerHTML = '<div class="ex-proyecto cargando"></div>';
    try {
      const { proyectos = [] } = await get('/api/proyectos');
      let ctx = { alumno: false, progresoOK: true, progreso: [], lecciones: null };
      let parcial = false;
      if (alumno) {
        const [dashboard, modulos] = await Promise.allSettled([get('/api/alumno/dashboard'), get('/api/progreso-modulos')]);
        ctx = {
          alumno: true,
          progresoOK: dashboard.status === 'fulfilled',
          progreso: dashboard.status === 'fulfilled' ? dashboard.value.proyectos || [] : [],
          lecciones: modulos.status === 'fulfilled' ? leccionesCompletas(modulos.value.completed) : null,
        };
        parcial = dashboard.status !== 'fulfilled' || modulos.status !== 'fulfilled';
      }
      const descritos = proyectos.map((p) => ({ p, d: describirProyecto(p, ctx) }));
      if (cuenta) cuenta.textContent = `${proyectos.length} ${proyectos.length === 1 ? 'proyecto disponible' : 'proyectos disponibles'}`;
      lista.innerHTML = proyectos.length
        ? descritos.map(({ p, d }, i) => tarjeta(p, d, i, alumno)).join('')
        : `<div class="ex-vacio">${icono('caja')}<strong>Todavía no hay proyectos activos</strong><span>${alumno ? 'Tu docente te indicará cuándo estarán disponibles.' : 'Los proyectos activos aparecerán aquí.'}</span></div>`;

      // "Donde te quedaste" (solo alumno): el proyecto en curso guardado más recientemente
      if (continuar) {
        const enCurso = alumno && descritos
          .filter(({ d }) => d.iniciado && !d.entregado && d.href)
          .sort((a, b) => (Date.parse(b.d.guardado?.ultimo_guardado) || 0) - (Date.parse(a.d.guardado?.ultimo_guardado) || 0))[0];
        continuar.hidden = !enCurso;
        if (enCurso) {
          continuar.innerHTML = `
            <span class="ex-continuar-icono">${icono('reproducir')}</span>
            <div><span class="ex-continuar-ceja">Donde te quedaste</span><strong>${esc(enCurso.p.nombre)}</strong><span>Retoma tu trabajo y sigue avanzando a tu ritmo.</span></div>
            <a class="btn-classroom-primary" href="${esc(enCurso.d.href)}">Continuar proyecto →</a>`;
        }
      }
      // Si no se pudo leer todo el avance del alumno, se avisa sin bloquear
      if (aviso && parcial && proyectos.length) {
        aviso.innerHTML = `${icono('info')}<span>No pudimos recuperar todo tu avance en este momento. Puedes entrar a los proyectos de todos modos.</span><button type="button" class="ex-reintentar">Volver a intentar</button>`;
        aviso.hidden = false;
      }
      ultimaCarga = Date.now();
    } catch {
      lista.innerHTML = `<div class="ex-vacio error">${icono('alerta')}<strong>No pudimos cargar los proyectos</strong><span>Comprueba tu conexión y vuelve a intentar.</span><button type="button" class="ex-reintentar">Volver a intentar</button></div>`;
    } finally {
      cargando = false;
    }
  }

  // Se carga al abrir la pestaña (no al entrar al panel) y se actualiza si los datos ya tienen más de 1 min
  const alAbrir = () => {
    if (vista.classList.contains('active') && Date.now() - ultimaCarga > RECARGA) cargar();
  };
  new MutationObserver(alAbrir).observe(vista, { attributes: true, attributeFilter: ['class'] });
  vista.addEventListener('click', (e) => { if (e.target.closest('.ex-reintentar')) cargar(); });

  // Los enlaces del panel a proyectos.html abren esta pestaña (Ctrl+clic sigue abriendo la página aparte)
  document.addEventListener('click', (e) => {
    const enlace = e.target.closest('a[href="proyectos.html"]');
    if (!enlace || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    window.switchTab?.(vista.id);
    document.querySelector('.classroom-main')?.scrollTo({ top: 0, behavior: 'smooth' });
  });
  // panel.html#explorar (o #catalogo) abre directamente esta pestaña
  if (vista.dataset.hash && location.hash === `#${vista.dataset.hash}`) window.switchTab?.(vista.id);
  alAbrir();
}

document.querySelectorAll('section[data-catalogo]').forEach(montar);
