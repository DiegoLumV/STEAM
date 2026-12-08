/*
 * Pantalla de carga «cuaderno escolar» (sandbox.html, estilos en Css/casa-escolar.css).
 * casa.js solo cambia el ancho de #lfill y el texto técnico de #lmsg; aquí se lee ese avance y se pasa a:
 *   - la variable --p de #loading (la casita se dibuja trazo por trazo),
 *   - el porcentaje junto a la regla,
 *   - la lista de pasos en palabras sencillas (palomea los terminados),
 *   - un dato al azar en el post-it.
 * No toca Babylon.js ni casa.js. Script clásico: corre antes de que arranque casa.js (módulo).
 */
(function () {
  const carga = document.getElementById('loading');
  const fill = document.getElementById('lfill');
  if (!carga || !fill) return;

  const DATOS = [
    'Antes de construir una casa se dibuja un plano a escala.',
    'Los cimientos reparten el peso de la casa sobre el suelo.',
    'El concreto se hace con cemento, arena, grava y agua.',
    'El triángulo no se deforma: por eso muchos techos usan armaduras triangulares.',
    'Los constructores dicen: «mide dos veces y corta una».',
    'Las ventanas del lado del sol ayudan a calentar la casa en invierno.',
    'Una puerta suele medir alrededor de 2 metros de alto.',
  ];
  const dato = carga.querySelector('.lc-dato');
  if (dato) dato.textContent = DATOS[Math.floor(Math.random() * DATOS.length)];

  const porciento = carga.querySelector('.lc-porciento');
  const actual = carga.querySelector('.lc-paso-actual');
  const pasos = [...carga.querySelectorAll('.lc-pasos li')];

  function pintar() {
    const p = Math.max(0, Math.min(100, parseFloat(fill.style.width) || 0));
    carga.style.setProperty('--p', p);
    carga.classList.toggle('lc-listo', p >= 100);
    if (porciento) porciento.textContent = Math.round(p) + ' %';
    let enCurso = null;
    pasos.forEach((li, i) => {
      const siguiente = pasos[i + 1] ? Number(pasos[i + 1].dataset.desde) : 100;
      const hecho = p >= siguiente;
      const ahora = !hecho && p >= Number(li.dataset.desde);
      li.classList.toggle('hecho', hecho);
      li.classList.toggle('ahora', ahora);
      if (ahora) enCurso = li;
    });
    if (actual) actual.textContent = p >= 100 ? '¡Listo para construir!' : (enCurso ? enCurso.textContent + '…' : '');
  }

  new MutationObserver(pintar).observe(fill, { attributes: true, attributeFilter: ['style'] });
  pintar();
})();
