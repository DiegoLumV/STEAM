// Iconos del sistema (sustituyen a los emojis). Los dibujos están en Css/iconos.css;
// aquí solo se arma el marcado para insertarlo con innerHTML. Ejemplo: icono('candado') + ' Bloqueado'.
export function icono(nombre, clase = '') {
  return `<i class="ic ic-${nombre}${clase ? ' ' + clase : ''}" aria-hidden="true"></i>`;
}
