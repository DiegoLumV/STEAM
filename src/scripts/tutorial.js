export function startTutorial() {
  const steps = [
    { target: null, title: '¡Bienvenido al simulador!', text: 'Aquí podrás diseñar y construir una casa en 3D. Te daremos un recorrido rápido por las herramientas básicas.' },
    { target: 'c', title: 'Cámara', text: 'Haz clic y arrastra sobre el fondo (o usa las teclas de flecha) para girar la cámara. Usa la rueda del ratón para acercar y alejar la vista.' },
    { target: 'cat-header', title: 'Materiales', text: 'Aquí tienes los bloques individuales. Haz clic en un material y luego en el terreno para colocarlo uno por uno.' },
    { target: 'btnWall', title: 'Construir Paredes y Pisos', text: 'Este botón te permite generar paredes enteras y pisos de forma rápida, definiendo sus dimensiones.' },
    { target: 'cat-puerta', title: 'Puertas y Ventanas', text: 'Las puertas y ventanas se encuentran en el catálogo. Deberás crear un hueco en la pared para poder instalarlas.' },
    { target: 'tip', title: 'Edición', text: 'Haz clic en cualquier objeto colocado para seleccionarlo. Podrás rotarlo, eliminarlo o ver su información en la parte inferior.' },
    { target: 'btnEntregar', title: 'Entrega Final', text: 'Cuando cumplas todos los objetivos de diseño, usa este botón para entregar tu casa y terminar la práctica. ¡Es hora de construir!' }
  ];

  let currentStep = 0;
  
  // Create tutorial UI container
  let overlay = document.getElementById('tut-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'tut-overlay';
    overlay.style.position = 'fixed';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100vw';
    overlay.style.height = '100vh';
    overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.4)';
    overlay.style.zIndex = '9999';
    overlay.style.pointerEvents = 'auto'; // Blocks clicks to the game
    document.body.appendChild(overlay);
  }

  let box = document.getElementById('tut-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'tut-box';
    box.style.position = 'absolute';
    box.style.backgroundColor = 'rgba(20, 30, 50, 0.95)';
    box.style.border = '1px solid rgba(80, 160, 255, 0.5)';
    box.style.borderRadius = '12px';
    box.style.padding = '20px';
    box.style.width = '320px';
    box.style.color = '#fff';
    box.style.boxShadow = '0 10px 30px rgba(0,0,0,0.5)';
    box.style.transition = 'all 0.3s ease';
    box.style.pointerEvents = 'auto';
    overlay.appendChild(box);
  }

  // Flecha que señala lo que se explica. Antes era un glifo de 40 px y pasaba desapercibida (reporte de tester): ahora es un SVG
  // de 48×64 px, con contorno oscuro y brillo, y un pequeño rebote hacia el elemento (se desactiva con «reducir movimiento»).
  const FLECHA_ANCHO = 48, FLECHA_ALTO = 64, FLECHA_SEPARACION = 10;
  const flechaSvg = haciaAbajo => {
    const puntos = haciaAbajo ? '24,62 46,38 32,38 32,2 16,2 16,38 2,38' : '24,2 46,26 32,26 32,62 16,62 16,26 2,26';
    return `<svg class="${haciaAbajo ? 'abajo' : 'arriba'}" width="${FLECHA_ANCHO}" height="${FLECHA_ALTO}" viewBox="0 0 48 64" aria-hidden="true">` +
      `<polygon points="${puntos}" fill="#ffda44" stroke="#1b1400" stroke-width="3" stroke-linejoin="round"/></svg>`;
  };
  // Variante horizontal (→): para cuando el elemento señalado queda fuera de la ventana por la derecha; se pega al borde y apunta hacia él.
  const flechaDerechaSvg = () =>
    `<svg class="derecha" width="${FLECHA_ALTO}" height="${FLECHA_ANCHO}" viewBox="0 0 64 48" aria-hidden="true">` +
    `<polygon points="62,24 38,46 38,32 2,32 2,16 38,16 38,2" fill="#ffda44" stroke="#1b1400" stroke-width="3" stroke-linejoin="round"/></svg>`;
  if (!document.getElementById('tut-arrow-estilo')) {
    const estilo = document.createElement('style');
    estilo.id = 'tut-arrow-estilo';
    estilo.textContent =
      '@keyframes tut-rebote-arriba { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }' +
      '@keyframes tut-rebote-abajo { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(8px); } }' +
      '@keyframes tut-rebote-derecha { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(8px); } }' +
      '#tut-arrow svg { display: block; overflow: visible; filter: drop-shadow(0 0 6px rgba(255, 218, 68, 0.85)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.7)); }' +
      '#tut-arrow svg.arriba { animation: tut-rebote-arriba 1s ease-in-out infinite; }' +
      '#tut-arrow svg.abajo { animation: tut-rebote-abajo 1s ease-in-out infinite; }' +
      '#tut-arrow svg.derecha { animation: tut-rebote-derecha 1s ease-in-out infinite; }' +
      '@media (prefers-reduced-motion: reduce) { #tut-arrow svg { animation: none !important; } }';
    overlay.appendChild(estilo);                       // vive dentro del overlay: se elimina junto con él al terminar
  }

  let arrow = document.getElementById('tut-arrow');
  if (!arrow) {
    arrow = document.createElement('div');
    arrow.id = 'tut-arrow';
    arrow.style.position = 'absolute';
    arrow.style.width = FLECHA_ANCHO + 'px';
    arrow.style.height = FLECHA_ALTO + 'px';
    arrow.style.transition = 'all 0.3s ease';
    arrow.style.zIndex = '10000';
    arrow.innerHTML = flechaSvg(true);
    overlay.appendChild(arrow);
  }

  function renderStep() {
    const step = steps[currentStep];
    
    let html = `
      <h3 style="margin: 0 0 10px 0; color: #5ba8ff; font-size: 18px;">${step.title}</h3>
      <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.5; color: #ccc;">${step.text}</p>
      <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #888;">
        <span>Paso ${currentStep + 1} de ${steps.length}</span>
        <div style="display: flex; gap: 8px;">
          ${currentStep > 0 ? '<button id="tut-prev" style="background: rgba(255,255,255,0.1); border: none; color: white; padding: 6px 12px; border-radius: 6px; cursor: pointer;">Anterior</button>' : ''}
          <button id="tut-next" style="background: #5ba8ff; border: none; color: white; padding: 6px 12px; border-radius: 6px; cursor: pointer;">${currentStep === steps.length - 1 ? 'Terminar' : 'Siguiente'}</button>
        </div>
      </div>
      <div style="margin-top: 12px; text-align: center;">
        <button id="tut-skip" style="background: none; border: none; color: #aaa; text-decoration: underline; cursor: pointer; font-size: 11px;">Omitir tutorial</button>
      </div>
    `;
    box.innerHTML = html;

    if (currentStep > 0) {
      document.getElementById('tut-prev').onclick = () => { currentStep--; renderStep(); };
    }
    document.getElementById('tut-next').onclick = () => {
      if (currentStep === steps.length - 1) {
        finishTutorial();
      } else {
        currentStep++;
        renderStep();
      }
    };
    document.getElementById('tut-skip').onclick = finishTutorial;

    // Positioning
    arrow.style.display = 'none';
    if (!step.target) {
      box.style.top = '50%';
      box.style.left = '50%';
      box.style.transform = 'translate(-50%, -50%)';
    } else {
      const targetEl = document.getElementById(step.target);
      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        
        box.style.top = '50%';
        box.style.left = '50%';
        box.style.transform = 'translate(-50%, -50%)';
        
        arrow.style.display = 'block';
        if (rect.left >= window.innerWidth) {
          // El elemento queda fuera de la ventana (a 800 px la barra superior desborda y «Construir Paredes» cae más allá del borde): no hay dónde
          // señalarlo. La flecha se pega al borde derecho, a su altura, apuntando hacia él (→), y el cuadro avisa de que hay que ampliar la ventana.
          arrow.innerHTML = flechaDerechaSvg();
          arrow.style.width = FLECHA_ALTO + 'px';
          arrow.style.height = FLECHA_ANCHO + 'px';
          arrow.style.left = (window.innerWidth - FLECHA_ALTO - 12) + 'px';       // 12 px de margen: el rebote la mueve 8 px hacia el borde
          arrow.style.top = Math.min(Math.max(4, rect.top + rect.height / 2 - FLECHA_ANCHO / 2), window.innerHeight - FLECHA_ANCHO - 4) + 'px';
          box.querySelector('p').insertAdjacentHTML('afterend',
            '<p id="tut-nota" style="margin: -10px 0 20px 0; font-size: 12px; line-height: 1.4; color: #ffda44;">A este ancho el botón queda fuera de la ventana: amplía la ventana para verlo.</p>');
        } else {
          arrow.style.width = FLECHA_ANCHO + 'px';
          arrow.style.height = FLECHA_ALTO + 'px';
          // Centrada sobre el elemento; solo se corre si el elemento está pegado al borde y la flecha se saldría de la pantalla.
          const izquierda = rect.left + rect.width / 2 - FLECHA_ANCHO / 2;
          arrow.style.left = Math.min(Math.max(4, izquierda), window.innerWidth - FLECHA_ANCHO - 4) + 'px';
          let arriba;
          if (rect.top > window.innerHeight / 2) {
             arrow.innerHTML = flechaSvg(true);                                         // elemento abajo: flecha encima, apuntando hacia abajo
             arriba = rect.top - FLECHA_ALTO - FLECHA_SEPARACION;
          } else {
             arrow.innerHTML = flechaSvg(false);                                        // elemento arriba: flecha debajo, apuntando hacia arriba
             arriba = rect.bottom + FLECHA_SEPARACION;
          }
          // Paso 2 («Cámara»): el elemento es todo el lienzo, que llega al borde de la ventana, y debajo de él la flecha quedaba fuera de la
          // pantalla. Igual que en horizontal, se mantiene dentro de la ventana: si no cabe fuera del elemento, se queda sobre él.
          arrow.style.top = Math.min(Math.max(4, arriba), window.innerHeight - FLECHA_ALTO - 4) + 'px';
        }
        // El cuadro va centrado. Si la flecha cae sobre él (ventanas bajitas: a 800×600 la del paso 6 lo tapaba 35 px), el cuadro se aparta: hacia arriba
        // si la flecha va encima del elemento y hacia abajo si va debajo, sin salirse de la ventana.
        const cajaAncho = box.offsetWidth, cajaAlto = box.offsetHeight;
        const cajaIzq = (window.innerWidth - cajaAncho) / 2, cajaArriba = (window.innerHeight - cajaAlto) / 2;
        const fIzq = parseFloat(arrow.style.left), fArriba = parseFloat(arrow.style.top);
        const fAncho = parseFloat(arrow.style.width), fAlto = parseFloat(arrow.style.height);
        if (fIzq < cajaIzq + cajaAncho && fIzq + fAncho > cajaIzq && fArriba < cajaArriba + cajaAlto && fArriba + fAlto > cajaArriba) {
          const deseado = fArriba + fAlto / 2 > window.innerHeight / 2 ? fArriba - 8 - cajaAlto : fArriba + fAlto + 8;
          box.style.top = Math.min(Math.max(4, deseado), window.innerHeight - cajaAlto - 4) + 'px';
          box.style.transform = 'translateX(-50%)';
        }
      } else {
        box.style.top = '50%';
        box.style.left = '50%';
        box.style.transform = 'translate(-50%, -50%)';
      }
    }
  }

  function finishTutorial() {
    overlay.remove();
    let userId = 'anon';
    try {
      const t = localStorage.getItem('token');
      if (t) userId = JSON.parse(atob(t.split('.')[1])).id;
    } catch(e) {}
    localStorage.setItem('tutorial_completado_' + userId, 'true');
  }

  overlay.style.display = 'block';
  renderStep();
}

export function checkTutorial() {
  const vistaAlumnoId = new URLSearchParams(window.location.search).get('alumno');
  if (vistaAlumnoId) return; // Si es maestro, no mostrar tutorial
  
  let userId = 'anon';
  try {
    const t = localStorage.getItem('token');
    if (t) userId = JSON.parse(atob(t.split('.')[1])).id;
  } catch(e) {}
  
  if (localStorage.getItem('tutorial_completado_' + userId) !== 'true') {
    startTutorial();
  }
}
