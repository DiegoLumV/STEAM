/**
 * escuela.js — "La Escuela del Taller": tutorial con mecánico animado + curso STEAM desde cero.
 *
 * Flujo:
 *  1) Al entrar (después de la intro) se ve el carro, aparece el mecánico "Don Tuercas" con globo de
 *     texto (estilo tutorial de juegos móviles) y explica en pocas palabras de qué trata todo.
 *  2) Todo el simulador queda BLOQUEADO (capa oscura encima) y una mano señala el botón 🏫 Escuela.
 *  3) La Escuela es un CAMINO (v7.8) de 6 módulos en el orden de la palabra: Bienvenida, S, T, E, A, M (27 lecciones).
 *     Cada lección se lee paso a paso con «Siguiente»; la pregunta del final es opcional. Usa FOTOS de nuestras piezas
 *     (assets/escuela/*.webp, sacadas del simulador). Examen final con fotos: 75 % para desbloquear. Libreta del mecánico = catálogo + tarjetas.
 *  4) El botón 🏫 Escuela queda SIEMPRE visible para repasar.
 *
 * Standalone: no depende de Babylon ni de viewer.js. Progreso en localStorage ('cdc_escuela_v1').
 * Reiniciar: botón «Reiniciar mi progreso» en el mapa de la escuela (doble toque) o abrir la página con ?escuela=reiniciar
 */
(function () {
  'use strict';

  const CLAVE = 'cdc_escuela_v1';
  // v7.7: el examen final pide el 75 % (ver APROBAR_EXAMEN, junto a EXAMEN)

  // ---------------------------------------------------------------- progreso
  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; } }
  function guardar(p) { try { localStorage.setItem(CLAVE, JSON.stringify(p)); } catch (e) { /* sin espacio */ } }
  if (/[?&]escuela=reiniciar/.test(location.search)) { try { localStorage.removeItem(CLAVE); } catch (e) { /* */ } }
  let prog = leer();
  prog.hechas = prog.hechas || [];

  // ---------------------------------------------------------------- dibujos (SVG)
  const MECANICO = `
  <svg class="esc-meca" viewBox="0 0 200 260" aria-hidden="true">
    <ellipse cx="100" cy="252" rx="60" ry="7" fill="#0005"/>
    <g class="esc-meca-cuerpo">
      <rect x="62" y="150" width="76" height="90" rx="18" fill="#1f5fae"/>
      <rect x="80" y="150" width="8" height="60" fill="#174a88"/><rect x="112" y="150" width="8" height="60" fill="#174a88"/>
      <rect x="84" y="182" width="32" height="22" rx="4" fill="#174a88"/>
      <circle cx="84" cy="160" r="4" fill="#ffd23f"/><circle cx="116" cy="160" r="4" fill="#ffd23f"/>
      <rect x="66" y="232" width="28" height="16" rx="6" fill="#3a2a1a"/><rect x="106" y="232" width="28" height="16" rx="6" fill="#3a2a1a"/>
      <g class="esc-meca-brazo-izq"><rect x="40" y="156" width="24" height="60" rx="12" fill="#1f5fae"/><circle cx="52" cy="220" r="11" fill="#f2c29b"/></g>
      <g class="esc-meca-brazo-der">
        <rect x="136" y="156" width="24" height="56" rx="12" fill="#1f5fae"/><circle cx="148" cy="214" r="11" fill="#f2c29b"/>
        <g transform="translate(148 214) rotate(-35)"><rect x="-4" y="-46" width="8" height="40" rx="3" fill="#b8c0c8"/>
          <path d="M-12 -58 a12 12 0 1 0 24 0 l-6 6 h-12 z" fill="#b8c0c8"/></g>
      </g>
      <rect x="88" y="132" width="24" height="22" fill="#f2c29b"/>
      <g class="esc-meca-cabeza">
        <circle cx="100" cy="100" r="42" fill="#f2c29b"/>
        <circle cx="58" cy="104" r="8" fill="#e8b48a"/><circle cx="142" cy="104" r="8" fill="#e8b48a"/>
        <path d="M56 92 Q58 50 100 50 Q142 50 144 92 Z" fill="#e63946"/>
        <rect x="96" y="56" width="40" height="10" rx="5" fill="#c62f3b" transform="rotate(8 100 60)"/>
        <rect x="60" y="86" width="96" height="10" rx="5" fill="#c62f3b"/>
        <text x="100" y="80" text-anchor="middle" font-size="16" font-weight="900" fill="#fff">T</text>
        <g class="esc-meca-ojos"><ellipse cx="85" cy="106" rx="6" ry="7" fill="#222"/><ellipse cx="115" cy="106" rx="6" ry="7" fill="#222"/>
          <circle cx="87" cy="104" r="2" fill="#fff"/><circle cx="117" cy="104" r="2" fill="#fff"/></g>
        <path d="M76 94 l14 -3 M110 91 l14 3" stroke="#5b3a1e" stroke-width="4" stroke-linecap="round"/>
        <circle cx="100" cy="116" r="6" fill="#e0a07a"/>
        <path d="M76 124 Q88 118 100 124 Q112 118 124 124 Q112 132 100 126 Q88 132 76 124 Z" fill="#5b3a1e"/>
        <path class="esc-meca-boca" d="M90 132 Q100 140 110 132" stroke="#7a2e2e" stroke-width="4" fill="#7a2e2e" stroke-linecap="round"/>
        <circle cx="74" cy="116" r="6" fill="#ff8a8a66"/><circle cx="126" cy="116" r="6" fill="#ff8a8a66"/>
        <path d="M88 64 h4 M110 140 v0" stroke="#000" stroke-width="0"/>
        <rect x="70" y="140" width="10" height="6" rx="3" fill="#333" opacity=".25"/>
      </g>
    </g>
  </svg>`;

  const D = {
    steam: `<svg viewBox="0 0 500 220" class="esc-dib">
      ${[['S', '#2a9d8f', 'Ciencia', '🔬'], ['T', '#457b9d', 'Tecnología', '💻'], ['E', '#e76f51', 'Ingeniería', '🔧'], ['A', '#b5179e', 'Arte', '🎨'], ['M', '#f4a261', 'Matemáticas', '➗']]
        .map(([l, c, n, e], i) => `<g class="esc-pop" style="animation-delay:${i * .25}s">
          <rect x="${10 + i * 98}" y="20" width="86" height="120" rx="16" fill="${c}"/>
          <text x="${53 + i * 98}" y="100" text-anchor="middle" font-size="72" font-weight="900" fill="#fff">${l}</text>
          <text x="${53 + i * 98}" y="172" text-anchor="middle" font-size="34">${e}</text>
          <text x="${53 + i * 98}" y="206" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">${n}</text></g>`).join('')}
    </svg>`,
    carro: `<svg viewBox="0 0 520 240" class="esc-dib">
      <g class="esc-rueda-mov">
        <path d="M40 150 L70 150 Q90 100 160 92 L230 70 Q300 50 360 76 L430 104 Q480 112 486 150 L486 166 L40 166 Z" fill="#f4a228" stroke="#222" stroke-width="4"/>
        <path d="M180 92 L240 74 Q290 64 340 82 L360 96 L180 98 Z" fill="#9fd3ff" stroke="#222" stroke-width="3"/>
        <rect x="460" y="122" width="22" height="10" rx="3" fill="#fff59d"/>
        <rect x="42" y="124" width="16" height="10" rx="3" fill="#ff5252"/>
      </g>
      <g class="esc-gira" style="transform-origin:130px 168px"><circle cx="130" cy="168" r="34" fill="#222"/><circle cx="130" cy="168" r="14" fill="#bbb"/><rect x="127" y="140" width="6" height="56" fill="#888"/></g>
      <g class="esc-gira" style="transform-origin:400px 168px"><circle cx="400" cy="168" r="34" fill="#222"/><circle cx="400" cy="168" r="14" fill="#bbb"/><rect x="397" y="140" width="6" height="56" fill="#888"/></g>
      <g font-size="17" font-weight="800" fill="#fff">
        <line x1="440" y1="112" x2="470" y2="30" stroke="#fff" stroke-width="2"/><text x="400" y="24">MOTOR ❤️</text>
        <line x1="270" y1="84" x2="250" y2="30" stroke="#fff" stroke-width="2"/><text x="190" y="24">CABINA 🪑</text>
        <line x1="400" y1="200" x2="420" y2="228" stroke="#fff" stroke-width="2"/><text x="425" y="236">RUEDAS</text>
        <line x1="70" y1="140" x2="40" y2="30" stroke="#fff" stroke-width="2"/><text x="6" y="24">CHASIS 🦴</text>
      </g>
    </svg>`,
    fuerza: `<svg viewBox="0 0 520 220" class="esc-dib">
      <rect x="0" y="180" width="520" height="40" fill="#555"/>
      <g class="esc-empuja">
        <rect x="190" y="110" width="140" height="70" rx="12" fill="#e63946"/>
        <circle cx="220" cy="182" r="16" fill="#222"/><circle cx="300" cy="182" r="16" fill="#222"/>
        <text x="260" y="154" text-anchor="middle" font-size="26" font-weight="900" fill="#fff">CARRO</text>
      </g>
      <g class="esc-flecha"><path d="M60 140 H160 l-18 -18 M160 140 l-18 18" stroke="#ffd23f" stroke-width="10" fill="none" stroke-linecap="round"/>
        <text x="40" y="100" font-size="22" font-weight="900" fill="#ffd23f">EMPUJÓN = FUERZA</text></g>
      <text x="350" y="60" font-size="20" font-weight="800" fill="#9fd3ff">Más fuerza ➜ más rápido</text>
    </svg>`,
    motor: `<svg viewBox="0 0 520 260" class="esc-dib">
      <rect x="180" y="40" width="160" height="180" rx="10" fill="none" stroke="#ccc" stroke-width="8"/>
      <circle class="esc-chispa" cx="260" cy="58" r="14" fill="#ffd23f"/>
      <rect class="esc-gas" x="186" y="46" width="148" height="0" fill="#ff7b00aa"/>
      <g class="esc-piston"><rect x="190" y="130" width="140" height="44" rx="6" fill="#9aa6b2" stroke="#333" stroke-width="3"/>
        <rect x="252" y="174" width="16" height="70" fill="#666"/></g>
      <g font-size="18" font-weight="800">
        <text x="20" y="60" fill="#9fd3ff">1. Entra aire + gasolina</text>
        <text x="20" y="100" fill="#ffd23f">2. Se aprieta</text>
        <text x="360" y="60" fill="#ff7b00">3. ¡PUM! chispa</text>
        <text x="360" y="100" fill="#bbb">4. Sale el humo</text>
      </g>
      <text x="260" y="254" text-anchor="middle" font-size="16" fill="#fff">El pistón sube y baja muy rápido</text>
    </svg>`,
    tecno: `<svg viewBox="0 0 520 230" class="esc-dib">
      <rect x="200" y="60" width="120" height="90" rx="12" fill="#2b2d42" stroke="#9fd3ff" stroke-width="4"/>
      <text x="260" y="112" text-anchor="middle" font-size="22" font-weight="900" fill="#9fd3ff">CEREBRO</text>
      <text x="260" y="136" text-anchor="middle" font-size="14" fill="#fff">(computadora)</text>
      ${[[60, 40, '🌡️', 'Calor'], [60, 170, '🛞', 'Ruedas'], [440, 40, '⛽', 'Gasolina'], [440, 170, '💡', 'Luces']].map(([x, y, e, n], i) => `
        <line class="esc-senal" style="animation-delay:${i * .3}s" x1="${x}" y1="${y}" x2="260" y2="105" stroke="#ffd23f" stroke-width="4" stroke-dasharray="10 10"/>
        <circle cx="${x}" cy="${y}" r="30" fill="#457b9d"/><text x="${x}" y="${y + 10}" text-anchor="middle" font-size="28">${e}</text>
        <text x="${x}" y="${y + 52}" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">${n}</text>`).join('')}
    </svg>`,
    engranes: `<svg viewBox="0 0 520 220" class="esc-dib">
      <g class="esc-gira" style="transform-origin:180px 110px">${engrane(180, 110, 80, 16, '#f4a261')}</g>
      <g class="esc-gira-rev2" style="transform-origin:320px 110px">${engrane(320, 110, 40, 8, '#2a9d8f')}</g>
      <text x="180" y="116" text-anchor="middle" font-size="20" font-weight="900">GRANDE</text>
      <text x="320" y="116" text-anchor="middle" font-size="13" font-weight="900">chico</text>
      <text x="260" y="214" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">El chico da 2 vueltas cuando el grande da 1</text>
    </svg>`,
    velocidad: `<svg viewBox="0 0 520 220" class="esc-dib">
      <line x1="40" y1="160" x2="480" y2="160" stroke="#fff" stroke-width="4" stroke-dasharray="20 14"/>
      <g class="esc-recorre"><rect x="0" y="110" width="80" height="36" rx="10" fill="#f4a228"/><circle cx="18" cy="148" r="11" fill="#222"/><circle cx="62" cy="148" r="11" fill="#222"/></g>
      <text x="40" y="196" font-size="18" fill="#fff">Salida</text><text x="420" y="196" font-size="18" fill="#fff">100 km</text>
      <rect x="110" y="20" width="300" height="60" rx="12" fill="#2b2d42"/>
      <text x="260" y="60" text-anchor="middle" font-size="24" font-weight="900" fill="#ffd23f">100 km ÷ 1 hora = 100 km/h</text>
    </svg>`,
    arte: `<svg viewBox="0 0 520 220" class="esc-dib">
      ${[0, 1, 2, 3].map(i => `<path class="esc-viento" style="animation-delay:${i * .35}s" d="M0 ${60 + i * 30} H140 Q260 ${30 + i * 18} 380 ${70 + i * 22} H520" stroke="#9fd3ff" stroke-width="3" fill="none" stroke-dasharray="30 20"/>`).join('')}
      <path d="M140 160 Q180 100 260 92 Q340 90 400 140 L400 166 L140 166 Z" fill="#b5179e"/>
      <circle cx="190" cy="170" r="18" fill="#222"/><circle cx="360" cy="170" r="18" fill="#222"/>
      <text x="260" y="210" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">Forma suave = el aire pasa fácil 🌬️</text>
    </svg>`,
    seguridad: `<svg viewBox="0 0 520 200" class="esc-dib">
      ${[['🥽', 'Lentes'], ['🧤', 'Guantes'], ['👟', 'Zapatos cerrados'], ['🧯', 'Extintor cerca'], ['🔌', 'Apaga el motor']].map(([e, n], i) => `
        <g class="esc-pop" style="animation-delay:${i * .2}s"><circle cx="${60 + i * 100}" cy="80" r="42" fill="#2a9d8f"/>
        <text x="${60 + i * 100}" y="96" text-anchor="middle" font-size="44">${e}</text>
        <text x="${60 + i * 100}" y="150" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">${n}</text></g>`).join('')}
    </svg>`
  };
  // ---------------------------------------------------------------- v7.7: dibujos del Módulo 2 (mecánica del Camaro)
  Object.assign(D, {
    herramientas: `<svg viewBox="0 0 560 230" class="esc-dib">
      <g transform="translate(70 95)"><circle r="20" fill="#556"/><polygon points="0,-11 9.5,-5.5 9.5,5.5 0,11 -9.5,5.5 -9.5,-5.5" fill="#aab"/>
        <g class="esc-gira-lento"><rect x="-8" y="-82" width="16" height="70" rx="6" fill="#c7ced6"/><circle cx="0" cy="-12" r="17" fill="none" stroke="#c7ced6" stroke-width="8"/></g></g>
      <g transform="translate(205 95)" class="esc-tuerce"><rect x="-12" y="-80" width="24" height="56" rx="10" fill="#f4a228"/><rect x="-4" y="-24" width="8" height="58" fill="#c7ced6"/><path d="M-4 34 h8 l-4 10 z" fill="#c7ced6"/></g>
      <g transform="translate(340 100)"><g class="esc-martilla"><rect x="-5" y="-20" width="10" height="70" rx="4" fill="#8a5a32"/><rect x="-28" y="-44" width="56" height="28" rx="10" fill="#222"/></g><rect x="-26" y="52" width="52" height="10" fill="#9aa6b2"/></g>
      <g transform="translate(480 92)"><circle r="44" fill="#fff"/><path d="M-34 14 A36 36 0 0 1 34 14" stroke="#e63946" stroke-width="7" fill="none"/><path d="M-20 -26 A36 36 0 0 1 20 -26" stroke="#2a9d8f" stroke-width="7" fill="none"/>
        <g class="esc-aguja"><rect x="-2" y="-36" width="4" height="38" fill="#222"/></g><circle r="6" fill="#222"/></g>
      <g font-size="15" font-weight="800" fill="#fff" text-anchor="middle"><text x="70" y="200">Llave de dados</text><text x="205" y="200">Destornillador</text><text x="340" y="200">Martillo de goma</text><text x="480" y="200">Medidor</text></g>
      <g font-size="13" fill="#9fd3ff" text-anchor="middle"><text x="70" y="220">tornillos y tuercas</text><text x="205" y="220">Torx y abrazaderas</text><text x="340" y="220">asentar sin dañar</text><text x="480" y="220">medir y apretar</text></g>
    </svg>`,
    torque: `<svg viewBox="0 0 560 230" class="esc-dib">
      <g transform="translate(150 120)"><polygon points="0,-18 15.6,-9 15.6,9 0,18 -15.6,9 -15.6,-9" fill="#9aa6b2" stroke="#333" stroke-width="3"/>
        <g class="esc-gira-lento"><rect x="0" y="-12" width="200" height="24" rx="10" fill="#c7ced6"/><circle r="26" fill="none" stroke="#c7ced6" stroke-width="10"/>
          <g class="esc-empuje"><path d="M200 -70 V-22 l-12 -14 M200 -22 l12 -14" stroke="#ffd23f" stroke-width="8" fill="none" stroke-linecap="round"/><text x="210" y="-60" font-size="18" font-weight="900" fill="#ffd23f">FUERZA</text></g></g>
        <path d="M0 40 H200" stroke="#9fd3ff" stroke-width="3" stroke-dasharray="8 6"/><text x="100" y="62" text-anchor="middle" font-size="16" font-weight="800" fill="#9fd3ff">DISTANCIA</text></g>
      <rect x="370" y="20" width="176" height="62" rx="12" fill="#2b2d42"/><text x="458" y="46" text-anchor="middle" font-size="17" font-weight="900" fill="#ffd23f">TORQUE =</text><text x="458" y="70" text-anchor="middle" font-size="16" font-weight="800" fill="#fff">fuerza × distancia</text>
      <g transform="translate(458 170)"><path d="M-60 0 A60 60 0 0 1 -20 -56" stroke="#4fc3f7" stroke-width="12" fill="none"/><path d="M-20 -56 A60 60 0 0 1 20 -56" stroke="#2a9d8f" stroke-width="12" fill="none"/><path d="M20 -56 A60 60 0 0 1 60 0" stroke="#e63946" stroke-width="12" fill="none"/>
        <g class="esc-aguja2"><rect x="-2.5" y="-54" width="5" height="54" fill="#fff"/></g><circle r="7" fill="#fff"/>
        <text x="-66" y="22" font-size="13" fill="#4fc3f7" font-weight="800">flojo</text><text x="0" y="22" text-anchor="middle" font-size="13" fill="#7ff0dd" font-weight="800">¡bien!</text><text x="40" y="22" font-size="13" fill="#ff8a8a" font-weight="800">de más</text></g>
    </svg>`,
    inyeccion: `<svg viewBox="0 0 560 240" class="esc-dib">
      <path id="esc-ruta" d="M60 190 H170 V130 H290 V70 H420" stroke="#ffffff30" stroke-width="16" fill="none" stroke-linejoin="round"/>
      <path d="M60 190 H170 V130 H290 V70 H420" stroke="#ffd23f" stroke-width="7" fill="none" stroke-dasharray="4 22" class="esc-fluye" stroke-linecap="round"/>
      <g font-size="14" font-weight="800" fill="#fff" text-anchor="middle">
        <rect x="20" y="160" width="80" height="60" rx="10" fill="#2a9d8f"/><text x="60" y="186">⛽ Tanque</text><text x="60" y="206" font-size="11">gasolina</text>
        <rect x="130" y="102" width="80" height="56" rx="10" fill="#457b9d"/><text x="170" y="126">Bomba</text><text x="170" y="144" font-size="11">baja presión</text>
        <rect x="245" y="40" width="90" height="60" rx="10" fill="#e76f51"/><text x="290" y="66">Bomba HP</text><text x="290" y="84" font-size="11">¡alta presión!</text>
        <rect x="380" y="50" width="160" height="34" rx="8" fill="#9aa6b2"/><text x="460" y="72" fill="#1b1b1b">Riel de inyectores</text></g>
      ${[0, 1, 2, 3].map((i) => `<g transform="translate(${398 + i * 40} 84)"><rect x="-6" y="0" width="12" height="40" rx="3" fill="#c7ced6"/>
        <path class="esc-rocio" style="animation-delay:${i * .25}s" d="M0 42 l-12 34 h24 z" fill="#ffd23f99"/><rect x="-16" y="80" width="32" height="40" rx="4" fill="none" stroke="#fff" stroke-width="3"/></g>`).join('')}
      <rect x="20" y="20" width="150" height="56" rx="10" fill="#2b2d42" stroke="#9fd3ff" stroke-width="3"/><text x="95" y="44" text-anchor="middle" font-size="15" font-weight="900" fill="#9fd3ff">ECM (cerebro)</text><text x="95" y="62" text-anchor="middle" font-size="11" fill="#fff">decide cuánto y cuándo</text>
      <path class="esc-senal" d="M170 48 H230 V20 H470 V50" stroke="#9fd3ff" stroke-width="3" fill="none" stroke-dasharray="8 8"/>
      <text x="460" y="232" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">rocía DENTRO del cilindro</text>
    </svg>`,
    encendido: `<svg viewBox="0 0 560 220" class="esc-dib">
      <rect x="30" y="80" width="100" height="70" rx="10" fill="#2b2d42" stroke="#ffd23f" stroke-width="3"/><text x="80" y="112" text-anchor="middle" font-size="20" font-weight="900" fill="#ffd23f">🔋 12 V</text><text x="80" y="134" text-anchor="middle" font-size="12" fill="#fff">batería</text>
      <path class="esc-senal" d="M130 115 H210" stroke="#ffd23f" stroke-width="5" stroke-dasharray="10 8"/>
      <rect x="210" y="70" width="110" height="90" rx="12" fill="#457b9d"/><text x="265" y="108" text-anchor="middle" font-size="17" font-weight="900" fill="#fff">Bobina</text><text x="265" y="130" text-anchor="middle" font-size="12" fill="#fff">sube el voltaje</text>
      <path class="esc-senal" d="M320 115 H390" stroke="#ff7b00" stroke-width="8" stroke-dasharray="10 8"/><text x="355" y="100" text-anchor="middle" font-size="12" font-weight="800" fill="#ff7b00">¡miles de V!</text>
      <g transform="translate(440 40)"><rect x="-14" y="0" width="28" height="70" rx="5" fill="#eee"/><rect x="-20" y="70" width="40" height="22" fill="#9aa6b2"/><rect x="-4" y="92" width="8" height="26" fill="#9aa6b2"/><rect x="-14" y="128" width="28" height="7" fill="#9aa6b2"/>
        <path class="esc-rayo" d="M0 118 l-6 5 l8 0 l-6 6" stroke="#ffeb3b" stroke-width="4" fill="none"/><circle class="esc-chispa" cx="0" cy="124" r="10" fill="#ffeb3b"/></g>
      <text x="440" y="200" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">Bujía · huelgo 0.75–0.90 mm</text>
    </svg>`,
    turbo: `<svg viewBox="0 0 560 230" class="esc-dib">
      <rect x="20" y="70" width="120" height="100" rx="14" fill="#555"/><text x="80" y="126" text-anchor="middle" font-size="18" font-weight="900" fill="#fff">MOTOR</text>
      <path d="M140 150 H215" stroke="#ff7b00" stroke-width="12" stroke-dasharray="18 10" class="esc-fluye"/><text x="178" y="185" text-anchor="middle" font-size="12" font-weight="800" fill="#ff7b00">humo caliente</text>
      <g transform="translate(250 150)"><circle r="38" fill="#e76f51"/><g class="esc-gira-rapido">${[0, 60, 120, 180, 240, 300].map((a) => `<rect x="-4" y="-32" width="8" height="30" fill="#fff" transform="rotate(${a})"/>`).join('')}</g><text y="60" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">turbina</text></g>
      <rect x="250" y="104" width="120" height="10" fill="#c7ced6"/>
      <g transform="translate(380 80)"><circle r="38" fill="#457b9d"/><g class="esc-gira-rapido">${[0, 60, 120, 180, 240, 300].map((a) => `<rect x="-4" y="-32" width="8" height="30" fill="#fff" transform="rotate(${a})"/>`).join('')}</g><text y="-48" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">compresor</text></g>
      <path d="M520 80 H418" stroke="#9fd3ff" stroke-width="10" stroke-dasharray="18 10" class="esc-fluye-rev"/><text x="490" y="64" text-anchor="middle" font-size="12" font-weight="800" fill="#9fd3ff">aire</text>
      <path d="M380 118 V200 H80 V170" stroke="#4fc3f7" stroke-width="10" fill="none" stroke-dasharray="18 10" class="esc-fluye"/>
      <rect x="180" y="186" width="120" height="30" rx="6" fill="#2a9d8f"/><text x="240" y="206" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">❄ intercooler</text>
      <text x="280" y="30" text-anchor="middle" font-size="16" font-weight="900" fill="#ffd23f">El humo gira la turbina → el compresor mete MÁS aire</text>
    </svg>`,
    fluidos: `<svg viewBox="0 0 560 230" class="esc-dib">
      <g><rect x="20" y="40" width="240" height="160" rx="16" fill="#3a2a10" stroke="#f4a228" stroke-width="3"/><text x="140" y="68" text-anchor="middle" font-size="18" font-weight="900" fill="#f4a228">🛢 ACEITE</text>
        <path d="M60 170 H220 V100 H60 Z" stroke="#f4a228" stroke-width="7" fill="none" stroke-dasharray="6 14" class="esc-fluye" stroke-linejoin="round"/>
        <g font-size="12" font-weight="800" fill="#fff" text-anchor="middle"><text x="60" y="192">cárter</text><text x="220" y="192">bomba</text><text x="220" y="92">filtro</text><text x="60" y="92">motor</text></g></g>
      <g><rect x="300" y="40" width="240" height="160" rx="16" fill="#0d3045" stroke="#4fc3f7" stroke-width="3"/><text x="420" y="68" text-anchor="middle" font-size="18" font-weight="900" fill="#4fc3f7">💧 ANTICONGELANTE</text>
        <path d="M340 170 H500 V100 H340 Z" stroke="#4fc3f7" stroke-width="7" fill="none" stroke-dasharray="6 14" class="esc-fluye" stroke-linejoin="round"/>
        <g font-size="12" font-weight="800" fill="#fff" text-anchor="middle"><text x="340" y="192">radiador ❄</text><text x="500" y="192">bomba de agua</text><text x="500" y="92">termostato</text><text x="340" y="92">motor 🔥</text></g></g>
    </svg>`,
    orden: `<svg viewBox="0 0 560 250" class="esc-dib">
      ${['Medir', 'Bloque', 'Aceite', 'Culata', 'Frente', 'Turbo', 'Chispa+gas', 'Aire', 'Cierre', '¡Arranca!'].map((t, i) => `<g class="esc-pop" style="animation-delay:${i * .22}s">
        <rect x="${12 + i * 54}" y="${210 - i * 18}" width="50" height="${30 + i * 18}" rx="6" fill="hsl(${200 - i * 18} 65% 45%)"/>
        <text x="${37 + i * 54}" y="${232 - i * 18}" text-anchor="middle" font-size="17" font-weight="900" fill="#fff">${i + 1}</text>
        <text x="${37 + i * 54}" y="${200 - i * 18}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">${t}</text></g>`).join('')}
      <text x="150" y="40" font-size="18" font-weight="900" fill="#ffd23f">De ADENTRO hacia AFUERA ⬈</text>
    </svg>`,
    usar: `<svg viewBox="0 0 560 220" class="esc-dib">
      <rect x="300" y="60" width="200" height="120" rx="16" fill="#9aa6b2"/><rect class="esc-brilla" x="300" y="60" width="200" height="120" rx="16" fill="none" stroke="#ffd23f" stroke-width="8"/>
      <text x="400" y="128" text-anchor="middle" font-size="20" font-weight="900" fill="#1b1b1b">PIEZA QUE BRILLA</text>
      <g class="esc-arrastra"><text x="40" y="140" font-size="54">🔧</text><text x="72" y="178" font-size="44">👆</text></g>
      <path d="M110 120 C180 60 240 60 290 100" stroke="#fff" stroke-width="4" fill="none" stroke-dasharray="10 8" class="esc-senal"/>
      <text x="280" y="212" text-anchor="middle" font-size="16" font-weight="800" fill="#fff">Arrastra la herramienta correcta hasta la pieza que brilla</text>
    </svg>`
  });
  // ---------------------------------------------------------------- v7.7: catálogo de NUESTRAS piezas (fotos sacadas del simulador)
  const FOTO = (id) => `assets/escuela/${id}.webp`;
  const HICONO = { llave: '🔧', destornillador: '🪛', martillo: '🔨', medidor: '📏', manos: '✋' };
  const PIEZAS = [
    ['block', 'Bloque del motor', 'La base de todo. Adentro suben y bajan los 4 pistones.', 'manos', 2],
    ['crankshaft', 'Cigüeñal', 'Convierte el sube-y-baja de los pistones en giro.', 'llave + medidor', 2],
    ['pistons_rods', 'Pistones y bielas', 'Los pistones reciben el ¡PUM!; las bielas los unen al cigüeñal.', 'llave + medidor', 2],
    ['oil_pump', 'Bomba de aceite', 'Empuja el aceite por todo el motor.', 'llave', 3],
    ['oil_pan', 'Cárter', 'La "bandeja" de abajo donde descansa el aceite.', 'llave + medidor', 3],
    ['oil_filter', 'Filtro de aceite', 'Limpia el aceite. Se enrosca a mano.', 'manos', 3],
    ['timing_chain', 'Cadena de distribución', 'Une el cigüeñal con las levas para que todo gire a tiempo.', 'manos', 4],
    ['head_gasket', 'Junta de culata', 'Sello delgado entre bloque y culata: que nada se escape.', 'manos', 4],
    ['cylinder_head', 'Culata', 'La "tapa" de los cilindros, con válvulas y escape.', 'llave + medidor', 4],
    ['camshafts', 'Árboles de levas', 'Abren y cierran las válvulas a tiempo.', 'llave', 4],
    ['cam_phasers', 'Fasadores de levas', 'Adelantan o atrasan las levas para dar más fuerza.', 'llave', 4],
    ['vacuum_pump', 'Bomba de vacío', 'Ayuda a que el pedal del freno sea suave.', 'llave', 4],
    ['timing_chain_cover', 'Tapa de distribución', 'Cubre la cadena del frente del motor.', 'martillo + medidor', 5],
    ['water_pump', 'Bomba de agua', 'Mueve el anticongelante para enfriar el motor.', 'llave', 5],
    ['alternator', 'Alternador', 'Genera electricidad y carga la batería.', 'llave', 5],
    ['ac_compressor', 'Compresor de A/C', 'Hace funcionar el aire acondicionado.', 'llave', 5],
    ['accessory_belt', 'Banda de accesorios', 'Una banda que mueve alternador, bomba y A/C.', 'manos', 5],
    ['thermostat', 'Termostato', 'Abre el paso del agua cuando el motor ya está caliente.', 'llave', 5],
    ['starter', 'Motor de arranque', 'Hace girar el motor al dar la llave.', 'llave', 5],
    ['wastegate_actuator', 'Actuador del wastegate', 'Controla cuánto sopla el turbo.', 'llave', 6],
    ['turbo', 'Turbo', 'Usa el humo para meter más aire: ¡más fuerza!', 'llave + medidor', 6],
    ['exhaust_downpipe', 'Downpipe (escape)', 'Saca los gases del turbo hacia el escape.', 'llave', 6],
    ['bypass_valve', 'Válvula bypass', 'Suelta presión del turbo al soltar el acelerador.', 'llave', 6],
    ['spark_plugs', 'Bujías', 'Hacen la chispa. Primero se mide el huelgo.', 'medidor + llave', 7],
    ['valve_cover', 'Tapa de válvulas', 'Cubre las levas y guarda el aceite.', 'llave', 7],
    ['fuel_rail_injectors', 'Riel e inyectores', 'Rocían la gasolina dentro del cilindro.', 'llave', 7],
    ['hp_fuel_pump', 'Bomba de alta presión', 'Aprieta la gasolina muchísimo para los inyectores.', 'llave', 7],
    ['ignition_coils', 'Bobinas de encendido', 'Suben 12 V a miles de volts para la chispa.', 'llave', 7],
    ['intake_manifold', 'Múltiple de admisión', 'Reparte el aire a los 4 cilindros.', 'llave + medidor', 8],
    ['throttle_body', 'Cuerpo de aceleración', 'Una "puerta" que deja entrar más o menos aire.', 'llave', 8],
    ['maf', 'Sensor MAF', 'Mide cuánto aire entra y avisa al cerebro.', 'destornillador', 8],
    ['intercooler_piping', 'Tubería del intercooler', 'Lleva el aire del turbo y lo enfría.', 'destornillador', 8],
    ['air_filter', 'Filtro de aire', 'Limpia el aire antes de entrar al motor.', 'destornillador', 8],
    ['oil_cap', 'Tapón de aceite', 'Por aquí se pone el aceite. A mano.', 'manos', 9],
    ['dipstick', 'Varilla de nivel', 'Sirve para ver cuánto aceite hay.', 'manos', 9],
    ['engine_cover', 'Cubierta del motor', 'La tapa bonita de arriba. Va al final.', 'llave', 9]
  ].map(([id, nombre, que, herr, paso]) => ({ id, nombre, que, herr, paso }));
  const PZ = Object.fromEntries(PIEZAS.map((p) => [p.id, p]));
  const iconos = (h) => h.split(' + ').map((x) => HICONO[x] || '').join(' ');
  const foto = (id, cls = '') => `<img class="esc-foto ${cls}" src="${FOTO(id)}" alt="${PZ[id] ? PZ[id].nombre : id}" loading="lazy" draggable="false">`;
  const galeria = (ids) => `<div class="esc-galeria">${ids.map((id) => `<button type="button" class="esc-ficha" data-gira>${foto(id)}<b>${PZ[id].nombre}</b><span>${PZ[id].que}</span><em>${iconos(PZ[id].herr)} ${PZ[id].herr}</em></button>`).join('')}</div>
    <p style="opacity:1;font-size:17px;color:#9fd3ff">👆 Toca cada foto para leer qué hace. Son las piezas reales del simulador.</p>`;

  function engrane(cx, cy, r, dientes, color) {
    let s = '';
    for (let i = 0; i < dientes; i++) {
      const a = (360 / dientes) * i;
      s += `<rect x="${cx - 7}" y="${cy - r - 12}" width="14" height="20" fill="${color}" transform="rotate(${a} ${cx} ${cy})"/>`;
    }
    return s + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/><circle cx="${cx}" cy="${cy}" r="${r * .25}" fill="#fff8"/>`;
  }

  /** v7.8: dibujo ligero de una cadena de ideas (emoji grande + leyenda, unidos por flechas que aparecen en orden). */
  const escena = (pasos) => `<div class="esc-dib esc-escena">${pasos.map(([e, t], k) =>
    (k ? `<span class="esc-ff" style="animation-delay:${k * .45}s">➜</span>` : '') +
    `<figure class="esc-fig" style="animation-delay:${k * .45}s"><span style="animation-delay:${k * .3}s">${e}</span><figcaption>${t}</figcaption></figure>`).join('')}</div>`;

  /** v7.8: 6 módulos en el orden de la palabra STEAM (primero la bienvenida). Se recorren como un camino. */
  const MODULOS = {
    1: { letra: '★', color: '#3a86ff', titulo: 'Bienvenida al taller', sub: 'Qué es STEAM, las partes del carro, la seguridad y tus herramientas' },
    2: { letra: 'S', color: '#2a9d8f', titulo: 'Ciencia', sub: 'Fuerza, energía, calor, fricción y fluidos' },
    3: { letra: 'T', color: '#4f8fd6', titulo: 'Tecnología', sub: 'La computadora del carro, el tablero, el ABS y la chispa' },
    4: { letra: 'E', color: '#e76f51', titulo: 'Ingeniería', sub: 'El motor, cómo se arma, la inyección, el turbo y la suspensión' },
    5: { letra: 'A', color: '#c03aa8', titulo: 'Arte y diseño', sub: 'Aerodinámica, color y diseño pensado en las personas' },
    6: { letra: 'M', color: '#f4a261', titulo: 'Matemáticas', sub: 'Velocidad, engranes, torque, frenado y rendimiento' }
  };

  // ---------------------------------------------------------------- lecciones (desde cero, palabras fáciles)
  const LECCIONES = [
    // ================= MÓDULO 1
    { id: 'steam', modulo: 1, icono: '🌟', titulo: '¿Qué es STEAM?', dib: D.steam,
      texto: ['STEAM es una palabra hecha con 5 letras.', 'Cada letra es una forma de aprender:', '<b>S</b> = Ciencia · <b>T</b> = Tecnología · <b>E</b> = Ingeniería · <b>A</b> = Arte · <b>M</b> = Matemáticas.', 'Un carro usa las 5 al mismo tiempo. ¡Por eso aprenderemos con un carro!'],
      pregunta: { q: '¿Cuántas letras tiene STEAM?', o: ['3', '5', '10'], c: 1, por: 'S - T - E - A - M: son 5 letras, una por cada materia.' } },
    { id: 'carro', modulo: 1, icono: '🚗', titulo: 'Las partes de un carro', dib: D.carro,
      texto: ['Un carro es como un cuerpo:', '🦴 El <b>chasis</b> es el esqueleto. Todo se pega a él.', '❤️ El <b>motor</b> es el corazón. Da la fuerza.', '🛞 Las <b>ruedas</b> son los pies. Lo mueven.', '🪑 La <b>cabina</b> es donde vas sentado.'],
      pregunta: { q: '¿Qué parte es como el "esqueleto" del carro?', o: ['El motor', 'El chasis', 'El radio'], c: 1, por: 'El chasis es la base fuerte: motor, ruedas y asientos se atornillan a él.' } },
    { id: 'seguridad', modulo: 1, icono: '🦺', titulo: 'Seguridad en el taller', dib: D.seguridad,
      texto: ['Un buen mecánico primero se <b>cuida</b>.', 'Usa lentes, guantes y zapatos cerrados.', 'Ten un extintor cerca.', 'Antes de tocar el motor: <b>apágalo</b> y deja que se enfríe. ¡Quema!'],
      pregunta: { q: '¿Qué haces ANTES de tocar el motor?', o: ['Acelerar', 'Apagarlo y esperar que se enfríe', 'Tocarlo rápido'], c: 1, por: 'El motor caliente quema y las piezas que giran lastiman.' } },
    { id: 'herramientas', modulo: 1, icono: '🧰', titulo: 'Tus 4 herramientas (y tus manos)', dib: D.herramientas,
      texto: ['En el modo <b>Construir</b> tienes una bandeja con 4 herramientas. Cada pieza pide UNA.', '🔧 <b>Llave de dados</b>: para tornillos y tuercas de 6 caras (M6, M8, M10). Es la que más vas a usar.', '🪛 <b>Destornillador</b>: para tornillos Torx (estrella) y abrazaderas de manguera.', '🔨 <b>Martillo de goma</b>: golpecitos suaves para asentar una tapa sin romperla.', '📏 <b>Medidor / torquímetro</b>: mide y aprieta con la fuerza exacta.', '✋ Algunas piezas van <b>a mano</b>: solo haz clic (filtro de aceite, banda, tapón).'],
      pregunta: { q: 'El sensor MAF tiene tornillos Torx T20. ¿Qué herramienta usas?', o: ['🔨 Martillo de goma', '🪛 Destornillador', '✋ Las manos'], c: 1, por: 'Torx es un tornillo con forma de estrella: entra el destornillador, no la llave de dados.' } },
    { id: 'piezas', modulo: 1, icono: '📸', titulo: 'Conoce nuestras piezas (con foto)', dib: `<img class="esc-dib esc-portada" src="${FOTO('motor_completo')}" alt="Motor LTG completo del simulador">`,
      texto: ['Este es el <b>motor LTG 2.0 Turbo</b> de nuestro Camaro, tal cual lo verás en el simulador.', 'Tiene 36 piezas. Aquí están las más importantes. ¡Míralas bien para reconocerlas al armar!'],
      extra: () => galeria(['block', 'crankshaft', 'pistons_rods', 'cylinder_head', 'camshafts', 'oil_pan', 'turbo', 'spark_plugs', 'fuel_rail_injectors', 'ignition_coils', 'alternator', 'water_pump']),
      pregunta: { q: '¿Cuál de estas fotos es el TURBO?', o: [{ img: 'oil_pan' }, { img: 'turbo' }, { img: 'alternator' }], c: 1, por: 'El turbo parece un caracol: tiene una turbina que gira con el humo.' } },
    { id: 'usar', modulo: 1, icono: '🎮', titulo: 'Cómo usar el simulador', dib: D.usar,
      texto: ['<b>Construir</b> (pestaña de la derecha): arrastra la herramienta correcta hasta la pieza que <b>brilla</b>. Si va a mano, solo haz clic.', 'Si pide apretar, aparece el <b>medidor</b>: lleva la aguja a la zona verde.', '<b>🏁 Manejar</b> (arriba): <b>K</b> arranca el motor, <b>W</b> acelera, <b>S</b> frena, <b>A/D</b> giran, <b>T</b> cambia la hora del día.', '¿Se te olvidó una pieza? Abre <b>📒 Libreta del mecánico</b> en la escuela: ahí están todas con foto.'],
      pregunta: { q: 'En Manejar, ¿qué tecla arranca el motor?', o: ['K', 'W', 'Espacio'], c: 0, por: 'K = llave. Luego W para acelerar.' } },
    // ================= MÓDULO 2
    { id: 'ciencia', modulo: 2, icono: '🔬', titulo: 'S · Ciencia: ¿por qué se mueve?', dib: D.fuerza,
      texto: ['Para mover algo hay que <b>empujarlo</b>. Ese empujón se llama <b>FUERZA</b>.', 'Más fuerza = el carro acelera más.', 'Para frenar también se usa fuerza, pero hacia atrás.', 'La <b>energía</b> es lo que da esa fuerza. En el carro viene de la gasolina.'],
      pregunta: { q: '¿Cómo se llama el "empujón" que mueve al carro?', o: ['Fuerza', 'Color', 'Ruido'], c: 0, por: 'Fuerza = empujar o jalar. Sin fuerza nada se mueve.' } },
    { id: 'energia', modulo: 2, icono: '🔥', titulo: 'S · Ciencia: energía y calor', dib: escena([['⛽', 'química'], ['🔥', 'calor'], ['⚙️', 'movimiento'], ['🛞', 'ruedas']]),
      texto: ['La <b>energía</b> no se crea ni se destruye: solo <b>cambia de forma</b>.', 'En el motor, la gasolina guarda energía <b>química</b>. Al quemarse se vuelve <b>calor</b>, y el calor empuja los pistones: se vuelve <b>movimiento</b>.', 'No todo se aprovecha: buena parte se va como <b>calor</b> por el escape y el radiador. Un motor de gasolina aprovecha más o menos <b>un tercio</b>.', 'Por eso el motor se calienta y necesita <b>anticongelante</b> y <b>radiador</b> para no dañarse.'],
      pregunta: { q: 'Al quemarse la gasolina, ¿en qué se convierte primero su energía?', o: ['En calor', 'En música', 'En agua'], c: 0, por: 'La energía química de la gasolina se vuelve calor, y el calor empuja los pistones.' } },
    { id: 'friccion', modulo: 2, icono: '🛞', titulo: 'S · Ciencia: fricción y llantas', dib: escena([['🛞', 'llanta'], ['🛣️', 'piso'], ['✋', 'fricción'], ['🛑', 'frena']]),
      texto: ['La <b>fricción</b> es la fuerza que aparece cuando dos cosas se rozan. Se opone al deslizamiento.', 'Las <b>llantas</b> necesitan fricción con el piso para avanzar, girar y frenar. Sin ella el carro patina, como en hielo.', 'Con el piso <b>mojado</b> hay menos fricción: el carro tarda más en frenar. ¡Hay que ir más despacio!', 'Los <b>frenos</b> también usan fricción: las <b>balatas</b> aprietan el disco y el movimiento se vuelve <b>calor</b>.'],
      pregunta: { q: '¿Cuándo tarda más en frenar el carro?', o: ['Con el piso seco', 'Con el piso mojado', 'Es igual'], c: 1, por: 'El agua reduce la fricción entre la llanta y el piso.' } },
    { id: 'fluidos', modulo: 2, icono: '🛢️', titulo: 'Aceite y anticongelante', dib: D.fluidos,
      texto: ['🛢 El <b>aceite</b> es como la saliva del motor: hace que las piezas se deslicen sin rozar.', 'Recorre: <b>cárter → bomba de aceite → filtro → motor</b> y regresa.', '💧 El <b>anticongelante</b> enfría: la <b>bomba de agua</b> lo mueve, el <b>termostato</b> le abre el paso y el <b>radiador</b> lo enfría.', 'Sin aceite o sin agua el motor se calienta y se daña. ¡Revisa la <b>varilla</b> de nivel!'],
      extra: () => galeria(['oil_pump', 'oil_filter', 'water_pump', 'thermostat', 'dipstick']),
      pregunta: { q: '¿Con qué pieza revisas cuánto aceite tiene el motor?', o: [{ img: 'dipstick', t: 'Varilla' }, { img: 'alternator', t: 'Alternador' }, { img: 'maf', t: 'Sensor MAF' }], c: 0, por: 'Se saca la varilla, se limpia, se mete y se ve la marca del aceite.' } },
    // ================= MÓDULO 3
    { id: 'tecnologia', modulo: 3, icono: '💻', titulo: 'T · Tecnología: el cerebro', dib: D.tecno,
      texto: ['El carro tiene una <b>computadora</b>: es su cerebro.', 'Los <b>sensores</b> son como sus ojos y oídos: miden el calor, la gasolina, las ruedas…', 'El cerebro lee los sensores y decide. Ejemplo: si una rueda patina, el <b>ABS</b> afloja el freno para que no derrapes.'],
      pregunta: { q: '¿Para qué sirven los sensores?', o: ['Para medir cosas y avisar al cerebro', 'Para pintar el carro', 'Para poner música'], c: 0, por: 'Los sensores miden (calor, velocidad, gasolina) y le avisan a la computadora.' } },
    { id: 'tablero', modulo: 3, icono: '🚦', titulo: 'T · Tecnología: el tablero te habla', dib: escena([['🔴', '¡detente!'], ['🟡', 'revisa pronto'], ['🟢', 'encendido']]),
      texto: ['El <b>tablero</b> es la forma en que el carro te habla.', 'Los <b>testigos</b> son lucecitas con dibujos. Como un semáforo: <b>rojo</b> = detente y revisa ya · <b>amarillo</b> = revisa pronto · <b>verde o azul</b> = algo está encendido (luces, direccionales).', 'Ejemplos: la <b>aceitera roja</b> avisa poca presión de aceite; el <b>termómetro</b> avisa que el motor se está calentando.', 'En el simulador también hay tablero: velocidad, revoluciones (<b>RPM</b>), gasolina y temperatura.'],
      pregunta: { q: 'Se prende un testigo ROJO. ¿Qué haces?', o: ['Nada, es adorno', 'Detenerte en un lugar seguro y revisar', 'Acelerar más'], c: 1, por: 'Rojo = problema serio: hay que parar en un lugar seguro y revisar.' } },
    { id: 'abs', modulo: 3, icono: '🧠', titulo: 'T · Tecnología: ABS y control de estabilidad', dib: escena([['🦶', 'frenas'], ['📡', 'sensor'], ['🧠', 'computadora'], ['🛞', 'no se traba']]),
      texto: ['Si frenas muy fuerte, una rueda se puede <b>trabar</b>: deja de girar y se arrastra. Con una rueda trabada el carro no da vuelta.', 'El <b>ABS</b> tiene un <b>sensor</b> en cada rueda. Si ve que una se traba, <b>afloja y aprieta el freno muchas veces por segundo</b>.', 'Así puedes frenar fuerte <b>y</b> seguir girando el volante para esquivar.', 'El <b>control de estabilidad</b> ayuda si el carro empieza a derrapar en una curva: frena una sola rueda para enderezarlo.'],
      pregunta: { q: '¿Qué hace el ABS?', o: ['Evita que las ruedas se traben al frenar', 'Prende el aire acondicionado', 'Pinta las llantas'], c: 0, por: 'Afloja y aprieta el freno muy rápido para que la rueda siga girando.' } },
    { id: 'chispa', modulo: 3, icono: '⚡', titulo: 'Encendido: la chispa', dib: D.encendido,
      texto: ['La batería tiene solo <b>12 volts</b>. Para hacer chispa se necesitan <b>miles</b>.', 'La <b>bobina</b> sube el voltaje y la <b>bujía</b> hace saltar la chispa en su puntita.', 'El espacio de la puntita se llama <b>huelgo</b>: debe medir <b>0.75 a 0.90 mm</b>. Por eso en el armado primero usas el 📏 medidor.', 'Chispa + aire + gasolina = ¡PUM! 💥'],
      extra: () => galeria(['spark_plugs', 'ignition_coils']),
      pregunta: { q: 'Antes de poner las bujías, ¿qué haces?', o: ['Medir el huelgo con el medidor', 'Golpearlas con el martillo', 'Pintarlas'], c: 0, por: 'El huelgo correcto (0.75–0.90 mm) da una chispa fuerte.' } },
    // ================= MÓDULO 4
    { id: 'ingenieria', modulo: 4, icono: '🔧', titulo: 'E · Ingeniería: el motor', dib: D.motor,
      texto: ['El motor tiene <b>pistones</b>: piezas que suben y bajan.', 'Hacen 4 pasos: 1) entra aire y gasolina, 2) se aprieta, 3) una chispa hace ¡PUM!, 4) sale el humo.', 'El ¡PUM! empuja al pistón hacia abajo y eso hace girar las ruedas.', 'Nuestro Camaro tiene <b>4 pistones</b>.'],
      pregunta: { q: '¿Qué empuja al pistón hacia abajo?', o: ['Un resorte', 'La pequeña explosión (¡PUM!)', 'El volante'], c: 1, por: 'La chispa quema la mezcla de aire y gasolina; esa explosión empuja el pistón.' } },
    { id: 'orden', modulo: 4, icono: '🪜', titulo: 'El orden de armado', dib: D.orden,
      texto: ['Un motor se arma <b>de adentro hacia afuera</b>, como una cebolla 🧅.', 'Primero el <b>bloque</b>, luego <b>cigüeñal y pistones</b>, después lo que lo cubre: cárter, culata, tapas…', 'Si intentas poner una pieza antes de tiempo, el simulador te avisa: <b>"bloqueo mecánico"</b>. ¡No es error tuyo, es la regla!', 'Al armar, la pieza que toca <b>brilla</b>. Ese es tu siguiente paso.'],
      pregunta: { q: '¿Qué pieza va PRIMERO?', o: [{ img: 'engine_cover', t: 'Cubierta' }, { img: 'block', t: 'Bloque' }, { img: 'turbo', t: 'Turbo' }], c: 1, por: 'El bloque es la base: todo se apoya en él. La cubierta va al final.' } },
    { id: 'inyeccion', modulo: 4, icono: '⛽', titulo: 'Inyección: cómo entra la gasolina', dib: D.inyeccion,
      texto: ['La gasolina viaja así: <b>tanque → bomba → bomba de alta presión → riel → inyectores</b>.', 'Los <b>inyectores</b> rocían la gasolina <b>dentro</b> del cilindro, como un atomizador muy fino. Eso se llama <b>inyección directa</b>.', 'El <b>ECM</b> (el cerebro) decide cuánta gasolina y en qué momento, usando los sensores (MAF, temperatura…).', 'En el armado: <b>riel e inyectores</b> y <b>bomba de alta presión</b> van con 🔧 llave, en el paso 7.'],
      extra: () => galeria(['fuel_rail_injectors', 'hp_fuel_pump', 'maf']),
      pregunta: { q: '¿Qué pieza rocía la gasolina dentro del cilindro?', o: [{ img: 'fuel_rail_injectors', t: 'Inyectores' }, { img: 'oil_filter', t: 'Filtro de aceite' }, { img: 'starter', t: 'Marcha' }], c: 0, por: 'Los inyectores están en el riel y rocían la gasolina a alta presión.' } },
    { id: 'turbo', modulo: 4, icono: '🌀', titulo: 'El turbo', dib: D.turbo,
      texto: ['El humo del escape sale caliente y rápido. El <b>turbo</b> lo aprovecha.', 'El humo gira una <b>turbina</b>, que está unida a un <b>compresor</b>: el compresor mete <b>más aire</b> al motor.', 'Más aire + más gasolina = <b>más fuerza</b> con un motor pequeño (solo 2.0 litros y 275 hp).', 'El <b>intercooler</b> enfría ese aire, porque el aire frío trae más oxígeno.'],
      pregunta: { q: '¿Qué hace girar al turbo?', o: ['La batería', 'El humo del escape', 'El volante'], c: 1, por: 'Los gases del escape empujan la turbina: energía que antes se tiraba.' } },
    { id: 'suspension', modulo: 4, icono: '🔩', titulo: 'E · Ingeniería: suspensión y frenos', dib: escena([['🕳️', 'bache'], ['🌀', 'resorte'], ['〰️', 'amortiguador'], ['😌', 'vas cómodo']]),
      texto: ['La <b>suspensión</b> une las ruedas con el chasis. Tiene <b>resortes</b> y <b>amortiguadores</b>.', 'El <b>resorte</b> se aplasta con un bache para que no lo sientas; el <b>amortiguador</b> evita que el carro siga rebotando como pelota.', 'En los <b>frenos de disco</b>, un disco gira con la rueda y la <b>mordaza</b> (caliper) lo aprieta con las <b>balatas</b>.', 'La ingeniería busca el equilibrio: suave para ir cómodo, firme para que el carro no se ladee en las curvas.'],
      pregunta: { q: '¿Qué pieza evita que el carro rebote como pelota?', o: ['El amortiguador', 'El radio', 'El espejo'], c: 0, por: 'El amortiguador frena el rebote del resorte.' } },
    // ================= MÓDULO 5
    { id: 'arte', modulo: 5, icono: '🎨', titulo: 'A · Arte: el diseño', dib: D.arte,
      texto: ['El arte no es solo dibujar bonito: también es <b>diseñar</b>.', 'Una forma suave y redonda deja pasar el aire fácil. A eso le llaman <b>aerodinámica</b>.', 'Así el carro gasta menos gasolina y va más rápido.', 'Los colores y las luces también son diseño: ¡en el simulador puedes pintar el Camaro!'],
      pregunta: { q: '¿Qué forma deja pasar mejor el aire?', o: ['Una caja cuadrada', 'Una forma suave y redonda', 'Una forma con picos'], c: 1, por: 'Las formas suaves cortan el aire, como un pez en el agua.' } },
    { id: 'color', modulo: 5, icono: '🖌️', titulo: 'A · Arte: color, pintura y luces', dib: escena([['🛡️', 'base'], ['🎨', 'color'], ['✨', 'barniz']]),
      texto: ['La pintura de un carro va en <b>capas</b>: primero una base que lo protege del óxido, luego el <b>color</b> y al final un <b>barniz</b> transparente que da brillo.', 'Los colores comunican: el rojo se ve deportivo; el blanco se ve limpio y se calienta menos al sol.', 'Las <b>luces</b> también son diseño: deben verse bien pero, sobre todo, sirven para <b>ver y ser vistos</b>.', 'En el simulador puedes elegir el color del Camaro: ¡esa es tu parte de artista!'],
      pregunta: { q: '¿Para qué sirve la capa de barniz?', o: ['Para dar brillo y proteger el color', 'Para que pese más', 'Para que suene'], c: 0, por: 'El barniz transparente protege el color y lo hace brillar.' } },
    { id: 'cabina', modulo: 5, icono: '🪑', titulo: 'A · Diseño pensado en las personas', dib: escena([['🧍', 'persona'], ['🎛️', 'controles a la mano'], ['👀', 'se lee fácil']]),
      texto: ['Diseñar también es pensar en <b>quién lo va a usar</b>. A eso se le llama <b>ergonomía</b>.', 'Los controles que más usas (volante, pedales, direccionales) quedan <b>al alcance</b>, sin soltar el volante.', 'El tablero usa letras grandes y <b>buen contraste</b> (claro sobre oscuro) para leerlo de un vistazo.', 'Lo mismo buscamos en el simulador: botones grandes, colores claros y dibujos para que cualquiera lo entienda.'],
      pregunta: { q: '¿Qué ayuda a leer el tablero de un vistazo?', o: ['Letras chiquitas del mismo color que el fondo', 'Letras grandes con buen contraste', 'Muchos colores revueltos'], c: 1, por: 'Letras grandes y contraste alto se leen rápido.' } },
    // ================= MÓDULO 6
    { id: 'mate', modulo: 6, icono: '➗', titulo: 'M · Matemáticas: velocidad', dib: D.velocidad,
      texto: ['La <b>velocidad</b> dice qué tan rápido vas.', 'Se calcula así: <b>distancia ÷ tiempo</b>.', 'Si recorres 100 km en 1 hora, vas a <b>100 km/h</b>.', 'Si recorres 100 km en 2 horas: 100 ÷ 2 = <b>50 km/h</b>.'],
      pregunta: { q: 'Recorres 60 km en 1 hora. ¿Qué velocidad llevas?', o: ['30 km/h', '60 km/h', '120 km/h'], c: 1, por: '60 ÷ 1 = 60 km/h.' } },
    { id: 'engranes', modulo: 6, icono: '⚙️', titulo: 'M · Matemáticas: engranes', dib: D.engranes,
      texto: ['Los <b>engranes</b> son ruedas con dientes que se empujan entre sí.', 'Si el grande tiene 16 dientes y el chico 8, el chico gira <b>2 veces</b> más rápido (16 ÷ 8 = 2).', 'La <b>caja de cambios</b> del carro usa engranes: unos dan fuerza para arrancar y otros dan velocidad.'],
      pregunta: { q: 'Grande: 20 dientes. Chico: 10 dientes. ¿Cuántas vueltas da el chico por 1 del grande?', o: ['1', '2', '10'], c: 1, por: '20 ÷ 10 = 2 vueltas.' } },
    { id: 'torque', modulo: 6, icono: '💪', titulo: 'Apretar bien: el torque', dib: D.torque,
      texto: ['Apretar un tornillo es <b>girar con fuerza</b>. A eso se le llama <b>torque</b>.', '<b>Torque = fuerza × distancia</b>. Con una llave más larga cuesta menos apretar.', 'Ni flojo ni de más: <b>flojo</b> = se sale o gotea · <b>de más</b> = se rompe la rosca.', 'Por eso el <b>medidor</b> te dice el número exacto en <b>N·m</b> (newton-metro). Ejemplo: los birlos de la rueda van a <b>190 N·m</b>.'],
      pregunta: { q: 'Un tornillo pide 25 N·m. ¿Qué es lo correcto?', o: ['Apretar lo más fuerte posible', 'Apretar a 25 N·m con el medidor', 'Dejarlo flojito'], c: 1, por: 'El número exacto evita fugas (flojo) y roscas rotas (de más).' } },
    { id: 'frenado', modulo: 6, icono: '🛑', titulo: 'M · Matemáticas: ¿cuánto tarda en frenar?', dib: escena([['👀', 'ves el peligro'], ['🦶', 'pisas el freno'], ['🛑', 'se detiene']]),
      texto: ['A <b>100 km/h</b> el carro avanza casi <b>28 metros cada segundo</b> (100 ÷ 3.6 = 27.8).', 'Tardas cerca de <b>1 segundo</b> en ver el peligro y pisar el freno: en ese segundo ya avanzaste unos <b>28 m</b> sin frenar.', 'Después, el carro necesita unos <b>39 m</b> para detenerse en piso seco con buenas llantas.', 'Total: 28 + 39 = <b>67 metros</b>. ¡Más de media cancha de fútbol! Por eso hay que dejar distancia con el de enfrente.'],
      pregunta: { q: 'A 100 km/h, ¿cuántos metros avanzas en 1 segundo?', o: ['Unos 3 m', 'Unos 28 m', 'Unos 100 m'], c: 1, por: '100 ÷ 3.6 ≈ 28 m cada segundo.' } },
    { id: 'consumo', modulo: 6, icono: '⛽', titulo: 'M · Matemáticas: ¿hasta dónde llego?', dib: escena([['⛽', '72 litros'], ['✖️', '10 km por litro'], ['🏁', '720 km']]),
      texto: ['El <b>rendimiento</b> dice cuántos kilómetros recorres con <b>1 litro</b> de gasolina.', 'Se calcula así: <b>kilómetros ÷ litros</b>. Si recorres 300 km y usas 30 L: 300 ÷ 30 = <b>10 km por litro</b>.', 'El tanque del Camaro guarda <b>72 litros</b>. Si rindiera 10 km/L: 72 × 10 = <b>720 km</b> con el tanque lleno.', 'Acelerar suave y no ir tan rápido ayuda a gastar menos gasolina.'],
      pregunta: { q: 'Recorres 200 km con 20 litros. ¿Cuál es el rendimiento?', o: ['10 km/L', '220 km/L', '4 km/L'], c: 0, por: '200 ÷ 20 = 10 km por litro.' } }
  ];

  const EXAMEN = [
    { q: '¿Qué significa la "E" de STEAM?', o: ['Energía', 'Ingeniería', 'Escuela'], c: 1 },
    { q: '¿Qué parte del carro es como el corazón?', o: ['El motor', 'El espejo', 'La cajuela'], c: 0 },
    { q: 'Empujar o jalar algo se llama…', o: ['Fuerza', 'Velocidad', 'Color'], c: 0 },
    { q: '¿Qué hace la chispa en el motor?', o: ['Prende las luces', 'Hace la pequeña explosión que empuja el pistón', 'Enfría el motor'], c: 1 },
    { q: 'El ABS sirve para…', o: ['Que las ruedas no se traben al frenar', 'Poner música', 'Abrir puertas'], c: 0 },
    { q: '120 km en 2 horas. ¿Velocidad?', o: ['60 km/h', '240 km/h', '122 km/h'], c: 0 },
    { q: 'Engrane de 30 dientes mueve uno de 10. El chico da…', o: ['3 vueltas', '10 vueltas', '1 vuelta'], c: 0 },
    { q: 'Una forma suave en el carro ayuda a…', o: ['Que el aire pase fácil', 'Que pese más', 'Que suene más'], c: 0 },
    // v7.7: mecánica con fotos de nuestras piezas
    { q: '¿Cuál es el CIGÜEÑAL?', o: [{ img: 'crankshaft' }, { img: 'camshafts' }, { img: 'intake_manifold' }], c: 0 },
    { q: 'Tornillo de 6 caras M8. ¿Qué herramienta?', o: ['🔧 Llave de dados', '🪛 Destornillador', '🔨 Martillo'], c: 0 },
    { q: '¿Qué pieza hace la chispa?', o: [{ img: 'oil_filter' }, { img: 'spark_plugs' }, { img: 'water_pump' }], c: 1 },
    { q: 'Apretar DE MÁS un tornillo puede…', o: ['Romper la rosca', 'Hacerlo más bonito', 'Nada'], c: 0 },
    { q: 'Inyección directa significa que la gasolina…', o: ['Se rocía dentro del cilindro', 'Se pone en el radiador', 'Va a las llantas'], c: 0 },
    { q: '¿Qué pieza va al FINAL del armado?', o: [{ img: 'block' }, { img: 'engine_cover' }, { img: 'crankshaft' }], c: 1 },
    // v7.8: módulos nuevos
    { q: 'Con el piso mojado, el carro…', o: ['Frena igual', 'Tarda más en frenar', 'Frena más rápido'], c: 1 },
    { q: 'Un testigo ROJO en el tablero significa…', o: ['Detente y revisa', 'Todo está bien', 'Sube el volumen'], c: 0 },
    { q: '¿Qué pieza evita que el carro rebote?', o: ['El amortiguador', 'La antena', 'El tapón de gasolina'], c: 0 },
    { q: '300 km con 30 litros. ¿Rendimiento?', o: ['10 km/L', '330 km/L', '9 km/L'], c: 0 }
  ];
  const APROBAR_EXAMEN = Math.ceil(EXAMEN.length * 0.75);   // 75 %: 14 de 18

  // ---------------------------------------------------------------- estilos
  const css = `
  #esc-bloqueo{position:fixed;inset:0;z-index:99990;background:rgba(5,10,20,.55);backdrop-filter:blur(1.5px)}
  #esc-btn{position:fixed;left:18px;bottom:18px;z-index:99995;font:900 24px/1 Inter,system-ui,sans-serif;padding:16px 26px;border-radius:18px;border:4px solid #fff;
    background:linear-gradient(#ffd23f,#f4a228);color:#3a2200;cursor:pointer;box-shadow:0 6px 0 #a86400,0 10px 24px #0008;text-shadow:0 1px #fff8}
  #esc-btn:active{transform:translateY(4px);box-shadow:0 2px 0 #a86400}
  #esc-btn.esc-late{animation:escLate 1s infinite}
  #esc-mano{position:fixed;left:150px;bottom:70px;z-index:99996;font-size:64px;pointer-events:none;animation:escMano 1s infinite}
  @keyframes escLate{50%{transform:scale(1.12)}}
  @keyframes escMano{0%,100%{transform:translate(0,0) rotate(-150deg)}50%{transform:translate(-14px,-10px) rotate(-150deg)}}
  .esc-tuto{position:fixed;inset:auto 0 0 0;z-index:99997;display:flex;align-items:flex-end;gap:10px;padding:10px 20px;pointer-events:none}
  .esc-tuto .esc-meca{width:min(34vw,240px);flex:none;animation:escEntra .6s cubic-bezier(.2,1.6,.4,1) both;pointer-events:auto}
  .esc-globo{pointer-events:auto;position:relative;margin-bottom:150px;max-width:620px;background:#fff;color:#1b1b1b;border-radius:24px;padding:22px 26px 60px;
    font:800 clamp(20px,2.4vw,28px)/1.35 Inter,system-ui,sans-serif;box-shadow:0 10px 0 #0003,0 20px 40px #0007;border:5px solid #1f5fae;animation:escGlobo .4s .3s both}
  .esc-globo:before{content:"";position:absolute;left:-30px;bottom:40px;border:16px solid transparent;border-right:28px solid #1f5fae}
  .esc-globo .esc-nombre{position:absolute;top:-20px;left:20px;background:#e63946;color:#fff;font-size:18px;padding:4px 14px;border-radius:10px}
  .esc-globo .esc-sig{position:absolute;right:16px;bottom:12px}
  @keyframes escEntra{from{transform:translateX(-120%)}}
  @keyframes escGlobo{from{transform:scale(0);opacity:0}}
  .esc-meca-cabeza{animation:escCabeza 2s ease-in-out infinite;transform-origin:100px 140px}
  .esc-meca-brazo-der{animation:escSaluda 1.2s ease-in-out infinite;transform-origin:148px 160px}
  .esc-meca-ojos{animation:escParpadea 4s infinite;transform-origin:100px 106px}
  .esc-hablando .esc-meca-boca{animation:escBoca .25s infinite alternate;transform-origin:100px 132px}
  @keyframes escCabeza{50%{transform:rotate(4deg) translateY(-3px)}}
  @keyframes escSaluda{50%{transform:rotate(-22deg)}}
  @keyframes escParpadea{0%,46%,50%,100%{transform:scaleY(1)}48%{transform:scaleY(.1)}}
  @keyframes escBoca{to{transform:scaleY(2.2)}}
  .esc-b{font:900 22px/1 Inter,system-ui,sans-serif;padding:14px 24px;border-radius:14px;border:0;cursor:pointer;background:#2a9d8f;color:#fff;box-shadow:0 5px 0 #1b6b61}
  .esc-b:active{transform:translateY(3px);box-shadow:0 2px 0 #1b6b61}
  .esc-b.gris{background:#5c677d;box-shadow:0 5px 0 #3b4252}.esc-b.oro{background:#f4a228;color:#3a2200;box-shadow:0 5px 0 #a86400}
  .esc-b:disabled{opacity:.4;cursor:not-allowed}
  #esc-aula{position:fixed;inset:0;z-index:99998;background:radial-gradient(circle at 30% 20%,#23406e,#0b1426);color:#fff;overflow:auto;
    font:600 clamp(19px,2.1vw,25px)/1.5 Inter,system-ui,sans-serif;animation:escGlobo .3s both}
  #esc-aula .esc-top{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#0b1426f2;position:sticky;top:0;z-index:5}
  #esc-aula .esc-top h2{margin:0;flex:1;font-size:clamp(24px,3vw,36px)}
  .esc-barra{height:14px;background:#ffffff22;border-radius:8px;overflow:hidden;margin:0 22px}
  .esc-barra i{display:block;height:100%;background:linear-gradient(90deg,#2a9d8f,#ffd23f);transition:width .5s}
  .esc-mapa{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:18px;padding:22px;max-width:1100px;margin:auto}
  .esc-tarjeta{background:#ffffff14;border:3px solid #ffffff33;border-radius:20px;padding:18px;text-align:center;cursor:pointer;color:#fff;font:inherit}
  .esc-tarjeta:hover{background:#ffffff26;transform:translateY(-3px)}
  .esc-tarjeta .ic{font-size:56px;display:block}.esc-tarjeta b{display:block;font-size:20px}
  .esc-tarjeta.hecha{border-color:#2a9d8f;background:#2a9d8f33}.esc-tarjeta.hecha:after{content:"✅ Aprendida";display:block;font-size:16px;color:#7ff0dd}
  .esc-tarjeta.bloq{opacity:.45;cursor:not-allowed}
  .esc-tarjeta.examen{background:#f4a22833;border-color:#f4a228}
  .esc-lec{max-width:900px;margin:auto;padding:20px 22px 40px}
  .esc-lec h3{font-size:clamp(28px,4vw,44px);margin:6px 0 14px}
  .esc-dib{width:100%;max-height:300px;background:#ffffff0d;border-radius:20px;margin-bottom:16px;font-family:Inter,system-ui,sans-serif}
  .esc-lec p{margin:10px 0;opacity:0;animation:escTexto .5s forwards}
  .esc-lec b{color:#ffd23f}
  @keyframes escTexto{from{transform:translateY(12px)}to{opacity:1}}
  .esc-preg{background:#fff;color:#1b1b1b;border-radius:20px;padding:20px;margin-top:20px}
  .esc-preg h4{margin:0 0 12px;font-size:clamp(22px,2.6vw,30px)}
  .esc-op{display:block;width:100%;text-align:left;margin:10px 0;padding:16px 18px;font:800 22px Inter,system-ui,sans-serif;border-radius:14px;border:3px solid #cfd8e3;background:#f4f7fb;cursor:pointer;color:#1b1b1b}
  .esc-op.bien{background:#c8f7dc;border-color:#2a9d8f}.esc-op.mal{background:#ffd6d6;border-color:#e63946;animation:escTiembla .3s}
  @keyframes escTiembla{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}
  .esc-expl{font-size:20px;margin-top:8px}
  .esc-nav{display:flex;gap:12px;justify-content:space-between;margin-top:22px;flex-wrap:wrap}
  .esc-pop{animation:escPop .5s cubic-bezier(.2,1.6,.4,1) both;transform-box:fill-box;transform-origin:center}
  @keyframes escPop{from{transform:scale(0)}}
  .esc-gira{animation:escGira 2s linear infinite}.esc-gira-rev2{animation:escGira 1s linear infinite reverse}
  @keyframes escGira{to{transform:rotate(360deg)}}
  .esc-empuja{animation:escEmpuja 2s ease-in infinite}@keyframes escEmpuja{0%,20%{transform:translateX(0)}100%{transform:translateX(160px)}}
  .esc-flecha{animation:escFlecha 2s ease-in infinite}@keyframes escFlecha{0%{transform:translateX(-30px)}20%{transform:translateX(10px)}100%{transform:translateX(10px);opacity:.2}}
  .esc-piston{animation:escPiston 2s ease-in-out infinite}@keyframes escPiston{0%,100%{transform:translateY(0)}25%{transform:translateY(40px)}50%{transform:translateY(-64px)}62%{transform:translateY(40px)}}
  .esc-chispa{animation:escChispa 2s infinite}@keyframes escChispa{0%,48%,60%,100%{opacity:0;r:4}52%{opacity:1;r:22}}
  .esc-gas{animation:escGas 2s infinite}@keyframes escGas{0%,48%{height:0}52%{height:90px}62%,100%{height:0}}
  .esc-senal{animation:escSenal 1s linear infinite}@keyframes escSenal{to{stroke-dashoffset:-40}}
  .esc-recorre{animation:escRecorre 3s linear infinite}@keyframes escRecorre{from{transform:translateX(30px)}to{transform:translateX(420px)}}
  .esc-viento{animation:escSenal .8s linear infinite}
  .esc-rueda-mov{animation:escRebota .6s ease-in-out infinite alternate}@keyframes escRebota{to{transform:translateY(-3px)}}
  .esc-confeti{position:fixed;top:-20px;z-index:100000;font-size:30px;animation:escCae 2.5s linear forwards;pointer-events:none}
  @keyframes escCae{to{transform:translateY(110vh) rotate(720deg)}}
  /* v7.7: Módulo 2 (mecánica) */
  .esc-gira-lento,.esc-aguja,.esc-aguja2,.esc-gira-rapido,.esc-tuerce,.esc-martilla{transform-origin:0 0}
  .esc-gira-lento{animation:escApriete 2.4s ease-in-out infinite}@keyframes escApriete{0%,100%{transform:rotate(-25deg)}50%{transform:rotate(25deg)}}
  .esc-tuerce{animation:escTuerce 1s ease-in-out infinite}@keyframes escTuerce{50%{transform:scaleX(-1)}}
  .esc-martilla{animation:escMartilla 1s ease-in infinite;transform-origin:0 50px}@keyframes escMartilla{0%,100%{transform:rotate(-35deg)}40%{transform:rotate(0)}}
  .esc-aguja{animation:escAguja 2.4s ease-in-out infinite}@keyframes escAguja{0%{transform:rotate(-70deg)}60%,100%{transform:rotate(0deg)}}
  .esc-aguja2{animation:escAguja2 4s ease-in-out infinite}@keyframes escAguja2{0%{transform:rotate(-80deg)}35%,55%{transform:rotate(0)}75%{transform:rotate(75deg)}100%{transform:rotate(-80deg)}}
  .esc-empuje{animation:escEmpuje 2.4s ease-in-out infinite}@keyframes escEmpuje{0%,100%{transform:translateY(-8px)}50%{transform:translateY(4px)}}
  .esc-fluye{animation:escSenal .9s linear infinite}.esc-fluye-rev{animation:escSenal .9s linear infinite reverse}
  .esc-rocio{animation:escRocio 1s ease-out infinite;transform-box:fill-box;transform-origin:50% 0}@keyframes escRocio{0%{transform:scaleY(0);opacity:1}70%{transform:scaleY(1);opacity:.9}100%{opacity:0}}
  .esc-rayo{animation:escChispa 1.2s infinite}.esc-gira-rapido{animation:escGira .5s linear infinite}
  .esc-brilla{animation:escBrilla 1s ease-in-out infinite alternate}@keyframes escBrilla{from{stroke-opacity:.2}to{stroke-opacity:1}}
  .esc-arrastra{animation:escArrastra 2.6s ease-in-out infinite}@keyframes escArrastra{0%,15%{transform:translate(0,0)}70%,85%{transform:translate(290px,-40px)}100%{transform:translate(0,0)}}
  .esc-portada{object-fit:contain;background:#22324a;max-height:320px}
  .esc-foto{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:14px;background:#22324a}
  .esc-modulo{max-width:1100px;margin:26px auto 0;padding:0 22px;font-size:clamp(22px,2.6vw,30px)}
  .esc-modulo span{background:#f4a228;color:#3a2200;border-radius:10px;padding:2px 12px;margin-right:8px;font-size:.75em}
  .esc-modulo small{display:block;font-size:16px;font-weight:600;color:#9fd3ff;margin-top:4px}
  .esc-tarjeta.libreta{background:#2a9d8f33;border-color:#2a9d8f}
  .esc-galeria{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:14px;margin:16px 0}
  .esc-ficha{background:#ffffff12;border:3px solid #ffffff2a;border-radius:18px;padding:10px;color:#fff;font:inherit;text-align:center;cursor:pointer;animation:escPop .45s cubic-bezier(.2,1.6,.4,1) both}
  .esc-ficha b{display:block;font-size:18px;margin-top:8px;color:#ffd23f}
  .esc-ficha span,.esc-ficha em{display:none;font-size:15px;line-height:1.35;margin-top:6px}.esc-ficha em{font-style:normal;color:#9fd3ff;font-weight:800}
  .esc-ficha.abierta span,.esc-ficha.abierta em{display:block}.esc-ficha.abierta{border-color:#2a9d8f;background:#2a9d8f26}
  .esc-ficha:hover{transform:translateY(-3px)}
  .esc-ops-foto{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
  .esc-ops-foto .esc-op{text-align:center;position:relative;padding:10px}.esc-ops-foto .esc-op span{display:block;margin-top:6px}
  .esc-ops-foto .esc-letra{position:absolute;top:8px;left:10px;background:#1f5fae;color:#fff;border-radius:8px;padding:0 8px;margin:0;z-index:1}
  .esc-foto.chica{border-radius:10px}
  .esc-ancha{max-width:1150px}
  .esc-leyenda{display:flex;flex-wrap:wrap;gap:10px;font-size:17px}.esc-leyenda span{background:#ffffff14;border-radius:10px;padding:4px 12px}
  #esc-buscar{flex:1;min-width:240px;font:700 20px Inter,system-ui,sans-serif;padding:12px 16px;border-radius:14px;border:3px solid #ffffff44;background:#0b1426;color:#fff}
  .esc-carta{position:relative;max-width:420px;margin:10px auto;min-height:470px;perspective:1200px}
  .esc-carta .cara{position:absolute;inset:0;background:#ffffff14;border:4px solid #ffffff33;border-radius:24px;padding:18px;backface-visibility:hidden;transition:transform .6s}
  .esc-carta .atras{transform:rotateY(180deg);display:flex;flex-direction:column;justify-content:center;background:#2a9d8f33;border-color:#2a9d8f}
  .esc-carta.volteada .cara{transform:rotateY(180deg)}.esc-carta.volteada .atras{transform:rotateY(360deg)}
  .esc-foto.grande{max-width:360px;margin:auto}
  /* v7.8: camino de lecciones (6 módulos S·T·E·A·M) */
  .esc-camino{position:relative;max-width:560px;margin:10px auto 0;padding:10px 0 30px}
  .esc-camino svg.esc-ruta{position:absolute;left:0;top:0;width:100%;pointer-events:none;overflow:visible;z-index:0}
  .esc-ruta .fondo{fill:none;stroke:#ffffff22;stroke-width:18;stroke-linecap:round}
  .esc-ruta .linea{fill:none;stroke:#ffffff55;stroke-width:4;stroke-dasharray:2 14;stroke-linecap:round}
  .esc-ruta .hecho{fill:none;stroke:#ffd23f;stroke-width:8;stroke-linecap:round}
  .esc-banda{position:relative;z-index:1;display:flex;align-items:center;gap:14px;margin:26px 12px 18px;padding:14px 18px;border-radius:22px;background:var(--c);color:#fff;box-shadow:0 6px 0 #0004}
  .esc-banda .letra{flex:none;width:58px;height:58px;border-radius:16px;background:#fff;color:var(--c);display:grid;place-items:center;font:900 34px/1 Inter,system-ui,sans-serif}
  .esc-banda h3{margin:0;font-size:clamp(22px,2.6vw,28px);line-height:1.1}
  .esc-banda small{font-size:14px;font-weight:800;opacity:.85;text-transform:uppercase;letter-spacing:.06em}
  .esc-banda span{display:block;font-size:15px;line-height:1.3;opacity:.95}
  .esc-banda em{margin-left:auto;font-style:normal;font-weight:900;font-size:18px;background:#0003;border-radius:12px;padding:4px 10px;white-space:nowrap}
  .esc-paso{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;margin:0 auto 26px;width:180px;transform:translateX(var(--x))}
  .esc-nodo{position:relative;width:86px;height:86px;border-radius:50%;border:6px solid #fff;background:var(--c);font-size:40px;cursor:pointer;box-shadow:0 7px 0 #0005,0 12px 20px #0006;display:grid;place-items:center;padding:0}
  .esc-nodo:active{transform:translateY(5px);box-shadow:0 2px 0 #0005}
  .esc-nodo.hecha:after{content:"⭐";position:absolute;right:-12px;top:-12px;font-size:28px}
  .esc-nodo.actual{animation:escLate 1.1s infinite;border-color:#ffd23f;box-shadow:0 7px 0 #a86400,0 0 0 10px #ffd23f44,0 12px 24px #0008}
  .esc-nodo.bloq{background:#3b4252;border-color:#6b7385;filter:grayscale(1);cursor:not-allowed;opacity:.8}
  .esc-nodo.final{width:104px;height:104px;font-size:52px;background:linear-gradient(#ffd23f,#f4a228)}
  .esc-nodo-tit{margin-top:8px;font-size:15px;font-weight:800;line-height:1.2;text-align:center;background:#0b1426cc;border-radius:10px;padding:3px 8px}
  .esc-yo{position:absolute;z-index:3;top:-50px;font-size:38px;animation:escEmpuje 1.4s ease-in-out infinite;pointer-events:none}
  .esc-chip{display:inline-block;background:var(--c);color:#fff;border-radius:10px;padding:2px 12px;font-size:16px;font-weight:900}
  .esc-puntos{display:flex;gap:8px;justify-content:center;margin:8px 0}.esc-puntos i{width:14px;height:14px;border-radius:50%;background:#ffffff33}.esc-puntos i.on{background:#ffd23f}
  .esc-lec p[hidden]{display:none}
  .esc-opcional{margin-top:18px;background:#ffffff10;border-radius:18px;padding:10px 16px}
  .esc-opcional summary{cursor:pointer;font-weight:900;color:#ffd23f}
  .esc-escena{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;padding:20px 10px;min-height:170px;max-height:none}
  .esc-fig{margin:0;text-align:center;animation:escPop .5s cubic-bezier(.2,1.6,.4,1) both}
  .esc-fig span{display:block;font-size:clamp(50px,7vw,78px);line-height:1.1;animation:escEmpuje 2.4s ease-in-out infinite}
  .esc-fig figcaption{font-size:16px;font-weight:800;color:#9fd3ff;max-width:130px}
  .esc-ff{font-size:38px;color:#ffd23f;animation:escPop .5s both}
  @media (max-width:640px){.esc-paso{transform:translateX(calc(var(--x) * .55))}.esc-banda em{display:none}}
  @media (max-width:640px){.esc-ops-foto{grid-template-columns:1fr 1fr 1fr;gap:6px}.esc-galeria{grid-template-columns:repeat(2,1fr)}}
  @media (prefers-reduced-motion:reduce){#esc-aula *,.esc-tuto *{animation-duration:.01s!important;animation-iteration-count:1!important}}
  `;

  // ---------------------------------------------------------------- utilidades
  const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
  /** opción de respuesta: texto o { img: idPieza, t: 'texto opcional' } */
  const opcion = (o, k) => typeof o === 'string' ? `${'ABC'[k]}) ${o}` : `<span class="esc-letra">${'ABC'[k]}</span>${foto(o.img, 'chica')}${o.t ? `<span>${o.t}</span>` : ''}`;
  const hayFotos = (os) => os.some((o) => typeof o !== 'string');
  /** v7.8.1: corta la voz. Se llama al salir de una lección por CUALQUIER camino (Camino, Atrás, Terminar, Cerrar,
   *  examen, libreta) y si la pestaña se oculta; antes solo «Cerrar» la cortaba y la voz seguía leyendo. */
  function callar() { try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* sin voz */ } }
  addEventListener('pagehide', callar);
  document.addEventListener('visibilitychange', () => { if (document.hidden) callar(); });
  function hablar(texto) {
    try {
      if (!window.speechSynthesis) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(texto.replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s.,:¿?¡!=÷+]/gu, ''));
      u.lang = 'es-MX'; u.rate = 0.95; speechSynthesis.speak(u);
    } catch (e) { /* sin voz */ }
  }
  function confeti() {
    const e = ['🎉', '⭐', '🔧', '🏆', '✨'];
    for (let i = 0; i < 30; i++) {
      const s = $(`<span class="esc-confeti">${e[i % e.length]}</span>`);
      s.style.left = Math.random() * 100 + 'vw'; s.style.animationDelay = Math.random() * .8 + 's';
      document.body.appendChild(s); setTimeout(() => s.remove(), 3500);
    }
  }

  // Mecánico con globo de texto: muestra una lista de mensajes uno por uno (efecto máquina de escribir)
  function mecanicoDice(mensajes, alTerminar) {
    const tuto = $(`<div class="esc-tuto esc-hablando">${MECANICO}<div class="esc-globo" role="dialog" aria-live="polite">
      <span class="esc-nombre">Don Tuercas 🔧</span><span class="esc-txt"></span>
      <button class="esc-b esc-sig" type="button">Siguiente ▶</button></div></div>`);
    document.body.appendChild(tuto);
    const txt = tuto.querySelector('.esc-txt'), sig = tuto.querySelector('.esc-sig');
    let i = 0, timer = null;
    function mostrar() {
      const m = mensajes[i]; let n = 0; clearInterval(timer);
      tuto.classList.add('esc-hablando'); hablar(m);
      sig.textContent = i === mensajes.length - 1 ? '¡Entendido! ✔' : 'Siguiente ▶';
      timer = setInterval(() => {
        n += 2; txt.textContent = m.slice(0, n);
        if (n >= m.length) { clearInterval(timer); tuto.classList.remove('esc-hablando'); }
      }, 28);
    }
    sig.addEventListener('click', () => {
      if (txt.textContent.length < mensajes[i].length) { clearInterval(timer); txt.textContent = mensajes[i]; tuto.classList.remove('esc-hablando'); return; }
      i++;
      if (i >= mensajes.length) { try { speechSynthesis.cancel(); } catch (e) { /* */ } tuto.remove(); alTerminar && alTerminar(); return; }
      mostrar();
    });
    mostrar();
  }

  // ---------------------------------------------------------------- bloqueo + botón
  let btn, bloqueo, mano;
  function montarBoton() {
    btn = $(`<button id="esc-btn" type="button" title="La Escuela del Taller: aprende STEAM desde cero">🏫 Escuela</button>`);
    btn.addEventListener('click', abrirAula);
    document.body.appendChild(btn);
  }
  function bloquear() {
    if (bloqueo) return;
    bloqueo = $(`<div id="esc-bloqueo" aria-hidden="true"></div>`);
    // cualquier clic fuera del botón: el mecánico recuerda que primero es la escuela
    bloqueo.addEventListener('click', () => { btn.classList.add('esc-late'); });
    document.body.appendChild(bloqueo);
    mano = $(`<div id="esc-mano" aria-hidden="true">👆</div>`);
    document.body.appendChild(mano);
    btn.classList.add('esc-late');
    document.addEventListener('keydown', frenarTeclas, true);
  }
  function frenarTeclas(e) {
    if (!bloqueo) return;
    if (document.getElementById('esc-aula') || document.querySelector('.esc-tuto')) return;
    if (e.target === btn) return;
    e.stopPropagation(); e.preventDefault();
  }
  function desbloquear() {
    bloqueo && bloqueo.remove(); mano && mano.remove(); bloqueo = mano = null;
    btn.classList.remove('esc-late');
    document.removeEventListener('keydown', frenarTeclas, true);
  }

  // ---------------------------------------------------------------- aula
  let aula;
  function cerrarAula() { callar(); aula && aula.remove(); aula = null; if (mano) mano.style.display = ''; }
  function abrirAula() {
    if (mano) mano.style.display = 'none';
    btn.classList.remove('esc-late');
    if (!aula) { aula = $(`<section id="esc-aula" aria-label="La Escuela del Taller"></section>`); document.body.appendChild(aula); }
    mapa();
  }
  function encabezado(titulo, volver) {
    const pct = Math.round(LECCIONES.filter((l) => prog.hechas.includes(l.id)).length / LECCIONES.length * 100);
    return `<div class="esc-top"><span style="font-size:40px">🏫</span><h2>${titulo}</h2>
      ${volver ? '<button class="esc-b gris" data-a="mapa" type="button">⬅ Camino</button>' : ''}
      <button class="esc-b gris" data-a="cerrar" type="button">${prog.aprobado ? 'Ir al carro 🚗' : 'Cerrar ✖'}</button></div>
      <div class="esc-barra" title="Progreso ${pct}%"><i style="width:${pct}%"></i></div>`;
  }
  function enlazar() {
    aula.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a;
      callar();   // cualquier botón que cambia de pantalla corta la lectura en voz alta
      if (a === 'cerrar') cerrarAula();
      else if (a === 'mapa') mapa();
      else if (a === 'examen') examen();
      else if (a === 'libreta') libreta();
      else if (a === 'tarjetas') libreta('tarjetas');
      else if (a.startsWith('lec:')) leccion(+a.slice(4));
    }));
  }
  /** v7.8: el mapa es un CAMINO (estilo juego móvil): 6 módulos S·T·E·A·M, una bolita por lección, se avanza en orden. */
  function mapa() {
    callar();   // p. ej. al «Terminar lección» mientras se escuchaba el texto
    const listas = LECCIONES.every((l) => prog.hechas.includes(l.id));
    const actual = LECCIONES.findIndex((l) => !prog.hechas.includes(l.id));
    const examenAbierto = listas || prog.aprobado;
    let k = 0, html = '';
    const xs = () => Math.round(Math.sin(k++ * 0.95) * 120);
    for (const n of Object.keys(MODULOS).map(Number)) {
      const m = MODULOS[n], idx = LECCIONES.map((l, i) => i).filter((i) => LECCIONES[i].modulo === n);
      const hechasMod = idx.filter((i) => prog.hechas.includes(LECCIONES[i].id)).length;
      html += `<div class="esc-banda" style="--c:${m.color}"><b class="letra">${m.letra}</b><div><small>Módulo ${n} de ${Object.keys(MODULOS).length}</small><h3>${m.titulo}</h3><span>${m.sub}</span></div><em>${hechasMod}/${idx.length} ⭐</em></div>`;
      for (const i of idx) {
        const l = LECCIONES[i], hecha = prog.hechas.includes(l.id);
        const abierta = i === 0 || hecha || prog.hechas.includes(LECCIONES[i - 1].id) || prog.aprobado;
        const est = hecha ? 'hecha' : abierta ? 'actual' : 'bloq';
        html += `<div class="esc-paso" style="--x:${xs()}px">${i === actual ? '<span class="esc-yo" aria-hidden="true">🚗</span>' : ''}
          <button type="button" class="esc-nodo ${est}" style="--c:${m.color}" ${abierta ? `data-a="lec:${i}"` : 'disabled'} aria-label="Lección ${i + 1}: ${l.titulo.replace(/<[^>]+>/g, '')}${hecha ? ' (aprendida)' : abierta ? '' : ' (bloqueada)'}">${abierta ? l.icono : '🔒'}</button>
          <span class="esc-nodo-tit">${l.titulo}</span></div>`;
      }
    }
    html += `<div class="esc-banda" style="--c:#b8860b"><b class="letra">🏁</b><div><small>Meta</small><h3>Examen final</h3><span>${APROBAR_EXAMEN} de ${EXAMEN.length} para pasar · tu progreso se guarda en este navegador</span></div></div>
      <div class="esc-paso" style="--x:${xs()}px">${actual < 0 && !prog.aprobado ? '<span class="esc-yo" aria-hidden="true">🚗</span>' : ''}
        <button type="button" class="esc-nodo final ${examenAbierto ? (prog.aprobado ? 'hecha' : 'actual') : 'bloq'}" style="--c:#f4a228" ${examenAbierto ? 'data-a="examen"' : 'disabled'} aria-label="Examen final">${examenAbierto ? (prog.aprobado ? '🏆' : '📝') : '🔒'}</button>
        <span class="esc-nodo-tit">${prog.aprobado ? 'Examen aprobado ✔' : 'Examen final'}</span></div>`;
    aula.innerHTML = encabezado('La Escuela del Taller', false) + `
      <p style="text-align:center;margin:16px 20px 0">Sigue el camino 🚗: toca la bolita que brilla, lee y dale <b style="color:#ffd23f">Siguiente</b>. Son ${Object.keys(MODULOS).length} módulos en el orden de <b style="color:#ffd23f">S·T·E·A·M</b>. Al final, el examen abre el taller.</p>
      <p style="text-align:center;margin:10px 0 0"><button type="button" class="esc-b" data-a="libreta">📒 Libreta del mecánico</button></p>
      <div class="esc-camino"><svg class="esc-ruta" aria-hidden="true"><path class="fondo"/><path class="linea"/><path class="hecho"/></svg>${html}</div>
      <p style="text-align:center;margin:10px 0 30px"><button type="button" class="esc-b gris" id="esc-reiniciar" title="Para computadoras compartidas: borra el avance de la escuela en este navegador">↺ Reiniciar mi progreso (nuevo alumno)</button></p>`;
    enlazar();
    // el aula entra con una animación de escala: se mide el camino cuando ya terminó (si no, las posiciones salen encogidas)
    const listo = () => {
      if (!aula || !aula.querySelector('.esc-camino')) return;
      trazarCamino();
      const yo = aula.querySelector('.esc-nodo.actual');
      if (yo) yo.scrollIntoView({ block: 'center' }); else aula.scrollTop = 0;
    };
    listo(); setTimeout(listo, 380);   // otra vez al terminar la entrada (0.3 s), por el scroll al nodo actual
    // doble toque para confirmar (sin ventanas emergentes): borra el avance y vuelve a empezar con el mecánico
    const rb = aula.querySelector('#esc-reiniciar'); let armado = false;
    rb.addEventListener('click', () => {
      if (!armado) { armado = true; rb.textContent = '⚠️ ¿Seguro? Toca otra vez para borrar todo'; rb.classList.remove('gris'); setTimeout(() => { if (armado && rb.isConnected) { armado = false; rb.textContent = '↺ Reiniciar mi progreso (nuevo alumno)'; rb.classList.add('gris'); } }, 4000); return; }
      try { localStorage.removeItem(CLAVE); } catch (e) { /* */ }
      location.reload();
    });
  }
  /** Dibuja la carretera que une las bolitas; el tramo ya recorrido va en dorado. */
  function trazarCamino() {
    const cam = aula && aula.querySelector('.esc-camino'); if (!cam) return;
    // posiciones de layout (offset*), no de pantalla: así no las encoge la animación de entrada del aula
    const nodos = [...cam.querySelectorAll('.esc-nodo')];
    const pts = nodos.map((b) => {
      const paso = b.parentElement, m = /matrix\(([^)]+)\)/.exec(getComputedStyle(paso).transform), tx = m ? parseFloat(m[1].split(',')[4]) : 0;
      return [paso.offsetLeft + tx + b.offsetLeft + b.offsetWidth / 2, paso.offsetTop + b.offsetTop + b.offsetHeight / 2];
    });
    const curva = (ps) => ps.map((p, i) => { if (!i) return `M${p[0]},${p[1]}`; const q = ps[i - 1], my = (q[1] + p[1]) / 2; return `C${q[0]},${my} ${p[0]},${my} ${p[0]},${p[1]}`; }).join(' ');
    const svg = cam.querySelector('svg'); svg.setAttribute('height', cam.scrollHeight);
    const d = curva(pts); svg.querySelector('.fondo').setAttribute('d', d); svg.querySelector('.linea').setAttribute('d', d);
    let hasta = nodos.findIndex((b) => !b.classList.contains('hecha')); if (hasta < 0) hasta = nodos.length - 1;
    svg.querySelector('.hecho').setAttribute('d', hasta > 0 ? curva(pts.slice(0, hasta + 1)) : '');
  }
  window.addEventListener('resize', () => { if (aula && aula.querySelector('.esc-camino')) trazarCamino(); });
  /** Libreta del mecánico: catálogo con foto de cada pieza (qué hace, herramienta, paso de armado) + repaso con tarjetas. */
  function libreta(modo) {
    if (modo === 'tarjetas') return tarjetas();
    aula.innerHTML = encabezado('📒 Libreta del mecánico', true) + `
      <article class="esc-lec esc-ancha">
        <p style="opacity:1">Aquí guardas lo aprendido. Son las <b>${PIEZAS.length} piezas</b> del motor LTG tal como salen en el simulador, ordenadas por <b>paso de armado</b>.</p>
        <div class="esc-leyenda">${Object.entries(HICONO).map(([k, v]) => `<span>${v} ${k}</span>`).join('')}</div>
        <div class="esc-nav" style="margin:10px 0"><input id="esc-buscar" type="search" placeholder="🔎 Busca una pieza (ej. turbo, bomba, bujía)" aria-label="Buscar pieza">
          <button class="esc-b oro" type="button" data-a="tarjetas">🃏 Repasar con tarjetas</button></div>
        <div class="esc-galeria esc-catalogo">${PIEZAS.map((p) => `<div class="esc-ficha abierta" data-busca="${(p.nombre + ' ' + p.que + ' ' + p.herr).toLowerCase()}">${foto(p.id)}<b>${p.nombre}</b><span>${p.que}</span><em>${iconos(p.herr)} ${p.herr} · paso ${p.paso}</em></div>`).join('')}</div>
      </article>`;
    enlazar(); aula.scrollTop = 0;
    const q = aula.querySelector('#esc-buscar'), sin = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    q.addEventListener('input', () => { const v = sin(q.value.trim()); aula.querySelectorAll('[data-busca]').forEach((f) => { f.style.display = !v || sin(f.dataset.busca).includes(v) ? '' : 'none'; }); });
  }
  /** Repaso tipo memorama: se ve la foto, el alumno piensa el nombre y voltea la tarjeta. Se cuenta cuántas sabía. */
  function tarjetas() {
    const mazo = PIEZAS.slice().sort(() => Math.random() - 0.5).slice(0, 10); let n = 0, sabia = 0;
    const juicio = [];   // v7.8.2: 1 = la sabía, 0 = aún no; permite regresar a la tarjeta anterior
    function una() {
      callar();   // la tarjeta siguiente no se encima con la voz de la anterior
      sabia = juicio.slice(0, n).reduce((a, x) => a + x, 0);
      if (n >= mazo.length) {
        prog.repasos = (prog.repasos || 0) + 1; prog.mejorRepaso = Math.max(prog.mejorRepaso || 0, sabia); guardar(prog); if (sabia >= 8) confeti();
        aula.innerHTML = encabezado('🃏 Repaso terminado', true) + `<article class="esc-lec" style="text-align:center"><div style="font-size:90px">${sabia >= 8 ? '🌟' : '💪'}</div>
          <h3>Sabías ${sabia} de ${mazo.length}</h3><p style="opacity:1">Mejor marca: <b>${prog.mejorRepaso}</b> · repasos hechos: <b>${prog.repasos}</b></p>
          <div class="esc-nav" style="justify-content:center"><button class="esc-b" type="button" data-a="tarjetas">Otra ronda 🔁</button><button class="esc-b gris" type="button" data-a="libreta">📒 Ver libreta</button></div></article>`;
        enlazar(); return;
      }
      const p = mazo[n];
      aula.innerHTML = encabezado(`🃏 Tarjeta ${n + 1} de ${mazo.length}`, true) + `<article class="esc-lec" style="text-align:center">
        <div class="esc-carta" id="esc-carta"><div class="cara">${foto(p.id, 'grande')}<p style="opacity:1">¿Cómo se llama esta pieza? Piénsalo y voltea.</p></div>
          <div class="cara atras"><h3>${p.nombre}</h3><p style="opacity:1">${p.que}</p><p style="opacity:1">${iconos(p.herr)} <b>${p.herr}</b> · paso ${p.paso} del armado</p></div></div>
        <div class="esc-nav" style="justify-content:center">${n > 0 ? '<button class="esc-b gris" type="button" id="esc-ant">⬅ Tarjeta anterior</button>' : ''}<button class="esc-b oro" type="button" id="esc-voltea">🔄 Voltear</button></div>
        <div class="esc-nav" style="justify-content:center" id="esc-juzga" hidden><button class="esc-b" type="button" data-s="1">✅ ¡La sabía!</button><button class="esc-b gris" type="button" data-s="0">🤔 Aún no</button></div></article>`;
      enlazar();
      aula.querySelector('#esc-voltea').addEventListener('click', () => { aula.querySelector('#esc-carta').classList.add('volteada'); aula.querySelector('#esc-voltea').hidden = true; aula.querySelector('#esc-juzga').hidden = false; hablar(p.nombre + '. ' + p.que); });
      aula.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => { juicio[n] = b.dataset.s === '1' ? 1 : 0; n++; una(); }));
      const ant = aula.querySelector('#esc-ant'); if (ant) ant.addEventListener('click', () => { n--; una(); });
    }
    una();
  }
  /** v7.8: la lección se lee paso a paso con «Siguiente ▶»; no hay que contestar nada para avanzar.
   *  Al final hay una pregunta rápida OPCIONAL y el botón «Terminar lección» regresa al camino. */
  function leccion(i) {
    callar();   // al pasar a otra lección no sigue leyendo la anterior
    const l = LECCIONES[i], m = MODULOS[l.modulo], ya = prog.hechas.includes(l.id), n = l.texto.length;
    let vistos = ya ? n : 1;
    aula.innerHTML = encabezado(`${l.icono} Lección ${i + 1} de ${LECCIONES.length}`, true) + `
      <article class="esc-lec"><span class="esc-chip" style="--c:${m.color}">Módulo ${l.modulo} · ${m.letra === '★' ? '' : m.letra + ' · '}${m.titulo}</span>
        <h3>${l.titulo}</h3>${l.dib}
        <button class="esc-b gris" type="button" id="esc-oir">🔊 Escuchar</button>
        <div class="esc-puntos" aria-hidden="true">${l.texto.map(() => '<i></i>').join('')}</div>
        ${l.texto.map((t, k) => `<p data-p="${k}" ${k < vistos ? '' : 'hidden'}>${t}</p>`).join('')}
        <div id="esc-final" ${vistos >= n ? '' : 'hidden'}>
          ${l.extra ? l.extra() : ''}
          <details class="esc-opcional"><summary>🤔 Pregunta rápida (opcional, para ver si te quedó)</summary>
            <div class="esc-preg"><h4>${l.pregunta.q}</h4>
              <div class="${hayFotos(l.pregunta.o) ? 'esc-ops-foto' : ''}">${l.pregunta.o.map((o, k) => `<button type="button" class="esc-op" data-k="${k}">${opcion(o, k)}</button>`).join('')}</div>
              <p class="esc-expl" aria-live="polite"></p></div></details>
        </div>
        <div class="esc-nav"><button class="esc-b gris" type="button" data-a="${i > 0 ? 'lec:' + (i - 1) : 'mapa'}">⬅ Atrás</button>
          <button class="esc-b oro" type="button" id="esc-sigue"></button></div>
      </article>`;
    enlazar(); aula.scrollTop = 0;
    const sigue = aula.querySelector('#esc-sigue');
    const pintar = () => {
      aula.querySelectorAll('.esc-puntos i').forEach((p, k) => p.classList.toggle('on', k < vistos));
      sigue.textContent = vistos < n ? 'Siguiente ▶' : '✔ Terminar lección';
    };
    pintar();
    aula.querySelector('#esc-oir').addEventListener('click', () => hablar(l.titulo + '. ' + l.texto.slice(0, vistos).join(' ')));
    aula.querySelectorAll('[data-gira]').forEach((f) => f.addEventListener('click', () => f.classList.toggle('abierta')));
    const expl = aula.querySelector('.esc-expl');
    aula.querySelectorAll('.esc-op').forEach((b) => b.addEventListener('click', () => {
      const k = +b.dataset.k;
      if (k === l.pregunta.c) { b.classList.add('bien'); expl.innerHTML = '✅ <b style="color:#1b7a52">¡Muy bien!</b> ' + l.pregunta.por; hablar('¡Muy bien! ' + l.pregunta.por); }
      else { b.classList.remove('mal'); void b.offsetWidth; b.classList.add('mal'); expl.innerHTML = '❌ Casi. Vuelve a leer y prueba otra vez. ¡Equivocarse también enseña!'; }
    }));
    sigue.addEventListener('click', () => {
      if (vistos < n) {
        const p = aula.querySelector(`[data-p="${vistos}"]`); p.hidden = false; vistos++;
        if (vistos >= n) aula.querySelector('#esc-final').hidden = false;
        pintar(); p.scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
      }
      if (!prog.hechas.includes(l.id)) { prog.hechas.push(l.id); guardar(prog); }
      const finMod = !LECCIONES.some((x) => x.modulo === l.modulo && !prog.hechas.includes(x.id));
      if (finMod && !ya) confeti();
      mapa();
    });
  }
  function examen() {
    callar();
    let n = 0, bien = 0, espera = null;
    const resp = [];   // v7.8.2: respuesta de cada pregunta; «⬅ Pregunta anterior» la muestra para repasar
    const contar = () => resp.reduce((a, k, i) => a + (k === EXAMEN[i].c ? 1 : 0), 0);
    function pregunta() {
      clearTimeout(espera); bien = contar();
      if (n >= EXAMEN.length) return resultado();
      const p = EXAMEN[n], ya = resp[n] !== undefined;
      aula.innerHTML = encabezado(`📝 Examen · ${n + 1} de ${EXAMEN.length}`, true) + `
        <article class="esc-lec"><div class="esc-preg"><h4>${p.q}</h4>
        <div class="${hayFotos(p.o) ? 'esc-ops-foto' : ''}">${p.o.map((o, k) => `<button type="button" class="esc-op" data-k="${k}">${opcion(o, k)}</button>`).join('')}</div>
        <p class="esc-expl"></p></div><p style="opacity:1">Aciertos: <b id="esc-aciertos">${bien}</b></p>
        <div class="esc-nav">${n > 0 ? '<button class="esc-b gris" type="button" id="esc-ant">⬅ Pregunta anterior</button>' : ''}
          <button class="esc-b oro" type="button" id="esc-sig" ${ya ? '' : 'hidden'}>Siguiente ▶</button></div></article>`;
      enlazar();
      const marcar = (k) => {
        aula.querySelectorAll('.esc-op').forEach((x) => (x.disabled = true));
        const ok = k === p.c, b = aula.querySelector(`.esc-op[data-k="${k}"]`);
        if (b) b.classList.add(ok ? 'bien' : 'mal');
        if (!ok) aula.querySelector(`.esc-op[data-k="${p.c}"]`).classList.add('bien');
        aula.querySelector('.esc-expl').textContent = (ok ? '✅ ¡Correcto!' : '❌ La buena era la verde.') + (ya ? ' (ya contestada: aquí solo se repasa)' : '');
        aula.querySelector('#esc-sig').hidden = false;
      };
      if (ya) marcar(resp[n]);
      aula.querySelectorAll('.esc-op').forEach((b) => b.addEventListener('click', () => {
        if (resp[n] !== undefined) return;
        resp[n] = +b.dataset.k; bien = contar(); aula.querySelector('#esc-aciertos').textContent = bien; marcar(resp[n]);
        const aqui = aula.querySelector('#esc-sig');   // si el alumno ya salió del examen, no se repinta encima
        espera = setTimeout(() => { if (aqui.isConnected) { n++; pregunta(); } }, 1300);
      }));
      aula.querySelector('#esc-sig').addEventListener('click', () => { n++; pregunta(); });
      const ant = aula.querySelector('#esc-ant'); if (ant) ant.addEventListener('click', () => { n--; pregunta(); });
    }
    function resultado() {
      const paso = bien >= APROBAR_EXAMEN;
      if (paso) { prog.aprobado = true; guardar(prog); confeti(); }
      aula.innerHTML = encabezado('Resultado', true) + `<article class="esc-lec" style="text-align:center">
        <div style="font-size:110px">${paso ? '🏆' : '💪'}</div>
        <h3>${paso ? '¡Aprobaste! Ya eres aprendiz de mecánico' : '¡Casi lo logras!'}</h3>
        <p style="opacity:1;font-size:30px">Sacaste <b>${bien} de ${EXAMEN.length}</b> · Calificación: <b>${Math.round(bien / EXAMEN.length * 100) / 10}</b> / 10</p>
        <p style="opacity:1">${paso ? 'Siguiente paso: las 5 Misiones STEAM. Al terminarlas se abre el carro completo y podrás manejarlo. La escuela siempre estará abajo a la izquierda para repasar.' : `Necesitas ${APROBAR_EXAMEN}. Repasa las lecciones y vuelve a intentarlo.`}</p>
        <div class="esc-nav" style="justify-content:center">
          ${paso ? '<button class="esc-b oro" type="button" id="esc-fin">¡Ir al carro! 🚗</button>' : '<button class="esc-b" type="button" data-a="examen">Intentar otra vez 🔁</button><button class="esc-b gris" type="button" data-a="mapa">Repasar lecciones</button>'}
        </div></article>`;
      enlazar();
      const fin = aula.querySelector('#esc-fin');
      if (fin) fin.addEventListener('click', () => {
        cerrarAula(); desbloquear();
        mecanicoDice(['¡Felicidades, aprendiz! 🎉 Aprobaste la escuela.',
          'Siguiente paso: las 5 Misiones STEAM, en orden S·T·E·A·M. Usa el botón dorado 🏆 de abajo. Mientras, mira el Camaro con las cámaras de la barra.',
          'Cuando termines las misiones se abre el carro completo: lo podrás manejar, verlo en primera persona y desarmarlo.',
          'Si olvidas una pieza, en 🏫 Escuela está la 📒 Libreta del mecánico con todas las fotos. ¡A trabajar!']);
      });
    }
    pregunta();
  }

  // ---------------------------------------------------------------- arranque
  function iniciar() {
    if (document.getElementById('esc-btn')) return;
    const st = document.createElement('style'); st.id = 'esc-css'; st.textContent = css; document.head.appendChild(st);
    montarBoton();
    if (prog.aprobado) return; // ya aprobó: el simulador queda libre, la escuela sigue disponible
    bloquear();
    // pequeña pausa para que se vea el carro antes de que entre el mecánico
    setTimeout(() => mecanicoDice([
      '¡Hola! Soy Don Tuercas, el mecánico de este taller. 👋',
      'Este es un Chevrolet Camaro. Aquí lo vas a armar, desarmar y manejar… ¡y aprenderás STEAM con él!',
      'STEAM es Ciencia, Tecnología, Ingeniería, Arte y Matemáticas. No te preocupes: empezamos desde cero.',
      'La escuela es un camino de 6 módulos, en orden: bienvenida, Ciencia, Tecnología, Ingeniería, Arte y Matemáticas. Solo lees y le das Siguiente.',
      'Primero ve a la ESCUELA. Toca el botón amarillo 🏫 de abajo. Cuando pases el examen, el taller se abre para ti.'
    ], () => { btn.classList.add('esc-late'); }), 1200);
  }

  function cuandoListo() {
    const ov = document.getElementById('intro-overlay');
    if (ov && !ov.classList.contains('intro-saliendo')) window.addEventListener('introFinished', iniciar, { once: true });
    else iniciar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cuandoListo);
  else cuandoListo();
  // por si la intro nunca dispara el evento (error o se quitó), arranca igual a los 15 s
  setTimeout(iniciar, 15000);
  window.abrirEscuela = () => { if (!document.getElementById('esc-btn')) iniciar(); abrirAula(); };
  // v7.7: puente con el modo Construir (taller_juego.mjs): ficha con foto de la pieza que toca y acceso directo a la libreta
  window.escuelaFicha = (id) => (PZ[id] ? { ...PZ[id], foto: FOTO(id) } : null);
  window.abrirLibreta = (id) => {
    if (!document.getElementById('esc-btn')) iniciar(); abrirAula(); libreta();
    const q = aula && aula.querySelector('#esc-buscar'); if (q && id && PZ[id]) { q.value = PZ[id].nombre; q.dispatchEvent(new Event('input')); }
  };
})();
