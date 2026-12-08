// Gráficas (Chart.js) legibles en tema claro y oscuro: color de textos de ejes y leyendas, y cuadrícula.
// Se aplica al cargar y cada vez que cambia el tema (evento "steam:tema" de scripts/tema.js).
// Solo lo cargan las páginas con gráficas (paneles de alumno, docente y administrador).
import { Chart } from 'chart.js';

const CLARO = { texto: '#666', borde: 'rgba(0,0,0,0.1)' }; // valores originales de Chart.js
const OSCURO = { texto: '#b0c1b8', borde: 'rgba(186, 224, 205, 0.12)', cuadricula: 'rgba(186, 224, 205, 0.08)' };

// Colores de la marca → su versión clara, para que barras, líneas y rebanadas se vean sobre fondo oscuro
const ACLARAR = { '234e40': '63bd95', '2f8f5b': '63bd95', '3a6fa8': '7eb1e6', 'c29540': 'e3b866', '7a5a96': 'bea0dc', 'b24b32': 'e98466', '6f8379': 'a7bab0' };
function aclarar(color) {
  if (Array.isArray(color)) return color.map(aclarar);
  if (typeof color !== 'string') return color;
  return color
    .replace(/#([0-9a-f]{6})/gi, (m, hex) => (ACLARAR[hex.toLowerCase()] ? `#${ACLARAR[hex.toLowerCase()]}` : m))
    .replace(/rgba\(\s*35\s*,\s*78\s*,\s*64\s*,/g, 'rgba(99, 189, 149,');
}
const PROPIEDADES = ['backgroundColor', 'borderColor', 'hoverBackgroundColor', 'hoverBorderColor', 'pointBackgroundColor', 'pointBorderColor'];
function colorearDatos(grafica, oscuro) {
  (grafica.data?.datasets || []).forEach((serie) => {
    if (!serie._coloresClaro) serie._coloresClaro = Object.fromEntries(PROPIEDADES.map((p) => [p, serie[p]]));
    PROPIEDADES.forEach((p) => {
      if (serie._coloresClaro[p] === undefined) return;
      serie[p] = oscuro ? aclarar(serie._coloresClaro[p]) : serie._coloresClaro[p];
    });
  });
}

// Separación entre rebanadas de la dona. "elements.arc" solo existe después de registrar ArcElement
// (la página llama a Chart.register después de que este módulo puede haberse ejecutado).
function colorearArcos(oscuro) {
  const arco = Chart.defaults.elements?.arc;
  if (arco) arco.borderColor = oscuro ? '#16221d' : '#fff';
}

function aplicar() {
  const oscuro = document.documentElement.dataset.tema === 'oscuro';
  Chart.defaults.color = oscuro ? OSCURO.texto : CLARO.texto;
  Chart.defaults.borderColor = oscuro ? OSCURO.borde : CLARO.borde;
  colorearArcos(oscuro);
  Object.values(Chart.instances).forEach((grafica) => {
    colorearDatos(grafica, oscuro);
    // Las cuadrículas con color propio (verde muy tenue) se aclaran en oscuro y vuelven a su color en claro
    Object.values(grafica.options.scales || {}).forEach((escala) => {
      if (!escala.grid) return;
      if (escala.grid._colorClaro === undefined) escala.grid._colorClaro = escala.grid.color;
      escala.grid.color = oscuro ? OSCURO.cuadricula : escala.grid._colorClaro;
    });
    grafica.update('none');
  });
}

// Las gráficas que se creen después también nacen con los colores del tema actual
Chart.register({
  id: 'temaSteam',
  beforeInit(grafica) {
    colorearArcos(document.documentElement.dataset.tema === 'oscuro');
    if (document.documentElement.dataset.tema !== 'oscuro') return;
    colorearDatos(grafica, true);
    Object.values(grafica.options.scales || {}).forEach((escala) => {
      if (!escala.grid) return;
      escala.grid._colorClaro = escala.grid.color;
      escala.grid.color = OSCURO.cuadricula;
    });
  },
});

document.addEventListener('steam:tema', aplicar);
aplicar();
// Las gráficas creadas antes de que cargue la tipografía (Inter) miden sus etiquetas con la fuente de respaldo,
// más angosta, y luego se cortan ("nicios de sesión"). Al terminar de cargar las fuentes se vuelven a medir.
document.fonts?.ready.then(() => Object.values(Chart.instances).forEach((grafica) => grafica.update('none')));
