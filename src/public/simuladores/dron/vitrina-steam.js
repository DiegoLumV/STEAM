/* STEAM · vitrina del Simulador de Drones.
   El original guarda el progreso en su propio servidor (/api/progress, /api/events, /api/flight-log).
   Dentro de STEAM esas rutas son de otra API, así que aquí se cortan y el simulador
   usa solo su copia en este navegador (localStorage), que ya trae como respaldo. */
(function () {
  var original = window.fetch;
  if (!original) return;
  var bloqueadas = /^\/api\/(progress|events|flight-log)(\?|$)/;
  window.fetch = function (entrada, opciones) {
    try {
      var url = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || '';
      var ruta = new URL(url, location.href);
      if (ruta.origin === location.origin && bloqueadas.test(ruta.pathname + ruta.search)) {
        return Promise.reject(new TypeError('Vitrina STEAM: sin servidor propio'));
      }
    } catch (_) { /* si no se puede leer la URL, se deja pasar */ }
    return original.apply(this, arguments);
  };
})();
