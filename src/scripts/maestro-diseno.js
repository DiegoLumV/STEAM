// Panel Docente (maestro.html): el mismo diseño de tarjetas de números que el Panel Administrativo (Css/kpi-admin.css).
// No pide datos al servidor ni toca maestro.js: lee los números que ese archivo ya escribió en
//   #statTotal (alumnos), #statEntregados (entregaron; parte de los alumnos),
//   #statPendientes (por calificar; parte de los que entregaron) y #statPromedio («85.5/100» o «—»)
// y agrega a cada tarjeta su marca de agua (el mismo icono en grande) y un detalle con contexto.
// Solo escribe con textContent / nodos. Estilos: Css/kpi-admin.css y Css/maestro-diseno.css.

const grid = document.querySelector('.kpi-docente');

// Número válido (entero o decimal, no negativo) al inicio del texto; si no, null
const num = (el) => {
  const m = (el?.textContent || '').trim().match(/^(\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const pct = (parte, total) => (total > 0 && parte != null ? Math.min(100, Math.max(0, Math.round((parte / total) * 100))) : 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function crear(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

// Barra con uno o varios tramos: [{ ancho, clase }]
function barra(tramos, etiqueta) {
  const b = crear('div', 'kpi-barra');
  b.setAttribute('role', 'img');
  b.setAttribute('aria-label', etiqueta);
  tramos.forEach(({ ancho, clase }) => {
    const s = crear('span', clase || '');
    s.style.setProperty('--ancho', `${ancho}%`);
    b.appendChild(s);
  });
  return b;
}
function leyenda(items) {
  const l = crear('div', 'kpi-leyenda');
  items.forEach(({ clase, texto }) => {
    const it = crear('span', `kpi-leyenda-item ${clase || ''}`);
    it.appendChild(crear('i'));
    it.appendChild(document.createTextNode(texto));
    l.appendChild(it);
  });
  return l;
}
function nota(texto) { return crear('div', 'kpi-nota', texto); }

// Marca de agua: el icono de la tarjeta, en grande, abajo a la derecha (como en el Panel Administrativo)
function marcasDeAgua() {
  grid.querySelectorAll('.kpi-card').forEach((tarjeta) => {
    if (tarjeta.querySelector('.kpi-marca')) return;
    const icono = tarjeta.querySelector('.kpi-icon-pill svg');
    if (!icono) return;
    const marca = icono.cloneNode(true);
    marca.classList.add('kpi-marca');
    marca.setAttribute('aria-hidden', 'true');
    marca.removeAttribute('width');
    marca.removeAttribute('height');
    tarjeta.appendChild(marca);
  });
}

function nivel(promedio) {
  if (promedio >= 90) return { clase: 'excelente', texto: 'Excelente' };
  if (promedio >= 75) return { clase: 'bien', texto: 'Bien' };
  if (promedio >= 60) return { clase: 'regular', texto: 'Regular' };
  return { clase: 'bajo', texto: 'Necesita apoyo' };
}

// Detalle bajo cada número
function pintarDetalles() {
  const el = (id) => document.getElementById(id);
  const total = num(el('statTotal'));
  const entregados = num(el('statEntregados'));
  const pendientes = num(el('statPendientes'));
  const promedio = num(el('statPromedio'));

  const detalles = {
    statTotal: () => {
      if (total == null) return null;
      if (total === 0) return [nota('Aún no tienes alumnos asignados')];
      const sinEntregar = Math.max(0, total - (entregados ?? 0));
      return [
        barra([{ ancho: pct(entregados, total), clase: 'x' }, { ancho: pct(sinEntregar, total), clase: 'd' }],
          `${plural(entregados ?? 0, 'entregó', 'entregaron')} y ${sinEntregar} sin entregar`),
        leyenda([{ clase: 'x', texto: `${entregados ?? 0} entregaron` }, { clase: 'd', texto: `${sinEntregar} sin entregar` }]),
      ];
    },
    statEntregados: () => {
      if (entregados == null || total == null) return null;
      if (total === 0) return [nota('Sin alumnos todavía')];
      const p = pct(entregados, total);
      return [barra([{ ancho: p }], `${p}% del grupo entregó`), nota(`${p}% del grupo`)];
    },
    statPendientes: () => {
      if (pendientes == null || entregados == null) return null;
      if (entregados === 0) return [nota('Nadie ha entregado aún')];
      if (pendientes === 0) return [barra([{ ancho: 100, clase: 'excelente' }], 'Todo calificado'), nota('Todo calificado')];
      const p = pct(pendientes, entregados);
      return [barra([{ ancho: p }], `${p}% de las entregas sin calificar`), nota(`${plural(pendientes, 'entrega', 'entregas')} de ${entregados} sin calificar`)];
    },
    statPromedio: () => {
      if (promedio == null) return [nota('Sin calificaciones aún')];
      const n = nivel(promedio);
      const linea = nota('Nivel');
      linea.appendChild(crear('span', `kpi-nivel ${n.clase}`, n.texto));
      return [barra([{ ancho: Math.min(100, Math.round(promedio)), clase: n.clase }], `Nivel: ${n.texto}`), linea];
    },
  };

  Object.entries(detalles).forEach(([id, hacer]) => {
    const tarjeta = el(id)?.closest('.kpi-card');
    if (!tarjeta) return;
    tarjeta.querySelector('.kpi-extra')?.remove();
    const partes = hacer();
    if (!partes) return;
    const extra = crear('div', 'kpi-extra');
    partes.forEach(p => extra.appendChild(p));
    tarjeta.appendChild(extra);
  });
}

if (grid) {
  marcasDeAgua();
  // panel-animaciones.js hace contar los números desde 0 (data-contando mientras cuenta): se espera al valor final
  let pendiente = 0;
  const alCambiar = () => {
    if (grid.querySelector('.kpi-value[data-contando]')) return;
    cancelAnimationFrame(pendiente);
    pendiente = requestAnimationFrame(pintarDetalles);
  };
  grid.querySelectorAll('.kpi-value').forEach((v) => {
    new MutationObserver(alCambiar).observe(v, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['data-contando'] });
  });
  alCambiar();
}
