// Tema claro / oscuro de toda la app (menos el simulador 3D).
// - El script en línea del <head> de cada página ya puso <html data-tema> antes de pintar (sin destello blanco).
// - Aquí: el botón sol/luna, guardar la elección y, si no hay elección guardada, seguir al sistema en vivo.
// - Avisa del cambio con el evento "steam:tema" (las gráficas lo escuchan: scripts/graficas-tema.js).
// Estilos del botón y de la paleta oscura: Css/tema.css.
const CLAVE = 'steam-tema';
const sistema = window.matchMedia('(prefers-color-scheme: dark)');

const guardado = () => {
  try { const t = localStorage.getItem(CLAVE); return t === 'claro' || t === 'oscuro' ? t : null; } catch { return null; }
};
const actual = () => document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro';

function aplicar(tema, animado = false) {
  const html = document.documentElement;
  if (animado && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    html.classList.add('tema-cambiando');
    setTimeout(() => html.classList.remove('tema-cambiando'), 400);
  }
  html.dataset.tema = tema;
  // Color de la barra del navegador en el celular
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
  meta.content = tema === 'oscuro' ? '#0e1613' : '#f6f5ef';
  document.querySelectorAll('.tema-boton').forEach(actualizarBoton);
  document.dispatchEvent(new CustomEvent('steam:tema', { detail: { tema } }));
}

function actualizarBoton(boton) {
  const oscuro = actual() === 'oscuro';
  const texto = oscuro ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
  boton.setAttribute('aria-label', texto);
  boton.title = texto;
  boton.setAttribute('aria-pressed', String(oscuro));
}

// Dónde va el botón en cada página (el primero que exista); si ninguno, flota abajo a la izquierda
const LUGARES = [
  ['.topbar-right', 'prepend'],      // paneles de alumno, docente y administrador
  ['.learn-topbar', 'prepend'],      // lecciones
  ['.home-nav nav', 'prepend'],      // portada
  ['.topbar nav', 'prepend'],        // catálogo (proyectos.html)
  ['.mc-header', 'append'],          // mis calificaciones
];

function crearBoton() {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'tema-boton';
  boton.innerHTML = `
    <svg class="tema-luna" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z"/></svg>
    <svg class="tema-sol" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>`;
  boton.addEventListener('click', () => {
    const nuevo = actual() === 'oscuro' ? 'claro' : 'oscuro';
    try { localStorage.setItem(CLAVE, nuevo); } catch { /* sin almacenamiento: solo esta visita */ }
    aplicar(nuevo, true);
  });
  const lugar = LUGARES.map(([sel, modo]) => [document.querySelector(sel), modo]).find(([el]) => el);
  if (lugar) lugar[0][lugar[1]](boton);
  else { boton.classList.add('flotante'); document.body.appendChild(boton); }
  actualizarBoton(boton);
}

// Sin elección guardada, se sigue al sistema (también si cambia mientras la página está abierta)
sistema.addEventListener('change', (e) => { if (!guardado()) aplicar(e.matches ? 'oscuro' : 'claro', true); });
// Por si el script del <head> faltara en alguna página
if (!document.documentElement.dataset.tema) aplicar(guardado() || (sistema.matches ? 'oscuro' : 'claro'));
else aplicar(actual());
crearBoton();
