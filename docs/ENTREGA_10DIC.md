# Entrega STEAM — 10 de diciembre de 2026

## Qué se entrega

- Simulador 3D de construcción de viviendas: F0, F1, F2.1–F2.4d, F3,
  F4a–F4d, F5, D4, F6a.
- Plataforma completa: login (email + Google), roles (alumno, maestro,
  admin), dashboards, evaluación.
- Documentación de cada fase en docs/.
- Correcciones de testers (28 nov – 2 dic).

## Cómo arrancar

1. Copiar .env.example a .env y rellenar:
   - GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (Google Cloud Console)
   - DB_HOST, DB_PORT, DB_NAME=ProyectoUPV, DB_USER, DB_PASSWORD
   - JWT_SECRET (node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
   - ADMIN_EMAIL, ADMIN_PASSWORD (mínimo 12 caracteres), ADMIN_NOMBRE
2. Restaurar la BD: psql -U postgres -d ProyectoUPV -f proyectoUPV.sql
3. npm install
4. node server/seed.js
5. npm run dev:full
6. Abrir http://localhost:3000

## Fases cerradas

| Fase | Qué entrega | Documento |
|---|---|---|
| F0 | Base documental (403 constantes, 22 tests) | F0_cierre.md |
| F1 | Cámara libre + colisión + Rayos X | F1_cierre.md |
| F2.2 | Avisos de colocación | F2.2_cierre.md |
| F2.3 | Criterio único de apoyo (60% contacto) | F2.3_cierre.md |
| F2.4a | Nacimiento correcto en losa | F2.4a_cierre.md |
| F2.4b | buscarApoyo refinado | F2.4b_cierre.md |
| F2.4c | "Apoyar" con animación | F2.4c_cierre.md |
| F2.4d | "Desapoyar" con deshacer | F2.4d_cierre.md |
| F3 | Excavación con tipo de suelo | F3_cierre.md |
| F4a | Editor 2D del plano | F4a_cierre.md |
| F4b | Habitaciones con nombre | F4b_cierre.md |
| F4c | Vanos (puertas y ventanas) | F4c_cierre.md |
| F4d | Materialización 3D | F4d_cierre.md |
| F5 | Replanteo (estacas, ejes, escuadras) | F5_cierre.md |
| D4 | Limpieza código tormenta | D4_cierre.md |
| F6a | Zanjas de cimentación | F6a_cierre.md |

## Correcciones recientes (28 nov – 2 dic)

- Duplicar: aviso explicativo para paredes con vanos y lámpara.
- Tipografía: títulos de módulo en Inter 600.
- Flecha tutorial: SVG 48×64 con rebote.
- Módulos teóricos: 3 reportes corregidos.
- Montón de tierra: visible al abrir/cerrar panel.
- 4 bugs de UI: botón Plano, "Te faltan 0", Calcular Área, lupa.
- Texto del objetivo: badge flotante.
- Limpieza final: btnStorm → btnConcreto, tutorial paso 2, Crear Concreto.
- Guardián de hashes actualizado (concreto.test.js).

## Reporte de testers · cambios del 8 de diciembre

| Bug | Qué se hizo | Prueba | Archivos |
|---|---|---|---|
| 2 | Panel superior del objetivo: el texto ya no queda apretado contra los bordes (más aire y centrado) | `tests/bloqueA_visual.spec.js` | `src/Css/casa.css` |
| 13 | Mapa de lecciones: el número del círculo se lee en completada, en curso y bloqueada (más contraste) | `tests/bloqueA_visual.spec.js` | `src/Css/steam-theme.css` |
| 23 | «Topografía: Planos e inclinaciones» sin espacio antes de los dos puntos | `tests/bloqueA_visual.spec.js` | `src/learn.html` |
| 24 | Aviso «Lección N desbloqueada» con un solo candado (antes salían dos) | `tests/bloqueA_visual.spec.js` | `src/learn.html` |
| 28 | Una metadescripción por página, distintas entre sí | `tests/bloqueB_seo.test.js`, `tests/bloqueB_seo.spec.js` | `src/index.html`, `src/proyectos.html`, `src/sandbox.html`, `src/learn.html` |
| 29 | Un título por página, todos distintos | `tests/bloqueB_seo.test.js` | las 9 páginas de `src/` |
| 30 | `canonical` en las páginas públicas y `noindex` en los paneles privados | `tests/bloqueB_seo.test.js` | `src/*.html` |
| 68 | `robots.txt` y `sitemap.xml` reales | `tests/bloqueB_seo.spec.js` | `src/public/robots.txt`, `src/public/sitemap.xml` |
| 31 | Build minificado, también el JS y CSS en línea de cada página | `tests/bloqueC_build.test.js`, `tests/bloqueC_build.spec.js` | `vite.config.js` |
| 3 | «Referencias y fuentes» al final de las 36 lecciones | `tests/bloqueC_referencias.spec.js` | `src/learn.html`, `src/Css/steam-theme.css` |
| 7 | El registro pide edad, género y carrera (opcionales) y los guarda | `tests/bloqueC_registro.test.js`, `tests/bloqueC_registro.spec.js` | `server/routes/auth.js`, `src/index.html`, `src/scripts/autenticacion.js`, `src/Css/styles.css` |
| 12 | Pestaña «Ajustes» en el panel del alumno (y enlace desde learn, calificaciones y foro) | `tests/bloqueC_ajustes.test.js`, `tests/bloqueC_ajustes.spec.js` | `src/alumno.html`, `src/scripts/alumno.js`, `src/learn.html`, `src/mis-calificaciones.html`, `src/cuestionario.html` |

Además, a petición:

- **Configuración editable (alumno):** nombre, edad, género, carrera, consentimiento de compartir datos y cambio de contraseña (pide la actual; 5 intentos fallidos bloquean 15 min). Servidor: `PUT /api/auth/me` y `PUT /api/auth/password` en `server/routes/auth.js`.
- **Foro de preguntas** (`src/cuestionario.html`, `server/routes/cuestionario.js`; sin tablas ni columnas nuevas): límites de texto (título 200, contexto 2000, respuesta 1000), contadores, sin doble envío, errores dentro de la página en vez de `alert()`, editar y borrar lo propio (con confirmación), maestro y admin pueden borrar lo ajeno (su rol se lee de la base, no del token), ids inválidos → 400 / inexistentes → 404 en lugar de 500, la lista trae las 100 más recientes y dice el total, y si falla la comprobación de la entrega ya no se echa al usuario del foro. Enlace «Foro de preguntas» en los menús de `maestro.html` y `PanelAdministrativo.html`. Pruebas: `tests/bloqueC_foro.test.js` (servidor) y `tests/bloqueC_foro.spec.js` (navegador).
- **Prueba existente ajustada:** `tests/lecciones.spec.js` (L3) suponía que la lección 1 se recorría con 4 giros de rueda hacia arriba; con «Referencias y fuentes» la lección es más larga, así que ahora gira las vueltas que haga falta según su altura. La intención de la prueba no cambia.

## Limitaciones conocidas

- Paredes con vanos no se duplican (aviso explicativo).
- Lámpara no se duplica (aviso explicativo).
- Badge del objetivo no verificado por debajo de 700 px.
- Tutorial: por debajo de ~906 px el botón "Construir Paredes" no se ve
  completo (diseño de barra, no del tutorial).
- DB_PASSWORD vacía funciona en desarrollo porque PostgreSQL local no pide
  contraseña. En despliegue sí debe tener valor.
- Google login requiere .env configurado (no verificado en esta entrega).
- `sitemap.xml` lista solo la portada: el resto de páginas pide sesión o es un simulador. `robots.txt` no nombra los paneles privados a propósito (nombrarlos los anunciaría); esas páginas llevan `noindex`.
- Las «Referencias y fuentes» son citas en texto (autor, obra, año), sin enlaces.
- `PUT /api/auth/me` y `PUT /api/auth/password` aceptan cualquier rol autenticado; la pantalla de Ajustes solo existe para el alumno.
- El límite de intentos de contraseña y la guarda de doble envío del foro viven en la memoria del servidor: se reinician si se reinicia el servidor.
- Foro: no se marca la respuesta «solución» ni se muestra «(editado)» (haría falta una columna nueva). La lista muestra las 100 preguntas más recientes.
- F6b–F14 no iniciadas (roadmap abajo).

## Roadmap pendiente

- F6b: acero y cimbra
- F6c: concreto
- F6d: cadena de desplante
- F7: muros reales con ladrillos (thinInstances)
- F8: instalaciones
- F9: losa
- F10: cubierta completa (ya hay cubierta simple con cubierta_lite.js)
- F11: acabados
- F12: carpintería detallada
- F13: pruebas de instalaciones
- F14: fibra vegetal

## Verificación

Fecha de verificación: 8 de diciembre de 2026 (cambios del reporte de testers, Foro y Ajustes). La verificación anterior es del 7 de diciembre (537 Node, 535 Playwright en 35 suites).

| Pruebas | Comando | Resultado |
|---|---|---|
| Node | `node --test tests/*.test.js` | 600 pruebas: 593 pasan, 5 fallan por entorno (ver abajo), 2 omitidas |
| Playwright | `npx playwright test tests/ --timeout=180000` | 616/616 en 42 suites |

- Los 5 fallos de Node son de entorno, no del código: 4 de `tests/google_registro.test.js` (necesitan PostgreSQL en el puerto 5432 con su base y sus variables de conexión) y `tests/techos.test.js`, que solo funciona si se lanza desde la raíz del proyecto. Por separado pasan: `techos` 6/6 y `google_registro` 4 (la quinta se omite). `evaluaciones_pg` pasó completa con la base temporal.
- Las 2 omitidas: una necesita `ADMIN_EMAIL` definido en `.env` (`google_registro`) y otra `STEAM_TEST_BUILD=1` para compilar con `vite build` (lento).
- Playwright: regresión completa del 8 de diciembre, suite por suite con un solo servidor, con renderizado por software (sin GPU). `12_concreto_libre` (C-F) se agotó una vez a los 120 s predeterminados y pasó 10/10 con el límite de 180 s; `lecciones` (L3) pasó 5/5 tras el ajuste descrito arriba.
- El guardián de hashes de `tests/concreto.test.js` se actualizó con los dos cambios aprobados: `concretoFinalizar` (Día 5, `btnStorm` → `btnConcreto`) y `openProgramar` (Día 2, «Te faltan 0 pared(es)»).
- Limitaciones conocidas: ver `docs/LIMITACIONES.md`.

## Estado de bugs reportados por testers

De los ~45 bugs reportados por testers, se resolvieron ~32 (los 8
críticos de seguridad y los funcionales prioritarios). Los ~13
restantes son cosméticos o de contenido, documentados en
`docs/LIMITACIONES.md`, y se priorizan post-entrega.
