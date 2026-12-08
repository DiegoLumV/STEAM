// Comparación de textos tolerante a acentos y a errores de escritura, para los buscadores de los paneles.
// La usan los dos buscadores: scripts/panel-buscador.js (Panel Administrativo) y scripts/alumno-buscador.js.
// Funciones puras: no tocan la página.

// Minúsculas y sin acentos: "Estadísticas" y "estadisticas" son lo mismo.
export const normalizar = (texto) => (texto ?? '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Distancia entre dos palabras: cuántas letras hay que cambiar, quitar, poner o intercambiar (Damerau-Levenshtein).
// Se corta en cuanto supera "maximo" para que sea rápida.
export function distancia(a, b, maximo) {
  if (Math.abs(a.length - b.length) > maximo) return maximo + 1;
  let anterior2 = null;
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const actual = [i];
    let menorDeLaFila = i;
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      let valor = Math.min(anterior[j] + 1, actual[j - 1] + 1, anterior[j - 1] + costo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) valor = Math.min(valor, anterior2[j - 2] + 1);
      actual[j] = valor;
      if (valor < menorDeLaFila) menorDeLaFila = valor;
    }
    if (menorDeLaFila > maximo) return maximo + 1;
    anterior2 = anterior;
    anterior = actual;
  }
  return anterior[b.length];
}

// Cuántos errores se perdonan según el largo de la palabra escrita.
const erroresPermitidos = (largo) => (largo <= 3 ? 0 : largo <= 5 ? 1 : largo <= 9 ? 2 : 3);

// Puntúa qué tan bien coincide la búsqueda (ya normalizada) con un texto (ya normalizado). Devuelve null si no coincide.
export function puntuar(consulta, texto) {
  if (!consulta || !texto) return null;
  const posicion = texto.indexOf(consulta);
  if (posicion === 0) return { puntos: 100, aproximado: false };
  if (posicion > 0) return { puntos: /[\s@._:-]/.test(texto[posicion - 1]) ? 90 : 75, aproximado: false };
  // Palabra por palabra: cada palabra buscada debe parecerse a alguna palabra del texto.
  const buscadas = consulta.split(/\s+/).filter(Boolean);
  const delTexto = texto.split(/[\s@._/:·-]+/).filter(Boolean);
  let total = 0;
  for (const buscada of buscadas) {
    let mejor = 0;
    for (const palabra of delTexto) {
      if (palabra.startsWith(buscada)) { mejor = Math.max(mejor, 70); continue; }
      const permitidos = erroresPermitidos(buscada.length);
      if (!permitidos) continue;
      // Se compara con la palabra completa y con su inicio (por si aún no se termina de escribir).
      for (const candidata of [palabra, palabra.slice(0, buscada.length), palabra.slice(0, buscada.length + 1)]) {
        const d = distancia(buscada, candidata, permitidos);
        if (d <= permitidos) mejor = Math.max(mejor, 60 - d * 12);
      }
    }
    if (!mejor) return null;
    total += mejor;
  }
  return { puntos: total / buscadas.length, aproximado: true };
}
