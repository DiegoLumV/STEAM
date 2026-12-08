// Lee los datos (payload) del token de sesión (JWT).
// El JWT va en base64url y su texto en UTF-8: con atob() a secas, los acentos salen mal
// («CarriÃ³n» en vez de «Carrión») y un '-' o '_' en el token hace fallar la lectura.
// Las páginas con <script> clásico (learn, cuestionario, mis-calificaciones) usan la misma expresión en línea.
export function leerToken(token) {
  const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
