// Portada (index.html): inclinación 3D y brillo que siguen al puntero en las letras STEAM.
// Es solo decorativo. Si el sistema pide reducir movimiento, o el puntero no es un ratón, no hace nada.
const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const INCLINACION_MAX = 16; // grados entre un borde y el opuesto

document.querySelectorAll('.letter-tile').forEach((tarjeta) => {
  let caja = null;

  // Se mide al entrar, antes de que la tarjeta se incline, para que la medida no "tiemble".
  tarjeta.addEventListener('pointerenter', () => {
    caja = tarjeta.getBoundingClientRect();
  });

  tarjeta.addEventListener('pointermove', (e) => {
    if (reducirMovimiento.matches || e.pointerType !== 'mouse' || !caja) return;
    const x = Math.min(Math.max((e.clientX - caja.left) / caja.width, 0), 1);
    const y = Math.min(Math.max((e.clientY - caja.top) / caja.height, 0), 1);
    tarjeta.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    tarjeta.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    tarjeta.style.setProperty('--rx', `${((0.5 - y) * INCLINACION_MAX).toFixed(2)}deg`);
    tarjeta.style.setProperty('--ry', `${((x - 0.5) * INCLINACION_MAX).toFixed(2)}deg`);
  });

  tarjeta.addEventListener('pointerleave', () => {
    caja = null;
    ['--mx', '--my', '--rx', '--ry'].forEach((p) => tarjeta.style.removeProperty(p));
  });
});

// Título de la portada: se escribe letra por letra, con un cursor "|" que parpadea al final.
// Cada letra ya ocupa su lugar desde el inicio (solo está invisible), así el diseño no salta.
function escribirTitulo() {
  const raiz = document.documentElement;
  const titulo = document.querySelector('.hero-copy h1');
  if (!titulo || reducirMovimiento.matches) {
    raiz.classList.remove('escritura-pendiente');
    return;
  }

  // Los lectores de pantalla leen el título completo, no letra por letra.
  // Cada <br> cuenta como espacio (textContent pegaría "ideasno"; innerText sale vacío porque el título está oculto).
  const textoPlano = (nodo) => [...nodo.childNodes]
    .map((n) => (n.nodeName === 'BR' ? ' ' : n.nodeType === Node.TEXT_NODE ? n.textContent : textoPlano(n)))
    .join('');
  titulo.setAttribute('aria-label', textoPlano(titulo).replace(/\s+/g, ' ').trim());

  const letras = [];
  let pausaAntes = false;
  const partir = (nodo) => {
    [...nodo.childNodes].forEach((hijo) => {
      if (hijo.nodeType === Node.TEXT_NODE) {
        const fragmento = document.createDocumentFragment();
        for (const caracter of hijo.textContent) {
          const letra = document.createElement('span');
          letra.className = 'letra-escrita';
          letra.setAttribute('aria-hidden', 'true');
          letra.textContent = caracter;
          if (pausaAntes) {
            letra.dataset.pausa = '1';
            pausaAntes = false;
          }
          fragmento.appendChild(letra);
          letras.push(letra);
        }
        hijo.replaceWith(fragmento);
      } else if (hijo.nodeName === 'BR') {
        pausaAntes = true; // pequeña pausa al cambiar de renglón
      } else if (hijo.nodeType === Node.ELEMENT_NODE) {
        partir(hijo);
      }
    });
  };
  partir(titulo);
  raiz.classList.remove('escritura-pendiente');
  if (!letras.length) return;

  // El cursor parpadea un momento antes de empezar a escribir.
  letras[0].classList.add('cursor-al-inicio');
  let i = 0;
  const escribirSiguiente = () => {
    const letra = letras[i];
    titulo.classList.add('escribiendo');
    letras[0].classList.remove('cursor-al-inicio');
    letras[i - 1]?.classList.remove('con-cursor');
    letra.classList.add('visible', 'con-cursor');
    i += 1;
    if (i >= letras.length) {
      titulo.classList.remove('escribiendo'); // termina: el cursor se queda parpadeando
      return;
    }
    let espera = 45 + Math.random() * 75; // ritmo irregular, como una persona
    if (letra.textContent === ' ') espera += 40;
    if (letras[i].dataset.pausa) espera += 380;
    setTimeout(escribirSiguiente, espera);
  };
  setTimeout(escribirSiguiente, 700);
}

// Descripción de la portada: las palabras aparecen una tras otra (de borrosas a nítidas).
// Debe correr antes que escribirTitulo(), que es quien quita la clase "escritura-pendiente".
function prepararDescripcion() {
  const parrafo = document.querySelector('.hero-copy .hero-description');
  if (!parrafo || reducirMovimiento.matches || parrafo.children.length) return;
  const partes = parrafo.textContent.split(/(\s+)/).filter(Boolean);
  parrafo.textContent = '';
  let indice = 0;
  partes.forEach((parte) => {
    if (/^\s+$/.test(parte)) {
      parrafo.appendChild(document.createTextNode(' '));
      return;
    }
    const palabra = document.createElement('span');
    palabra.className = 'palabra-entra';
    palabra.style.setProperty('--i', indice);
    palabra.textContent = parte;
    parrafo.appendChild(palabra);
    indice += 1;
  });
  parrafo.classList.add('por-palabras');
}

// Botones verdes de la portada ("Explorar proyectos" y "Entrar →" del menú): se acercan un poco al cursor.
function botonMagnetico() {
  document.querySelectorAll('.hero-copy .btn-main, .home-nav .btn-main').forEach(hacerMagnetico);
}

function hacerMagnetico(boton) {
  boton.addEventListener('pointermove', (e) => {
    if (reducirMovimiento.matches || e.pointerType !== 'mouse') return;
    const r = boton.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
    const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    boton.style.setProperty('--bx', `${(dx * 10).toFixed(1)}px`);
    boton.style.setProperty('--by', `${(dy * 8).toFixed(1)}px`);
  });
  boton.addEventListener('pointerleave', () => {
    boton.style.removeProperty('--bx');
    boton.style.removeProperty('--by');
  });
}

// Secciones de abajo: aparecen con animación cada vez que entran en pantalla con el scroll.
// Todo se marca desde aquí: sin JavaScript, o con "reducir movimiento", el contenido se ve normal.
function revelarAlBajar() {
  if (reducirMovimiento.matches || !('IntersectionObserver' in window)) return;

  const grupos = new Map(); // elemento que se observa -> elementos que se muestran cuando entra en pantalla

  // Aparece cuando al menos el 20 % del grupo entra en pantalla.
  const alEntrar = new IntersectionObserver((entradas) => {
    entradas.forEach((entrada) => {
      if (!entrada.isIntersecting) return;
      (grupos.get(entrada.target) || []).forEach((el) => el.classList.add('visible'));
    });
  }, { threshold: 0.2, rootMargin: '0px 0px -8% 0px' });

  // Se "rearma" solo cuando sale por completo de la pantalla (así nunca desaparece algo que se está viendo).
  // Recuerda si salió por arriba para que, al subir, vuelva a entrar bajando en lugar de subiendo.
  const alSalir = new IntersectionObserver((entradas) => {
    entradas.forEach((entrada) => {
      if (entrada.isIntersecting) return;
      const salioPorArriba = entrada.boundingClientRect.bottom <= 0;
      (grupos.get(entrada.target) || []).forEach((el) => {
        el.classList.remove('visible');
        el.classList.toggle('desde-arriba', salioPorArriba);
      });
    });
  }, { threshold: 0 });

  const vigilar = (disparador, elementos) => {
    if (!disparador) return;
    grupos.set(disparador, elementos);
    alEntrar.observe(disparador);
    alSalir.observe(disparador);
  };

  // Los elementos de un grupo aparecen escalonados según su orden (--orden).
  const revelar = (disparador, elementos, variante = '') => {
    const lista = elementos.filter(Boolean);
    lista.forEach((el, i) => {
      el.classList.add('revelar');
      if (variante) el.classList.add(variante);
      el.style.setProperty('--orden', i);
    });
    vigilar(disparador, lista);
  };

  // Títulos: cada renglón (separado por <br>) sube desde detrás de una máscara.
  const tituloEnMascara = (h2) => {
    if (!h2) return h2;
    const lineas = [[]];
    [...h2.childNodes].forEach((n) => (n.nodeName === 'BR' ? lineas.push([]) : lineas[lineas.length - 1].push(n)));
    h2.textContent = '';
    lineas.forEach((nodos, i) => {
      const mascara = document.createElement('span');
      mascara.className = 'linea-mascara';
      const linea = document.createElement('span');
      linea.style.setProperty('--linea', i);
      nodos.forEach((n) => linea.appendChild(n));
      mascara.appendChild(linea);
      h2.appendChild(mascara);
    });
    h2.classList.add('revelar-mascara');
    return h2;
  };

  // El enfoque: línea separadora, introducción y lista S·T·E·A·M.
  const enfoque = document.querySelector('.approach');
  if (enfoque) {
    enfoque.classList.add('linea-pendiente');
    vigilar(enfoque, [enfoque]);
  }
  const intro = document.querySelector('.approach .section-intro');
  if (intro) revelar(intro, [intro.querySelector('.eyebrow'), tituloEnMascara(intro.querySelector('h2')), intro.querySelector('h2 + p')]);
  const lista = document.querySelector('.discipline-list');
  if (lista) revelar(lista, [...lista.querySelectorAll('article')], 'revelar-derecha');

  // Tu recorrido: título y tarjetas.
  const recorrido = document.querySelector('.journey');
  if (recorrido) {
    revelar(recorrido, [recorrido.querySelector(':scope > .eyebrow'), tituloEnMascara(recorrido.querySelector(':scope > h2'))]);
    const tarjetas = recorrido.querySelector('.journey-grid');
    if (tarjetas) revelar(tarjetas, [...tarjetas.querySelectorAll('article')]);
  }

  // Invitación final y pie de página.
  const invitacion = document.querySelector('.home-invitation');
  if (invitacion) {
    const texto = invitacion.querySelector(':scope > div');
    revelar(invitacion, [texto?.querySelector('.eyebrow'), tituloEnMascara(texto?.querySelector('h2')), texto?.querySelector('h2 + p')]);
    const boton = invitacion.querySelector(':scope > .btn-main');
    if (boton) {
      boton.classList.add('revelar', 'revelar-zoom');
      boton.style.setProperty('--orden', 3);
      grupos.get(invitacion).push(boton);
    }
  }
  const pie = document.querySelector('.home-footer');
  if (pie) revelar(pie, [...pie.children]);
}

// Lista S·T·E·A·M de "El enfoque": cada fila recibe una copia del dibujo animado de su tarjeta grande.
// Al apuntar la fila, la letra se transforma en ese dibujo (las reglas CSS son las mismas de las tarjetas).
function dibujosEnLista() {
  const temaPorLetra = { S: 'science', T: 'technology', E: 'engineering', A: 'arts', M: 'math' };
  document.querySelectorAll('.discipline-list article').forEach((fila) => {
    const letra = fila.querySelector(':scope > span');
    const tema = temaPorLetra[letra?.textContent.trim()];
    const original = tema && document.querySelector(`.letter-tile.${tema} .dibujo`);
    if (!original) return;
    const copia = original.cloneNode(true);
    // Los id no pueden repetirse en la página (el matraz usa un clipPath con id).
    copia.querySelectorAll('[id]').forEach((el) => {
      const nuevoId = `${el.id}-lista`;
      copia.querySelectorAll(`[clip-path="url(#${el.id})"]`).forEach((u) => u.setAttribute('clip-path', `url(#${nuevoId})`));
      el.id = nuevoId;
    });
    letra.after(copia);
  });
}

// Logotipo STEAM↗ (menú y pie): separa las letras para que reboten en ola al apuntarlo
// y marca la flecha para que vuele. Las animaciones están en inicio.css.
function animarLogotipo() {
  document.querySelectorAll('a.steam-wordmark').forEach((logo) => {
    const texto = [...logo.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (!texto) return;
    const palabra = texto.textContent.trim();
    // El lector de pantalla lee "STEAM" completo, no letra por letra.
    if (!logo.hasAttribute('aria-label')) logo.setAttribute('aria-label', palabra);
    const fragmento = document.createDocumentFragment();
    [...palabra].forEach((caracter, i) => {
      const letra = document.createElement('span');
      letra.className = 'letra-marca';
      letra.setAttribute('aria-hidden', 'true');
      letra.style.setProperty('--i', i);
      letra.textContent = caracter;
      fragmento.appendChild(letra);
    });
    texto.replaceWith(fragmento);
    logo.querySelector(':scope > span:not(.letra-marca)')?.classList.add('flecha-marca');
  });
}

// Ventanas de inicio de sesión / registro: marca la dirección del cambio login ⇄ registro para animarlo.
// No toca la lógica de autenticacion.js (que cierra una ventana y abre la otra 320 ms después):
// solo agrega clases temporales al <html>; "auth-cambiando" mantiene el fondo oscuro durante ese hueco.
function transicionLoginRegistro() {
  const raiz = document.documentElement;
  let temporizador;
  const marcar = (direccion) => {
    if (reducirMovimiento.matches) return;
    raiz.classList.remove('auth-hacia-registro', 'auth-hacia-login');
    raiz.classList.add('auth-cambiando', direccion);
    clearTimeout(temporizador);
    temporizador = setTimeout(() => raiz.classList.remove('auth-cambiando', 'auth-hacia-registro', 'auth-hacia-login'), 950);
  };
  document.getElementById('btnSwitchToRegister')?.addEventListener('click', () => marcar('auth-hacia-registro'));
  document.getElementById('btnSwitchToLogin')?.addEventListener('click', () => marcar('auth-hacia-login'));
}

// Ventanas de inicio de sesión / registro: botón del ojo para mostrar u ocultar la contraseña.
// Solo cambia el tipo del campo; al enviar el formulario la vuelve a ocultar (así el navegador puede ofrecer guardarla).
function botonesVerClave() {
  document.querySelectorAll('.auth-ver-clave').forEach((boton) => {
    const campo = document.getElementById(boton.dataset.para);
    if (!campo) return;
    const mostrar = (visible) => {
      campo.type = visible ? 'text' : 'password';
      boton.setAttribute('aria-pressed', String(visible));
      boton.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
    };
    boton.addEventListener('click', () => {
      mostrar(campo.type === 'password');
      campo.focus();
    });
    campo.form?.addEventListener('submit', () => mostrar(false));
  });
}

// Formularios de inicio de sesión / registro: avisos bonitos debajo de cada campo cuando algo está mal escrito.
// Usa solo las reglas que ya tiene el HTML (required, type="email", minlength): no agrega validaciones nuevas.
// Se cancela el evento "invalid" para que no salga la burbuja gris del navegador; el envío sigue bloqueado igual.
const ICONOS_AVISO = {
  error: '<circle cx="12" cy="12" r="10"/><path d="M12 7v6"/><path d="M12 16.5h.01"/>',
  info: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.8 2.8L16 10"/>',
};

function mensajeDeError(campo) {
  const v = campo.validity;
  const etiqueta = (campo.labels?.[0]?.textContent || 'dato').replace('*', '').trim().toLowerCase();
  if (v.valueMissing) return campo.tagName === 'SELECT' ? 'Elige una opción de la lista.' : `Escribe tu ${etiqueta}.`;
  if (v.typeMismatch && campo.type === 'email') {
    const correo = campo.value.trim();
    if (/\s/.test(correo)) return 'El correo no puede llevar espacios.';
    if (!correo.includes('@')) return 'Falta la @. Ejemplo: nombre@correo.com';
    if (correo.startsWith('@')) return 'Falta tu nombre de usuario antes de la @.';
    if (correo.endsWith('@')) return 'Falta lo que va después de la @, por ejemplo gmail.com';
    return 'Ese correo no parece válido. Ejemplo: nombre@correo.com';
  }
  if (v.tooShort) {
    const faltan = campo.minLength - campo.value.length;
    return `${faltan === 1 ? 'Falta 1 carácter' : `Faltan ${faltan} caracteres`} (mínimo ${campo.minLength}).`;
  }
  return campo.validationMessage;
}

function mensajeDeExito(campo) {
  if (campo.type === 'email') return '¡Correo válido!';
  if (campo.minLength > 0) return `¡Bien! Ya tiene al menos ${campo.minLength} caracteres.`;
  return '¡Perfecto!';
}

const reiniciarAnimacion = (el, clase) => {
  el.classList.remove(clase);
  void el.offsetWidth; // fuerza a que la animación vuelva a empezar
  el.classList.add(clase);
};

function avisosEnFormularios() {
  document.querySelectorAll('.steam-home .auth-form').forEach((form) => {
    const reinicios = [];
    let primeroInvalido = null;

    form.querySelectorAll('input, select').forEach((campo) => {
      const tieneReglas = campo.required || campo.minLength > 0 || campo.type === 'email';
      if (!campo.id || !campo.willValidate || !tieneReglas || campo.type === 'radio' || campo.type === 'checkbox') return;

      const contenedor = campo.closest('.auth-input') || campo;
      const aviso = document.createElement('div');
      aviso.className = 'campo-aviso';
      aviso.id = `aviso-${campo.id}`;
      aviso.setAttribute('aria-live', 'polite');
      const barras = campo.minLength > 0 ? `<span class="campo-aviso-barras" aria-hidden="true">${'<i></i>'.repeat(campo.minLength)}</span>` : '';
      aviso.innerHTML = `<div class="campo-aviso-interior"><div class="campo-aviso-caja"><svg class="campo-aviso-icono" viewBox="0 0 24 24" aria-hidden="true"></svg><span class="campo-aviso-texto"></span>${barras}</div></div>`;
      contenedor.after(aviso);
      campo.setAttribute('aria-describedby', aviso.id);
      const icono = aviso.querySelector('.campo-aviso-icono');
      const texto = aviso.querySelector('.campo-aviso-texto');
      let tocado = false; // ya se le mostró un error: desde aquí se revisa mientras escribe
      let temporizador;

      const poner = (estado, mensaje) => {
        clearTimeout(temporizador);
        if (!estado) {
          aviso.classList.remove('abierto');
          contenedor.classList.remove('con-error');
          campo.removeAttribute('aria-invalid');
          return;
        }
        const cambio = aviso.dataset.estado !== estado || !aviso.classList.contains('abierto');
        aviso.dataset.estado = estado;
        icono.innerHTML = ICONOS_AVISO[estado];
        texto.textContent = mensaje;
        aviso.classList.add('abierto');
        contenedor.classList.toggle('con-error', estado === 'error');
        if (estado === 'error') campo.setAttribute('aria-invalid', 'true');
        else campo.removeAttribute('aria-invalid');
        if (cambio) {
          reiniciarAnimacion(aviso, 'pulso');
          if (estado === 'error') reiniciarAnimacion(contenedor, 'sacudir');
        }
        if (estado === 'ok') temporizador = setTimeout(() => poner(null), 1600);
      };

      const revisar = (alSalir) => {
        aviso.querySelectorAll('.campo-aviso-barras i').forEach((b, i) => b.classList.toggle('lleno', i < campo.value.length));
        if (campo.validity.valid) {
          if (!campo.value) poner(null);
          else if (aviso.classList.contains('abierto') && aviso.dataset.estado !== 'ok') poner('ok', mensajeDeExito(campo));
          return;
        }
        // Mientras escribe algo todavía corto: aviso amarillo con barritas, sin regañar.
        if (!alSalir && campo.validity.tooShort && document.activeElement === campo) {
          const faltan = campo.minLength - campo.value.length;
          poner('info', faltan === 1 ? 'Falta 1 carácter' : `Faltan ${faltan} caracteres`);
          return;
        }
        if (alSalir || tocado) {
          tocado = true;
          poner('error', mensajeDeError(campo));
        } else {
          poner(null);
        }
      };

      campo.addEventListener('input', () => revisar(false));
      campo.addEventListener('blur', (e) => {
        if (e.relatedTarget && contenedor.contains(e.relatedTarget)) return; // p. ej. el botón del ojo
        if (campo.value || tocado) revisar(true);
        else poner(null);
      });
      campo.addEventListener('invalid', (e) => {
        e.preventDefault(); // sin la burbuja del navegador
        tocado = true;
        revisar(true);
        if (!primeroInvalido) {
          primeroInvalido = campo;
          setTimeout(() => {
            primeroInvalido?.focus();
            primeroInvalido = null;
          }, 0);
        }
      });
      reinicios.push(() => {
        tocado = false;
        poner(null);
      });
    });

    // Al cerrar la ventana, los avisos se limpian.
    const ventana = form.closest('.auth-overlay');
    if (ventana) {
      new MutationObserver(() => {
        if (!ventana.classList.contains('visible')) reinicios.forEach((reiniciar) => reiniciar());
      }).observe(ventana, { attributes: true, attributeFilter: ['class'] });
    }
  });
}

prepararDescripcion();
escribirTitulo();
botonMagnetico();
dibujosEnLista();
animarLogotipo();
transicionLoginRegistro();
botonesVerClave();
avisosEnFormularios();
revelarAlBajar();
barraFijaAlBajar();

// Barra de navegación fija (inicio.css): en cuanto el usuario baja, gana sombra para separarse del contenido.
function barraFijaAlBajar() {
  const barra = document.querySelector('.steam-home .home-nav');
  if (!barra) return;
  const marcar = () => barra.classList.toggle('con-scroll', window.scrollY > 8);
  marcar();
  window.addEventListener('scroll', marcar, { passive: true });
}
