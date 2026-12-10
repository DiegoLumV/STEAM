/**
 * intro.js — Intro de bienvenida ("bienvenido al taller") al entrar a la pagina.
 *
 * Standalone a proposito: NO importa nada de Babylon/B3 ni toca el simulador. Es una capa
 * <section id="intro-overlay"> con z-index muy alto (ver viewer.css) que se muestra sola al
 * cargar la pagina y se oculta sola al terminar; el juego (viewer.js) carga exactamente igual
 * detras, sin cambios. Si este archivo fallara en cargar, el <video autoplay> de index.html
 * (si el navegador lo permite) o, en su defecto, nada se ve: el overlay simplemente no se monta
 * y el juego se ve directo. Nunca bloquea el arranque del simulador.
 *
 * Expone window.playIntro(callback) por si en el futuro se quiere disparar a mano (p. ej. un
 * boton "Ver intro de nuevo"); se llama solo una vez al cargar la pagina.
 */
(function () {
  'use strict';

  const DURACION_TEXTO_IN = 900;   // ms: cuando aparece "Bienvenido al taller"
  const DURACION_TEXTO_OUT = 5600; // ms: cuando empieza a desvanecerse (antes del fundido a negro del propio video)

  function playIntro(callback) {
    const overlay = document.getElementById('intro-overlay');
    const cb = typeof callback === 'function' ? callback : () => {};
    if (!overlay) { cb(); return; }   // la seccion no existe (p. ej. se quito del HTML): no hay nada que animar

    const video = document.getElementById('intro-video');
    const btnSkip = document.getElementById('intro-skip');
    const btnSonido = document.getElementById('intro-sonido');
    const reducido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // El boton de sonido arranca DESACTIVADO: mientras la animacion de apertura esta en curso y
    // todavia no se sabe si el navegador permitio el autoplay con audio, no hay nada util que
    // hacer con un clic (evita un clic "en el aire" justo cuando la promesa de video.play()
    // sigue pendiente). Se reactiva solo si hace falta como respaldo (autoplay bloqueado, mas
    // abajo) y, en todo caso, se vuelve a activar en cuanto termina la intro (ver finalizar()).
    if (btnSonido) btnSonido.disabled = true;

    let terminado = false;
    function finalizar() {
      if (terminado) return; terminado = true;
      try { video && video.pause(); } catch (e) { /* ignora */ }
      if (btnSonido) btnSonido.disabled = false;   // se reactiva apenas termina la animacion de apertura
      if (reducido) { overlay.remove(); window.dispatchEvent(new CustomEvent('introFinished')); cb(); return; }   // sin fundido: se quita al instante
      overlay.classList.add('intro-saliendo');
      const quitar = () => { overlay.remove(); };
      // espera el fundido CSS (ver .intro-saliendo en viewer.css); si algo falla, quita igual a los 900ms
      overlay.addEventListener('transitionend', quitar, { once: true });
      setTimeout(quitar, 900);
      window.dispatchEvent(new CustomEvent('introFinished'));
      cb();
    }

    // Carga rapida: en celulares/tabletas, con "ahorro de datos" o con red lenta NO se descarga el video (2.7 MB que
    // competirian con el modelo 3D por el ancho de banda): la intro se salta y el simulador aparece en cuanto esta listo.
    // En computadora con buena red el video se pide aqui (el HTML ya no lo descarga solo).
    const con = navigator.connection || {};
    const movil = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth < 820;
    const redLenta = !!con.saveData || /(^|-)(2g|3g)$/.test(con.effectiveType || '');
    if (video && !reducido && !movil && !redLenta && video.dataset.src && !video.getAttribute('src')) video.src = video.dataset.src;
    // Accesibilidad: con "movimiento reducido" se salta directo, sin reproducir el video.
    if (reducido || !video || movil || redLenta) { finalizar(); return; }

    // El video arranca CON sonido (sin mutear) y no se deja mutear despues: se pidio que suene
    // solo con entrar a la pagina. El unico obstaculo real es que los navegadores BLOQUEAN el
    // autoplay con audio si el alumno aun no interactuo con la pagina (politica de autoplay,
    // no una decision de este proyecto: ningun codigo de pagina puede saltarsela). Por eso se
    // intenta primero con sonido; si el navegador lo rechaza, se reintenta mudo para que el
    // video al menos se vea, y en ESE caso (y solo en ese caso) se muestra el boton para que el
    // propio alumno active el sonido con un clic, que es la unica forma permitida de arrancar
    // audio sin interaccion previa.
    video.muted = false;
    const intentar = video.play();
    const siSeEscucha = () => { if (btnSonido) btnSonido.hidden = true; };               // sonando: no se ofrece boton para mutear
    const siNoSeEscucha = () => {
      // Bloqueado por el navegador: reintenta mudo para que el video se vea, y deja el boton
      // visible como unica via (gesto del alumno) para activar el sonido.
      video.muted = true;
      const reintento = video.play();
      if (reintento && reintento.catch) reintento.catch(() => { /* algunos navegadores bloquean incluso mudo: el overlay se ve igual y "Saltar" sigue disponible */ });
      if (btnSonido) { btnSonido.hidden = false; btnSonido.disabled = false; btnSonido.textContent = '🔇 Activar sonido'; btnSonido.setAttribute('aria-pressed', 'false'); }
    };
    if (intentar && intentar.then) intentar.then(siSeEscucha, siNoSeEscucha);
    else siSeEscucha();

    // Si el video no puede cargar (sin red, archivo movido, etc.) no se queda trabado: pasa solo.
    video.addEventListener('error', () => setTimeout(finalizar, 400), { once: true });
    video.addEventListener('ended', finalizar, { once: true });

    // Texto "Bienvenido al taller": aparece y se desvanece (clases con transicion CSS, nada de JS en cada cuadro).
    const texto = overlay.querySelector('.intro-texto');
    setTimeout(() => texto && texto.classList.add('intro-texto-visible'), DURACION_TEXTO_IN);
    setTimeout(() => texto && texto.classList.remove('intro-texto-visible'), DURACION_TEXTO_OUT);

    // Boton de sonido: SOLO sirve para ACTIVAR el audio cuando el navegador bloqueo el intento
    // automatico (arriba); una vez que suena, el boton se oculta (siSeEscucha) y no vuelve a
    // ofrecer mutear, tal como se pidio. stopPropagation: si no, el clic "sube" hasta el overlay
    // y dispara el salto de la intro (bug ya corregido: "le doy a escuchar audio y se pasa solo").
    if (btnSonido) {
      btnSonido.addEventListener('click', (e) => {
        e.stopPropagation();
        video.muted = false;
        const p = video.play();
        if (p && p.then) p.then(siSeEscucha, () => { /* el navegador lo sigue bloqueando incluso con el clic: caso raro, el boton se queda disponible */ });
        else siSeEscucha();
      });
    }

    // Saltar: boton, clic en cualquier parte del overlay, o tecla Esc/Enter/Espacio.
    if (btnSkip) btnSkip.addEventListener('click', (e) => { e.stopPropagation(); finalizar(); });
    overlay.addEventListener('click', finalizar);
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finalizar(); window.removeEventListener('keydown', onKey); }
    };
    window.addEventListener('keydown', onKey);
  }

  window.playIntro = playIntro;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => playIntro());
  else playIntro();
})();
