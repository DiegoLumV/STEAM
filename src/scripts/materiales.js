// Fase 4 (parte 1): datos actuales de materiales, centralizados.
// Son exactamente los valores que había en LABELS, EMOJIS y RESISTANCE de casa.js (sin correcciones ni materiales nuevos).
// resistencia: null donde RESISTANCE no tenía valor (roof).
// icono: nombre del icono SVG (Css/iconos.css) que sustituye al emoji que había antes.
export const MATERIALES = {
  block: { label: 'Block', icono: 'ladrillo', resistencia: 0.9 },
  madera: { label: 'Madera', icono: 'madera', resistencia: 0.25 },
  lamina: { label: 'Lámina', icono: 'lamina', resistencia: 0.75 },
  teja: { label: 'Teja', icono: 'ladrillo', resistencia: 0.85 },
  roof: { label: 'Techo', icono: 'casa', resistencia: null },
  foco: { label: 'Foco', icono: 'foco', resistencia: 0.3 },
  puerta: { label: 'Puerta', icono: 'puerta', resistencia: 0.5 },
  barillas: { label: 'Barillas', icono: 'engrane', resistencia: 0.85 },
  ventana: { label: 'Ventana', icono: 'ventana', resistencia: 0.4 },
  concreto: { label: 'Concreto', icono: 'concreto', resistencia: 0.95 },
  vitropiso: { label: 'Vitropiso', icono: 'vitropiso', resistencia: 0.7 },
  lampara: { label: 'Lámpara', icono: 'lampara', resistencia: 0.4 },
};
