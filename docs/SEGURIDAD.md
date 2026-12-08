# Seguridad de la plataforma — correcciones del reporte de testers (2 dic 2026)

Alcance: **solo la plataforma** (login, paneles, learn, mis-calificaciones, foro, API). El simulador (F0–F6a) no se tocó.
Cada corrección tiene su prueba, escrita primero y vista fallar antes de corregir.

| Fix | Qué pasaba | Qué hace ahora | Archivos | Prueba |
|---|---|---|---|---|
| 1 · XSS | Nombres y textos entraban a `innerHTML` sin escapar (`<img onerror>` se ejecutaba). | `escaparHtml()` común (`src/public/seguridad.js`) en todos los `innerHTML` de alumno, learn, maestro, panel admin, mis-calificaciones y foro. El nombre en `onclick` de «Desasignar» pasa por `data-nombre`. | `src/public/seguridad.js`, `src/scripts/{alumno,maestro,administracion}.js`, `src/{learn,mis-calificaciones,cuestionario}.html` | `tests/seguridad_front.spec.js` (S1-a…g), `tests/seguridad_cliente.test.js` |
| 2 · Rol en el navegador | Las páginas decidían el rol decodificando el JWT (sin verificar firma). | Maestro y panel admin ocultan la página, preguntan a `/api/auth/me` y solo se muestran si el **rol del servidor** está permitido; si no, van al inicio. | `src/public/seguridad.js` (`data-roles`), `src/maestro.html`, `src/PanelAdministrativo.html` | `seguridad_front.spec.js` (S2) |
| 3 · Validación solo en el HTML | El servidor aceptaba contraseñas de 6 y no respetaba el rol del registro. | `POST /api/auth/register`: contraseña ≥ 8 (texto), rol `alumno` (por defecto) o `maestro`; `admin` → 403; otro valor → 400; el token y la respuesta llevan `rol_nombre`. Formularios piden 8. | `server/routes/auth.js`, `src/index.html`, `src/PanelAdministrativo.html` | `tests/seguridad_servidor.test.js` (FIX 3), `seguridad_front.spec.js` (S3) |
| 4 · `?alumno_id=` | Cualquier usuario podía pedir la casa de otro (el servidor la ignoraba en silencio o, para maestro/admin, no comprobaba nada). | `GET /api/guardado` y `/guardado/meta`: otro `alumno_id` solo si es **admin** o **maestro con ese alumno en su curso**; si no, 403. El rol se lee de la base, no del JWT. Id inválido → 400. | `server/routes/guardado.js`, `tests/http_guardado.test.js` (contrato actualizado) | `seguridad_servidor.test.js` (FIX 4) |
| 5 · Cabeceras | Sin CSP, `X-Frame-Options` ni `nosniff`; `/api/health` devolvía hora de la base y mensajes de error. | Middleware en `server/index.js`: CSP `default-src 'self'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`; sin `X-Powered-By`; 404 y errores en JSON genérico (sin «Cannot GET /» ni stack); `/api/health` → `{status:'ok'}` (503 `{status:'error'}`). `vite preview` sirve la CSP completa de páginas. | `server/seguridad.js`, `server/index.js`, `vite.config.js` | `tests/seguridad_cabeceras.test.js` |
| 6 · Mapas | — | `build.sourcemap = false` explícito. (Por defecto Vite ya no los generaba; ahora no depende del valor por defecto.) | `vite.config.js` | `seguridad_cabeceras.test.js` (`STEAM_TEST_BUILD=1` compila y busca `.map`) |
| 7 · Sesión vencida | Con token vencido las tarjetas se quedaban en «Cargando…». | Interceptor global de `fetch`: un 401 de la API borra `token/user/rol` y lleva al inicio (tras 1,5 s con aviso). Tarjetas Examen, Calificaciones y Foro, lista de calificaciones y del foro dicen «Sesión vencida, vuelve a iniciar». Los 401 de login/registro/Google no cuentan. | `src/public/seguridad.js`, `src/scripts/alumno.js`, `src/mis-calificaciones.html`, `src/cuestionario.html` | `seguridad_front.spec.js` (S7), `seguridad_cliente.test.js` |
| 8 · Progreso falso | `PUT /api/progreso-modulos` guardaba lo que mandara el cliente. | El servidor fusiona con el avance registrado: nunca quita, **una lección nueva por módulo y petición**, y la nueva debe ser la 1.ª o tener la anterior ya guardada. Si no, 400 con el avance real y `learn.html` se resincroniza. Forma validada (6 módulos × 6 lecciones). | `server/routes/progreso.js`, `src/learn.html` | `seguridad_servidor.test.js` (FIX 8), `seguridad_front.spec.js` (S8) |

## Cómo correr las pruebas
```
# Sin base de datos (unitarias + navegador)
node --test tests/seguridad_cliente.test.js tests/seguridad_cabeceras.test.js
npx playwright test tests/seguridad_front.spec.js

# Con PostgreSQL temporal (servidor real: registro, ?alumno_id, progreso, cabeceras de GET /)
cd <directorio sin .env>
STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test <proyecto>/tests/seguridad_servidor.test.js <proyecto>/tests/seguridad_cabeceras.test.js <proyecto>/tests/http_guardado.test.js

# Compilación sin .map
STEAM_TEST_BUILD=1 node --test tests/seguridad_cabeceras.test.js
```

## nginx (producción)
El repositorio no incluye configuración de nginx. Si el `dist/` se sirve con nginx, repetir allí las cabeceras (los valores salen de `server/seguridad.js`, `CSP_PAGINAS`) y ocultar la versión:
```nginx
server_tokens off;                                  # en http { } — oculta la versión de nginx
charset utf-8;                                      # Content-Type de las páginas con «; charset=utf-8» (nombres con acentos)
add_header X-Frame-Options "DENY" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' blob: data: https://accounts.google.com; frame-src https://accounts.google.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
location /api/ { proxy_pass http://127.0.0.1:3001; proxy_hide_header X-Powered-By; }   # el API tampoco anuncia «Express» (server/index.js ya hace app.disable('x-powered-by'))
```
Comprobado con `vite preview` sobre el build: 0 violaciones de CSP en índice, proyectos, alumno, learn, maestro, panel admin, mis-calificaciones, foro y el simulador (WebGL activo).

## Bloque 5 (4 dic 2026)
- **Bug 32** · `DELETE /api/admin/users/:id` (en `server/routes/admin.js`): un administrador que intenta borrarse a sí mismo recibe **403 «No puedes eliminarte a ti mismo»**; un id que no sea un entero positivo escrito solo con dígitos → 400.
- **Bugs 33 y 34** · `src/scripts/maestro.js`: el nombre del alumno en el `<select>` de «Asignar alumno» y los datos del feed de actividad se escapan con `escaparHtml()`.
- **Bug 39** · `server/index.js` hace `app.disable('x-powered-by')` antes de montar cualquier middleware; en nginx, `server_tokens off;` (arriba).
- **Bug 40** · `/api/health` responde solo `{"status":"ok"}` (sin `db_time` ni versiones) y sin autenticación; si la base falla, `503 {"status":"error"}`.

## Límites conocidos (no resueltos aquí)
- **La CSP no frena un XSS por sí sola**: las páginas usan `<script>` y `onclick=""` en línea, así que necesita `'unsafe-inline'`. La defensa real es `escaparHtml()`; cualquier `innerHTML` nuevo con datos de usuario debe usarla.
- **Registro público como maestro**: es lo que pidió el reporte. Un maestro solo ve a los alumnos inscritos en sus cursos (fix 4), pero cualquiera puede crearse una cuenta de maestro.
- **El servidor no puede saber si una lección se leyó**: impide saltos y avances masivos en una petición, pero un script puede completar las lecciones una por una. Para impedirlo haría falta una evaluación por lección o un tiempo mínimo.
- **Progreso ya guardado** antes de este cambio (p. ej. progreso falso de pruebas) no se corrige solo; se puede limpiar por SQL en `avance_rutas.detalle_avance`.
- El simulador (`sandbox.html`) **no** carga `seguridad.js` (no se toca F0–F6a): su manejo de sesión vencida sigue como antes.
- Pendientes del reporte fuera de estos 8 puntos: acentos mal codificados, accesibilidad, límite de intentos de login (rate limiting), token en cookie `HttpOnly`, confirmación al cambiar rol, token del `sendBeacon` en el cuerpo, límites del foro.
- `/api/health` ya no devuelve `db_time`; si algún monitor lo usaba, debe leer solo `status`.
