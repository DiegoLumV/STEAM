/* STEAM · vitrina del Carro Solar (simulador de otro equipo, compilado aparte; ver LEEME-STEAM.txt).
   Este simulador todavía no está conectado al guardado de STEAM: su propio servidor de demostración no existe aquí.
   Para que entre limpio en su modo «sin servidor» (el que trae de fábrica: se usa sin cuenta y avisa que no guarda en la
   plataforma), las llamadas a SU API (./api/…, relativas a esta carpeta) fallan como «sin conexión» en lugar de pedir
   páginas que no existen. No toca ninguna otra petición. */
(function () {
  var base = new URL('./api/', location.href).href;
  var original = window.fetch && window.fetch.bind(window);
  if (!original) return;
  window.fetch = function (recurso, opciones) {
    var url = '';
    try { url = new URL(typeof recurso === 'string' ? recurso : (recurso && recurso.url) || '', location.href).href; } catch (e) { /* url rara: se deja pasar */ }
    if (url && url.indexOf(base) === 0) return Promise.reject(new TypeError('Vitrina STEAM: el Carro Solar funciona sin servidor'));
    return original(recurso, opciones);
  };
})();
