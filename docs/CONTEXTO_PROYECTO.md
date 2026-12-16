# CONTEXTO DEL PROYECTO · STEAM · Constructor de Casa

> **Para Claude (y cualquier programador nuevo).** Este es el mapa completo del proyecto, levantado leyendo el código el **2026-11-28** (rama `Angel`, último commit `a8166a3`).
> Úsalo como punto de partida en cada chat; **antes de afirmar un detalle concreto, verifícalo en el código** (las líneas citadas pueden moverse).
> Las reglas de trabajo obligatorias están en [`CLAUDE.md`](../CLAUDE.md) y mandan sobre este documento.
> El subagente [`.claude/agents/steam-contexto.md`](../.claude/agents/steam-contexto.md) usa este archivo como base.

---

## Índice

1. [Qué es](#1-qué-es)
2. [Cómo se instala y arranca](#2-cómo-se-instala-y-arranca)
3. [Arquitectura](#3-arquitectura)
4. [Mapa de archivos](#4-mapa-de-archivos)
5. [Flujo por rol](#5-flujo-por-rol)
6. [API (endpoints)](#6-api-endpoints)
7. [Base de datos](#7-base-de-datos)
8. [Guardado (formato v2)](#8-guardado-formato-v2)
9. [Telemetría y evaluación STEAM](#9-telemetría-y-evaluación-steam)
10. [El simulador (`casa.js`)](#10-el-simulador-casajs)
11. [Módulos puros](#11-módulos-puros)
12. [Historial de fases (dos numeraciones)](#12-historial-de-fases-dos-numeraciones)
13. [Pruebas](#13-pruebas)
14. [Convenciones del código](#14-convenciones-del-código)
15. [Problemas conocidos y deuda técnica](#15-problemas-conocidos-y-deuda-técnica)
16. [Pendiente / hoja de ruta](#16-pendiente--hoja-de-ruta)
17. [Discrepancias entre documentos](#17-discrepancias-entre-documentos)
18. [Cómo mantener este documento](#18-cómo-mantener-este-documento)

---

## 1. Qué es

- **Simulador 3D educativo de construcción de viviendas** dentro de una plataforma web STEAM (Science, Technology, Engineering, Arts, Mathematics).
- **Stack:** Vite 5 + Babylon.js 9 (ES modules, sin CDN, 100 % offline) en el front; Express 4 + PostgreSQL (`pg`) + JWT (`jsonwebtoken`) + bcrypt + Google OAuth (`google-auth-library`, `googleapis`) en el back; Chart.js para gráficas; Playwright para pruebas e2e.
- **Visión** ([`INFORME_ARQUITECTURA_Y_PROPOSITO_STEAM.md`](../INFORME_ARQUITECTURA_Y_PROPOSITO_STEAM.md)): framework de aprendizaje y evaluación STEAM basado en telemetría. «Constructor de Casa» es el **proyecto semilla** (implementación de referencia) del que saldrá un catálogo de 10–30 simuladores hechos por ~20 programadores. Contrato para esos equipos: [`GUIA_PROYECTOS_STEAM.md`](../GUIA_PROYECTOS_STEAM.md).
- **Orientación pedagógica actual (CLAUDE.md): construcción libre.** El alumno decide; no se imponen dimensiones, materiales ni una única solución. Las validaciones solo cubren datos inválidos o errores técnicos; los criterios educativos son opcionales y solo bloquean la entrega si el docente lo activa. Matemáticas y concreto deben convertirse en actividades opcionales.
  - **Ojo:** el código todavía conserva el **«modo heredado» por fases** (ver §10.3) con ejercicios de respuesta fija. Convive con el «modo libre» (`?libre=1`). Cualquier cambio que toque eso necesita aprobación.
- Base documental de las constantes técnicas (cada valor lleva fuente y página): Manual de Materiales de Construcción (Jaramillo), Manual para Construcción de Viviendas en Fibra Vegetal (Betancourt y Montejo, 2017), Chirinos Garate (control de proyectos), Zamarripa Medina 2012 (topografía), NSR-10 Título E (cimentación), Yepes 2020 y Calavera (apoyo).

---

## 2. Cómo se instala y arranca

Fuente: [`Notas.md`](../Notas.md).

1. **PostgreSQL** (18 recomendado) + pgAdmin4. Base vacía `ProyectoUPV`.
2. Restaurar [`proyectoUPV.sql`](../proyectoUPV.sql) — es **formato custom**: `pg_restore -U postgres -d ProyectoUPV proyectoUPV.sql` (o Restore en pgAdmin). Trae roles, usuarios y tablas académicas.
3. `.env` en la raíz (plantilla: [`.env.example`](../.env.example)): `DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, JWT_SECRET, PORT=3001, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI=postmessage`. **Nunca** se sube (`.gitignore`). No leer ni copiar su contenido.
4. `npm install`
5. `npm run seed` → roles (`admin`, `maestro`, `alumno`) + el administrador definido en `.env` (`ADMIN_EMAIL`, `ADMIN_PASSWORD` de 12+ caracteres, `ADMIN_NOMBRE` opcional); sin esas variables el seed se detiene con un mensaje claro
6. `node server/migrar.js` → aplica las migraciones (también corren solas en cada arranque).
7. `node server/steam_seed.js` → catálogo STEAM (5 dimensiones, 20 habilidades, 8 actividades críticas, pesos). Idempotente (`ON CONFLICT DO NOTHING`); revisar que imprima «Seed STEAM completado».
8. `npm run dev:full` → Vite en **http://localhost:3000** (abre navegador) + API en **http://localhost:3001**. Vite hace proxy de `/api` → `127.0.0.1:3001` ([`vite.config.js`](../vite.config.js)).

- `npm run dev` (solo front), `npm run server` (solo API), `npm run build` (a `dist/`, 9 entradas HTML; Babylon en chunk aparte).
- El servidor **no arranca** si una migración falla ([`server/index.js`](../server/index.js)).
- ⚠️ **No ejecutar** `server/steam_tables.sql` sobre una BD con datos: tiene `DROP TABLE … CASCADE`. Los SQL antiguos (`steam_tables.sql`, `steam_proyectos_patch.sql`, `database/DBProyectoSTEAM.sql`, `guardados.sql`) no forman parte de la instalación normal.

---

## 3. Arquitectura

```
Navegador ──► Vite :3000 (root = src/, 9 páginas HTML, módulos ES)
                │  fetch('/api/...')  Authorization: Bearer <token de localStorage>
                ▼
           proxy /api ──► Express :3001 (server/index.js)
                             ├─ migraciones al arrancar (server/migraciones.js)
                             ├─ middleware verifyToken / requireRole (server/middleware/auth.js)
                             └─ rutas server/routes/*.js ──► PostgreSQL «ProyectoUPV» (server/db.js, pool de 10)
```

- Sesión en el cliente: `localStorage.token` (JWT 24 h) y `localStorage.user` (JSON). Sin cookies.
- CORS solo para `localhost:3000` / `127.0.0.1:3000`.
- `express.json()` con el límite por defecto (**100 KB** por petición) → de ahí la salvaguarda de 90 KB del guardado en F4d.

---

## 4. Mapa de archivos

### 4.1 Páginas (`src/`, entradas de `vite.config.js`)

| Página | Script / CSS | Qué hace |
|---|---|---|
| `index.html` | `scripts/autenticacion.js`, `scripts/inicio-animaciones.js` · `Css/styles.css`, `Css/inicio.css` | Portada + modales de login/registro + «Continuar con Google» (GIS, code flow). Redirige por rol: admin → `PanelAdministrativo.html`, maestro → `maestro.html`, resto → `alumno.html`. *(Hay cambios sin commit de rediseño animado de la portada.)* |
| `proyectos.html` | `scripts/proyectos.js` · `Css/proyectos.css` | Catálogo de proyectos activos con estado del alumno (sin iniciar / en curso / entregado) y botón «retomar». |
| `learn.html` | script en línea · `styles.css`, `steam-theme.css` | Ruta teórica: 6 módulos (`intro`, `math`, `science`, `engineering`, `tech`, `arts`) con lecciones y pasos; progreso en `/api/progreso-modulos`; botón de examen → `sandbox.html?proyecto=ID`; el Cuestionario se desbloquea tras entregar la casa. |
| `sandbox.html` | `scripts/casa.js` · `Css/casa.css` | **El simulador 3D.** |
| `alumno.html` | `scripts/alumno.js` · `dashboard-classroom.css` | Dashboard del alumno (proyectos, objetivos, actividad, calificaciones). |
| `maestro.html` | `scripts/maestro.js` | Panel del maestro: cursos, inscribir/desinscribir alumnos, entregas, calificar 0–100, abrir la casa del alumno (`sandbox.html?proyecto=ID&alumno=ID`), gráficas. |
| `mis-calificaciones.html` | script en línea | Calificaciones del alumno. |
| `cuestionario.html` | script en línea | Tablero de preguntas/respuestas tipo Classroom (requiere entrega). |
| `PanelAdministrativo.html` | `scripts/administracion.js` · `PanelAdministrativo.css` | Admin: usuarios, roles, alta de usuarios, proyectos (alta/edición/activar), actividad, reporte, estadísticas (Chart.js). |

### 4.2 Scripts del simulador y compartidos (`src/scripts/`)

| Archivo | Líneas | Tipo | Rol |
|---|---|---|---|
| `casa.js` | ~7 970 | UI + Babylon | Escena, piezas, modales, excavación, plano 2D, materialización, replanteo, zanjas, guardado. **No se reescribe: se adelgaza extrayendo un módulo a la vez.** |
| `calculos.js` | ~1 030 | puro | Cálculos (techos, excavación, muros, pisos, concreto, cubierta) + plano 2D (F4a–F4d). |
| `referencia.js` | ~545 | datos puros congelados | Constantes de la base documental A.1–A.11 con fuente/página (403 constantes). |
| `referencia_topografia.js` | 48 | datos | Tolerancia ER 1/5000 y escuadra 3-4-5 (F5). |
| `referencia_cimentacion.js` | 67 | datos | NSR-10: ancho 250/300 mm, profundidad 500 mm + 40 mm (F6a). |
| `manipulacion.js` | 362 | puro | Clasificación de colocación (apoyada/flotante/hundida/superpuesta), contacto exacto por polígonos, `desplazamientoParaApoyar`. |
| `replanteo.js` | 202 | puro | Estacas, ejes, verificación de lados/diagonales/3-4-5 (F5). |
| `cimentacion.js` | 333 | puro (mm enteros) | Zanjas, unión de rectángulos, volumen, avisos, terreno (F6a). |
| `cubierta_lite.js` | 127 | Babylon | Cubierta a dos aguas (pendiente 27 %, alero 0.5 m). |
| `material_render.js` | 200 | Babylon | Texturas procedurales (ladrillo, tierra, techo, madera, cerámica, concreto). |
| `materiales.js` | 18 | datos | `MATERIALES` (label, icono, resistencia) de 12 tipos. `icono` es el nombre del icono SVG (antes era un emoji). |
| `iconos.js` | 5 | UI | `icono(nombre)` arma `<i class="ic ic-nombre">`. Los dibujos están en `Css/iconos.css` (SVG de trazo como máscara; toman el color y tamaño del texto). El sistema no usa emojis. |
| `guardado.js` | 230 | cliente | Serialización, autoguardado, beacon, reinicio, vista docente. |
| `telemetria.js` | 171 | cliente | Sesión, búfer de eventos, cámara, inactividad. |
| `presencia.js` | 35 | cliente | «Sigo aquí» cada 15 s (`POST /presencia`) y «me fui» al cerrar (`POST /presencia/salir`, `keepalive`). Se incluye en todas las páginas con sesión (no en `index.html`). |
| `tutorial.js` | 153 | UI | Recorrido guiado (se marca en `localStorage.tutorial_completado_<userId>`). |
| `soporte-chat.js`, `soporte.js`, `soporte-admin.js` | — | cliente | Soporte técnico (§6). `soporte-chat.js`: API, tiempo real (lee el SSE con `fetch` para mandar el token) y la clase `ChatSoporte`. `soporte.js`: botón flotante «Ayuda» en `alumno.html` y `maestro.html`. `soporte-admin.js`: pestaña `#tab-soporte` del panel. Estilos: `Css/soporte.css`. |
| `autenticacion.js`, `proyectos.js`, `alumno.js`, `maestro.js`, `administracion.js` | — | UI | Páginas de §4.1. |
| `inicio-animaciones.js` | — | UI | **Sin commit**: animaciones decorativas de la portada. |

### 4.3 Backend (`server/`)

| Archivo | Rol |
|---|---|
| `index.js` | Express, CORS, `/api/health`, `/api/config` (`googleClientId` —vacío si Google está desactivado— + ajustes públicos), middleware de mantenimiento, monta rutas, aplica migraciones y escucha. |
| `ajustesSistema.js` | Ajustes de la plataforma (tabla `ajustes_sistema`, caché 5 s): `leerAjustes`, `validarCambios`, `guardarAjustes`, `ajustesPublicos`, `middlewareMantenimiento` (en mantenimiento solo pasan admin y `/api/health`, `/api/config`, `/api/auth/login`, `/api/auth/google`; el resto 503). |
| `db.js` | `pg.Pool` + `query(text, params)`. |
| `middleware/auth.js` | `verifyToken` (JWT → `req.user`), `requireRole(...roles)` (consulta el rol **en la BD** por `rol_id`), `requireAdmin`. |
| `migraciones.js` | Arreglo `MIGRACIONES` (ids 002–017), todo idempotente; corre en cada arranque. **Agregar migración = añadir objeto al final (requiere aprobación).** |
| `actividad.js` | `registrarActividad(usuarioId, tipo, detalle)` → `registro_actividad` (nunca lanza). |
| `routes/*.js` | `auth`, `admin`, `maestro`, `alumno`, `guardado`, `cuestionario` (entrega + preguntas), `telemetria`, `evaluacion`, `progreso`, `proyectos`, `presencia` (quién está en línea, **en memoria**, sin BD: se vacía al reiniciar y se rellena en 15 s), `soporte` (reportes y chat con el admin; avisos en tiempo real y «escribiendo…» en memoria; adjuntos en `server/uploads/soporte/`). |
| `seed.js`, `steam_seed.js`, `migrar.js`, `migrar_una.js`, `migrar_014_produccion.js` | Scripts de instalación/mantenimiento. |
| `steam_tables.sql`, `steam_proyectos_patch.sql`, `steam_migraciones/003_guardados.sql` | SQL antiguos (no usar en instalación normal). |

### 4.4 Otros

- `tests/` — pruebas (ver §13). Casas de referencia sintéticas en **`tests/casas/*.json`** (9) y dorados en `tests/dorados/*.json`.
- `docs/` — documentos de cierre de cada fase (`F0…F6a_cierre.md`, `D4_cierre.md`) y `PRESENTACION.md` (demo del 20-nov-2026). Son la fuente más precisa del «por qué» de cada decisión.
- `database/DBProyectoSTEAM.sql`, `proyectoUPV.sql` — respaldos de BD.
- **Archivos heredados en la raíz (no los usa Vite, `root: 'src'`):** `administracion.js`, `autenticacion.js`, `PanelAdministrativo.html` (copias viejas que difieren de `src/`), `guardado-cliente.js` (guardado v1), `diff.txt` (diff antiguo en UTF-16), `update_css.py` / `update_html.py` (rutas absolutas de otra máquina), `list_tables.js`, `restore_tables.js`, `guardados.sql`. No editar pensando que afectan la app.

---

## 5. Flujo por rol

**Alumno**
1. `index.html` → login (correo/contraseña o Google; con Google nuevo pide carrera + consentimiento → `/api/auth/google/completar-registro`).
2. `alumno.html` o `proyectos.html` → elige «Constructor de Casa».
3. `learn.html?proyecto=1` → 6 módulos teóricos (progreso por lección, guardado en `avance_rutas.detalle_avance.completed`).
4. `sandbox.html?proyecto=1` → construye (autoguardado al servidor).
5. Botón **Entregar** (`entregarCasa`) → `asegurarGuardado()` → `POST /api/entrega` → marca `entregado_en` y crea/actualiza una calificación **pendiente (NULL)**.
6. Se desbloquea `cuestionario.html`; el alumno puede seguir editando la casa tras entregar.

**Maestro** (`maestro.html`): ve sus cursos (`rutas_aprendizaje` con `profesor_id` = él; si no tiene, se le crea uno «Constructor de Casa» automáticamente), inscribe alumnos (`avance_rutas`), ve entregas, califica 0–100 (solo alumnos de sus cursos que ya entregaron) y abre la casa en **solo lectura** con `?alumno=ID` (se refresca cada 5 s).

**Admin** (`PanelAdministrativo.html`): todo lo del maestro sin filtro + usuarios, cambio de rol, borrar usuarios, proyectos, actividad y estadísticas STEAM.

---

## 6. API (endpoints)

Todas bajo `/api`. «Token» = `verifyToken`. Rol «(BD)» = `requireRole`, verificado contra la base; rol «(JWT)» = se lee de `req.user.rol_nombre` del token.

| Método y ruta | Acceso | Qué hace |
|---|---|---|
| `GET /health`, `GET /config` | público | Salud de BD; Client ID público de Google + `registroAbierto`, `googleHabilitado`, `mantenimiento`, `mensajeMantenimiento`, `aviso {texto,tipo}\|null`, `institucion` (lo leen `aviso-general.js` en los paneles y `portada-ajustes.js` en `index.html`). |
| `POST /auth/register` | público | Crea **alumno**; JWT 24 h **sin `rol_nombre`** (ver §15). |
| `POST /auth/login` | público | JWT 24 h con `{id, nombre_completo, email, rol_id, rol_nombre}`; registra actividad `login`. |
| `POST /auth/google` | público | Code flow + People API (fecha de nacimiento, género, foto). Si el usuario no existe devuelve `registroToken` (15 min). |
| `POST /auth/google/completar-registro` | público + registroToken | Exige carrera y consentimiento; crea el usuario. |
| `GET /auth/me` | token | Perfil desde la BD (incluye `rol_nombre` real). |
| `GET /admin/users`, `GET /admin/stats`, `DELETE /admin/users/:id`, `PUT /admin/users/:id/role`, `POST /admin/users/:id/password-temporal` (genera y devuelve una vez una contraseña temporal; no la propia), `GET /admin/actividad`, `GET/POST/PUT /admin/proyectos[/:id]` | admin (BD) | Administración. |
| `GET /admin/sistema` | admin (BD) | Datos de la plataforma: conteos, tamaño de la BD y tablas más grandes, versión de PostgreSQL, Node, memoria y tiempo encendido. |
| `GET /admin/ajustes`, `PUT /admin/ajustes` | admin (BD) | Lee / cambia `registro_abierto`, `google_habilitado`, `mantenimiento`, `mensaje_mantenimiento`, `aviso_general`, `aviso_tipo` (info/aviso/urgente), `institucion` (valida tipos y largos; registra `ajustes_sistema`). Con registro cerrado `/auth/register` y el alta con Google dan 403 (el admin sí puede crear); con Google desactivado `/auth/google*` da 403. |
| `GET /admin/exportar/:tipo` | admin (BD) | CSV (BOM + protección de fórmulas) de `usuarios`, `calificaciones`, `entregas` o `actividad`; registra `exportacion`. Sin hashes ni fotos. |
| `GET /maestro/cursos`, `GET /maestro/cursos/:id/alumnos`, `GET /maestro/alumnos-disponibles`, `POST /maestro/alumnos`, `GET /maestro/alumnos`, `DELETE /maestro/cursos/:ruta_id/alumnos/:alumno_id`, `PUT /maestro/calificaciones/:alumno_id` | maestro o admin (BD); maestro filtrado a sus cursos | Gestión docente. |
| `GET /alumno/calificaciones` | token | Solo las propias. |
| `GET /alumno/dashboard`, `GET /alumno/proyectos/:id/dashboard` | token + alumno (JWT) | Dashboard con objetivos calculados en el servidor. |
| `GET /alumno/maestros` | token + alumno (JWT) | Docentes del alumno (dueños de los cursos donde está inscrito): nombre, correo, foto y cursos. Se ve en «Mi perfil». |
| `PUT /guardado` | token | Upsert del snapshot (transacción + advisory lock). |
| `GET /guardado?proyecto_id&slot[&alumno_id]` | token; `alumno_id` solo si maestro/admin (JWT) | Lee (y migra v1→v2 en memoria). 404 = sin guardado. |
| `GET /guardado/meta` | igual | Solo `actualizado_en` (sondeo de la vista docente). |
| `DELETE /guardado` | token | Reinicia: archiva en `proyecto_guardados_hist` (motivo `reinicio`) y borra, en una sola sentencia. |
| `GET /guardado/docente/:usuario_id` | admin (JWT) | Lista de guardados de un usuario. |
| `POST /guardado/beacon` | token **en el cuerpo** | Para `sendBeacon` al cerrar la pestaña. Montado antes del router con `verifyToken`. |
| `POST /entrega`, `GET /entrega` | token | Entregar / consultar entrega. |
| `GET/POST /preguntas`, `GET /preguntas/:id`, `POST /preguntas/:id/respuestas`, `DELETE /preguntas/:id` | token; borrar = autor o admin | Tablero del cuestionario. |
| `POST /sesion`, `PUT /sesion/:id/fin` | token (dueño) | Sesión de simulación. |
| `POST /telemetria` | token (dueño de la sesión) | Lote de eventos; resuelve `actividad_id` por nombre. |
| `GET /telemetria/:sesion_id` | dueño o admin (JWT) | Línea de tiempo. |
| `GET /evaluacion/:alumno_id` | el propio alumno o admin (JWT) | Desglose por dimensión/habilidad. |
| `POST /evaluacion/sesion/:sesion_id` | dueño | Calcula y guarda puntajes. |
| `GET /dashboard/steam-stats` | admin | Estadísticas agregadas. |
| `GET/PUT /progreso-modulos` | token | Progreso de `learn.html` (ruta «Constructor de Casa»). |
| `GET /proyectos` | token | Proyectos con `activo = true`. |
| `POST /presencia`, `POST /presencia/salir` | token | Presencia por pestaña `{ pestana }`; vence a los 40 s sin aviso. |
| `GET /presencia/admin` | admin (BD) | `{ en_linea: [ids] }`. El panel lo consulta cada 5 s (`cargarPresencia` en `administracion.js`): punto verde y etiqueta «En línea» en el directorio y en «Usuarios recientes», y el conteo en el encabezado. |

**Soporte técnico** (`server/routes/soporte.js`, todo con token; rol leído de la BD):

| Método y ruta | Acceso | Qué hace |
|---|---|---|
| `GET /soporte/mios`, `POST /soporte/tickets` | token | Mis reportes (con `sin_leer` y último mensaje) / crear `{categoria, descripcion}` (10–2000 caracteres, máx. 5 sin resolver). |
| `GET /soporte/tickets/:id`, `POST …/:id/mensajes`, `POST …/:id/adjunto`, `POST …/:id/escribiendo` | dueño del reporte | Ver (marca leído lo del admin), escribir (≤1000; **resuelto = conversación cerrada**: mensajes y adjuntos dan 409 para los dos lados; solo el admin puede reabrir con `PATCH`), adjuntar (cuerpo binario, tipo por firma: foto o PDF ≤20 MB, video MP4/WEBM/MOV ≤25 MB servido con rangos; texto y nombre en `X-Texto`/`X-Nombre`), «escribiendo…». Límite: 20 mensajes/min. |
| `GET /soporte/admin/tickets?estado&q`, `GET/POST /soporte/admin/tickets/:id[/mensajes\|/adjunto\|/escribiendo]` | admin (BD) | Lista con conteos; lo mismo que el dueño desde el lado admin (responder pasa «pendiente» → «revisado»). |
| `PATCH /soporte/admin/tickets/:id`, `DELETE …/:id`, `GET /soporte/admin/exportar.csv` | admin (BD) | Estado/prioridad (deja mensaje de sistema; en el panel hay un solo botón «Marcar como resuelto» con confirmación, y «Reabrir» en el aviso de cerrado), eliminar (con sus archivos), CSV (BOM + protección de fórmulas). |
| `GET /soporte/archivo/:mensajeId` | dueño o admin | Sirve el adjunto (`nosniff`). |
| `GET /soporte/stream` | token | SSE: `mensaje`, `ticket`, `leido`, `escribiendo`. |

Rutas reservadas sin implementar (comentadas al final de `maestro.js`): actividades, entregas por actividad, comentarios (integración tipo Google Classroom).

---

## 7. Base de datos

**Del respaldo `proyectoUPV.sql`:** `roles`, `usuarios` (+ tablas académicas).
**Creadas/ajustadas por `server/migraciones.js`:**

| Migración | Qué hace |
|---|---|
| 002 | `proyectos` (siembra #1 «Constructor de Casa», `/sandbox.html`), `dimensiones_steam`, `habilidades`, `actividades_criticas`, `actividades_habilidades`, `sesiones_simulacion`, `telemetria_3d`, `evaluaciones_habilidad` + índices. |
| 003 | `proyecto_guardados` (JSONB `estado` + `progreso`, `UNIQUE(usuario_id, proyecto_id, slot)`, `estado` < 2 MB, `bytes` generada, trigger `actualizado_en`), `proyecto_guardados_hist`, índices GIN. |
| 004 | `_hist` sin FK + `usuario_id`, `proyecto_id`, `slot`, `motivo`. |
| 005 | `entregado_en`; `casa_preguntas`, `casa_respuestas`. |
| 005b | `tipo_estado` (enum), `rutas_aprendizaje`, `practicas`, `avance_rutas`, `calificaciones` (por si la BD vino de `steam_tables.sql`). |
| 006 | Renombra rol `profesor` → `maestro`; asegura roles; `registro_actividad`; `calificacion_final` NULL permitido; `UNIQUE(alumno_id, practica_id)`; ruta ancla «Constructor de Casa» y práctica «Examen Final: Construcción de Casa». |
| 007 | `UNIQUE(alumno_id, ruta_id)` en `avance_rutas`. |
| 008–009, 011–012 | Google: `google_id`; `password_hash` NULL; `edad`, `genero`, `carrera`, `autoriza_compartir_datos`, `fecha_consentimiento`, `alcance_consentimiento`, `foto_perfil`, `fecha_nacimiento`. |
| 010 | `proyectos.activo`. |
| 013 | `_hist.progreso` (fase 2, estado v2). |
| 014 | `evaluaciones_habilidad.alumno_id`, `actividad_id`, `fecha` (rellena desde la sesión). |
| 015 | Soporte técnico (aprobado 1-dic-2026): `soporte_tickets` (categoría, descripción, estado pendiente/revisado/resuelto, prioridad, dispositivo, fechas) y `soporte_mensajes` (autor usuario/admin/sistema, texto, adjunto, leído). |
| 016 | `sesiones_teoria` (tiempo en la parte teórica por usuario). |
| 017 | `ajustes_sistema` (aprobado 14-dic-2026): `clave` PK, `valor` JSONB, `actualizado_en`, `actualizado_por` → usuarios. Si falta una clave se usa el valor por defecto de `server/ajustesSistema.js`. |

**Mapa conceptual:** `rutas_aprendizaje` = **cursos** (dueño `profesor_id`) · `avance_rutas` = **inscripción** alumno↔curso **y** progreso de módulos (`detalle_avance.completed`) · `practicas` «Examen Final…» = ancla de la calificación · `calificaciones` = nota del maestro (NULL = pendiente) · `proyecto_guardados` = la casa · `registro_actividad` = bitácora para dashboards.

Regla de CLAUDE.md: **no ejecutar migraciones ni agregar tablas/columnas sin aprobación.**

---

## 8. Guardado (formato v2)

### 8.1 Forma

```js
// PUT /api/guardado  body:
{ proyecto_id, slot: 1,
  estado: {
    v: 2,
    objetos: [ { id, type, p:[x,y,z], r:[x,y,z], s?, color?, cutFactor?, wallMode?, embeddedInWall?,
                 roofShape?, roofMat?, roofH?, area?, w?, d?, h? } ],   // máx. 500; números redondeados a milésimas
    contador,                         // siguiente id de objeto
    progreso,                         // copia del progreso (también va aparte)
    terreno: { excavacion },          // el servidor lo vuelve a derivar de progreso.excavacion
    hitos: {}                         // { clave: { en: ISO } }, máx. 100; el servidor nunca los borra
  },
  progreso: {
    buildPhase, concretoUnlocked, matematicasValidadas, puertas_colocadas, ventanas_colocadas,
    progSequence, focoState,
    excavacion: { largo, ancho, profundidad, volumen, activa, tipo_suelo, porcentaje_retiro } | null,
    plano?:       { v:1, lote:{ancho,largo}, rejilla:{visible,paso}, elementos:[…], contador,
                    habitaciones:[{ id:'h1', tipo:'habitacion', x, z, ancho, largo, nombre, vanos?:[{id:'v1', tipo, lado, offset, ancho, alto}] }],
                    materializado?: {…compacto…}, cubierta?: { bbox } },
    replanteo?:   { … estacas en mm … },          // F5
    cimentacion?: { v:1, zanjas:{ h:[[id,x,z,ancho,largo]…], pisos, ancho, prof, suelo, retiro } } | null   // F6a, mm
  } }
```

`snapshotActual()` en `casa.js` arma esto ([`casa.js:7287`](../src/scripts/casa.js#L7287)); `serializarObjeto/serializarEscena` en [`guardado.js`](../src/scripts/guardado.js).

### 8.2 Reglas del servidor ([`server/routes/guardado.js`](../server/routes/guardado.js))

- `validarEstado`: objeto, `v` ≤ 2, `objetos` arreglo ≤ 500 con `type` y `p` numéricos, `terreno` e `hitos` válidos.
- **`combinarProgreso` = `{...existente, ...nuevo}` → nunca borra una clave por omisión.** Para quitar algo hay que **enviar `null`** (así lo hace `cimentacion`).
- Hitos: en claves repetidas prevalece el existente (fecha original).
- Claves desconocidas de primer nivel en `estado` se arrastran (compatibilidad hacia adelante).
- v1 → v2: migración **en memoria al leer**; al escribir sobre una fila v1 se archiva la anterior en `_hist` con motivo `migracion_v2`.
- Transacción con `pg_advisory_xact_lock` por usuario/proyecto/slot.

### 8.3 Cliente ([`src/scripts/guardado.js`](../src/scripts/guardado.js))

- Autoguardado cada **30 s** + **4 s** después de cada `marcarSucio()`. Un solo PUT a la vez; `revision` evita perder cambios hechos durante un PUT.
- `pagehide` / `visibilitychange=hidden` → `sendBeacon` a `/guardado/beacon` (token en el cuerpo). `beforeunload` avisa si hay cambios.
- `reiniciar()` bloquea PUT y beacon hasta recargar (evita resucitar el guardado borrado).
- `asegurarGuardado()` antes de entregar.
- **Vista docente** (`?alumno=ID`): nunca guarda; `iniciarSyncMaestro` sondea `/guardado/meta` cada 5 s y emite `guardado:actualizado_externo`.
- Eventos DOM: `guardado:guardando | ok | pendiente | error | actualizado_externo` (los usa el indicador `#save-badge`).

### 8.4 Qué NO se guarda (se regenera al cargar)

- `paredes_plano` (objeto agregado de F4d) → desde `progreso.plano.materializado`.
- Texturas, pisos por habitación y puertas/ventanas 3D del plano → desde lo materializado + nombres.
- Cubierta → desde `progreso.plano.cubierta`. Estacas → `progreso.replanteo`. Zanjas → `progreso.cimentacion`.
- Estado de avisos de colocación (`userData.estadoColocacion`), Rayos X, modo libre, zoom/pan del plano: solo de sesión.
- Toda clave nueva debe ser **aditiva** (solo existe si el alumno usó la función) y pasar por una función `sanear*` que **nunca lanza**.

---

## 9. Telemetría y evaluación STEAM

**Cliente** ([`telemetria.js`](../src/scripts/telemetria.js)): `iniciarSesion()` → `POST /sesion`; búfer enviado cada 10 s; muestra de cámara cada 10 s (`camara_posicion`); `inactividad` tras 30 s; `cerrarSesion()` en `beforeunload` → `PUT /sesion/:id/fin` + `POST /evaluacion/sesion/:id`.

**Eventos que emite `casa.js`:** `objeto_colocado`, `objeto_eliminado`, `matematicas_intento`, `concreto_intento`, `excavacion_realizada`, `excavacion_eliminada`, `pared_construida`, `piso_construido`, `techo_construido`, `programa_ejecutado`, `modal_abierto`, `modal_cerrado`, `cambio_noche`, `aviso_colocacion`, `apoyar_pieza`, `desapoyar_pieza`, `deshacer_apoyar`, `deshacer_desapoyar`, `proyecto_reiniciado`.

**Servidor:** `POST /telemetria` asigna `actividad_id` por nombre: `matematicas_intento` → «Calcular área del terreno», `concreto_intento` → «Crear mezcla de concreto», `programa_ejecutado` → «Programar foco inteligente», `piso_construido` → «Construir piso».
**Evaluador** (`POST /evaluacion/sesion/:id`): por actividad, lee **`contexto.correcto`**: acierto al primer intento = **100**, acierto tras fallos = **70**, sin acierto = **0**; inserta una fila en `evaluaciones_habilidad` por cada habilidad ligada (`actividades_habilidades`).
- El concreto del modo libre envía `mezcla_valida`, no `correcto` → **a propósito no se puntúa**.
- `programa_ejecutado` envía `resultado`, no `correcto` → hoy **no genera puntaje**.

---

## 10. El simulador (`casa.js`)

### 10.1 Parámetros de URL

| Parámetro | Efecto |
|---|---|
| `?proyecto=ID` | Proyecto del guardado (por defecto 1). |
| `?alumno=ID` | Vista docente de solo lectura (barra y catálogo bloqueados, sin autoguardado, refresco cada 5 s). |
| `?libre=1` | Muestra el botón «🔒 Construcción libre» (arranca en OFF; solo de sesión). |
| `?steamTest=1` | Crea `window.__steamTest` (ganchos **de solo lectura** para Playwright: `snapshot`, `resumenEscena`, cámara, avisos, replanteo, cimentación…). Sin el parámetro no existe. |

### 10.2 Arranque (`init`, [`casa.js:7822`](../src/scripts/casa.js#L7822))

Escena → cámara `ArcRotateCamera` (F1: radio mín. 1.2 m, colisión, pan con botón central/Ctrl) → `iniciarSesion()` → luces + sombras (2048, contact hardening) → `buildMaterials()` → `buildGround()` → `restaurarProgreso()` (luego `iniciarAutoguardado(snapshotActual)` y, si `?alumno=`, modo lectura) → `setupGizmos()` → `HighlightLayer` → `setupPicking`, `setupBlockContextMenu`, `configurarAvisosColocacion`, `configurarPlano` → post-proceso (FXAA, bloom, ACES) + SSAO2 → render loop (`clampToZone` por fotograma) → `checkTutorial`.

### 10.3 Dos modos de juego

**Modo heredado (por defecto), máquina de fases `buildPhase`:**

| Fase | Se desbloquea con | Habilita |
|---|---|---|
| 0 | inicio | «📐 Calcular Área» (`btnMatematicas`) y Excavación |
| 1 | matemáticas correctas: perímetro **80 m**, área **400 m²**, volumen **6000 m³** (`MAT_CORRECT`, [`casa.js:4518`](../src/scripts/casa.js#L4518)) | «🪨 Crear Concreto» (id histórico **`btnStorm`**) |
| 2 | concreto exacto **1000/2000/3000/600 m³** (`CONCRETO_CORRECTO`, [`casa.js:2041`](../src/scripts/casa.js#L2041)) → losa 20×20×0.2 | «Construir» (paredes/pisos/techos) |
| 4 | ≥ 4 paredes | Programar, Noche, catálogo completo |

Programar además exige `validateHouse()`: concreto + al menos una pared + un color aplicado.

**Modo libre (`?libre=1` + botón ON):** salta las compuertas; concreto con `validarMezclaConcretoLibre` (cantidades libres dentro de límites técnicos). No modifica `buildPhase`.

> `docs/D4_cierre.md`: decisión **D5 = conservar el concreto hasta F6**; `btnStorm` no es de tormenta (se eliminó el sistema de tormenta; `btnStorm` renombrado a `btnConcreto` en Día 5).

### 10.4 Catálogo de piezas (`BUILDERS`, `MATERIALES`)

- Sueltas (catálogo lateral): `block` (1×0.7×0.5), `madera`, `lamina`, `foco`, `puerta`, `ventana`, `vitropiso`, `lampara` (solo una; puede salir de la zona), `concreto`.
- Generadas por herramientas: `wall_block`, `wall_madera`, `wall_lamina` (constructor de paredes, modos simple/puerta/ventana), `floor_vitropiso`, `roof` (plano, dos aguas, cuatro aguas, una agua; materiales concreto/madera/lámina/teja), `concreto_slab_20` (losa principal), `paredes_plano` (agregado de F4d, fuera de `estado.objetos`).
- Zona de construcción ±10 m (`BUILD_ZONE`), terreno visible ±13 m. Colisión OBB entre `block/madera/lamina/wall_*` (`COLLISION_TOLERANCE = 0.03`). Clic derecho en un bloque → cortar (`cutFactor`). Teclado con pieza seleccionada: Q/E giran en Y, R/F en X, T/G en Z (pasos de 15°), X endereza (X y Z a 0), C centra la cámara en la pieza; A = Apoyar, Shift+A = Desapoyar; flechas = cámara; el movimiento es con el gizmo (flechas de colores).

### 10.5 Mapa de bloques de `casa.js` (líneas aproximadas)

| Líneas | Bloque |
|---|---|
| 1–60 | Imports (telemetría, tutorial, guardado, materiales, manipulación, cálculos, referencias, texturas, cubierta, replanteo, cimentación, Babylon). |
| 60–440 | Estado global, materiales, suelo, `BUILDERS`, `LABELS/EMOJIS/RESISTANCE` (`EMOJIS` y `.emoji` conservan el nombre, pero guardan el nombre del icono; se pintan con `icono()`). |
| 440–620 | Zona, hitbox, colisión OBB, `colocarSinSolapar`. |
| 620–770 | Fases (`unlockPhase1/2`, `unlockAll`), modo libre, `addObj` + `alturaNacimiento` (F2.4a). |
| 771–840 | **F1** cámara libre + Rayos X. |
| 841–1096 | **F2.2/F2.3** avisos de colocación. |
| 1097–1500 | **F2.4c** Apoyar (A) · **F2.4d** Desapoyar (Shift+A), deshacer. |
| 1501–1960 | Gizmos, selección, picking, borrar, lista de objetos, clonar, borrar concreto. |
| 1960–2290 | Noche, modal de concreto (normal + **libre**). |
| 2289–2600 | Programación por bloques (si/sino, es de día/noche, enciende/apaga foco) + sistema antiguo de compatibilidad. |
| 2600–3235 | Constructor de pisos (vitropiso) y paredes. |
| 3235–3930 | Constructor de techos (4 formas). |
| 3931–4100 | Reinicio, indicador de guardado, color, **entrega**. |
| 4094–4655 | Cortar bloque, modal de matemáticas. |
| 4656–5295 | Excavación (Etapa 1) + **F3** suelo, % a retirar, viajes de volqueta; montón de tierra. `setGroundHole` [`4703`](../src/scripts/casa.js#L4703) / `clearGroundHole` [`4760`](../src/scripts/casa.js#L4760) llevan las guardas de F6a. |
| 5295–6181 | **F4a–F4c** editor 2D del plano (SVG): lote, rejilla, punto/línea/rectángulo, habitaciones (H), plantillas, vanos (D puerta, N ventana), teclado. |
| 6182–6427 | **F4d** materializar plano (paredes con huecos sin CSG, paredes compartidas, salvaguarda 90 KB). |
| 6428–6735 | **Presentación 20-nov**: A texturas, B cubierta, D pisos por habitación, C puertas/ventanas 3D. |
| 6736–6943 | **F5** replanteo. |
| 6944–7286 | **F6a** zanjas de cimentación. |
| 7287–7507 | `snapshotActual` + gancho `__steamTest`. |
| 7508–7820 | `restaurarProgreso` (orden: limpiar extras → progreso → plano/materializado → replanteo → fases → excavación F3 → cimentación F6a → objetos, primero los no embebidos). |
| 7822–7968 | `init()`. |

### 10.6 Herramientas actuales (resumen funcional)

- **Excavación (F3):** largo/ancho/profundidad libres (validación técnica), 11 suelos de A.1 (9 con factor), % a retirar, banco → suelto → viajes de volqueta de 5 m³ (redondeo hacia arriba = criterio educativo), hueco real en el terreno, montón de tierra.
- **Editor del plano (F4a–F4d):** botón «Plano»; lote 1–100 m; habitaciones ≤ 50 (lado 0.1–100 m, nombre ≤ 30, escapado en SVG); vanos ≤ 20 por habitación / 200 total (puerta 0.80×2.10, ventana 1.00×1.20 por defecto); «Materializar plano» → paredes 2.8 m × 0.15 m, alféizar 1.0 m, color/ladrillo; pisos por nombre (baño/cocina cerámica; sala/comedor/dormitorio/habitación madera; resto concreto); «Añadir cubierta» (dos aguas 27 %, alero 0.5 m).
- **Replanteo (F5):** «📐 Replantear» → estacas en esquinas únicas, ejes 1,2,3 (O→E) y A,B,C (S→N), desviaciones dx/dz en mm (±1000), verificación de lados, diagonales y 3-4-5 con T = D·1/5000.
- **Zanjas (F6a):** «🕳️ Excavar zanjas» bajo cada pared del plano **guardado**; ancho 250 mm (1 piso) / 300 mm (2 pisos); profundidad 0.54 m editable (0.10–3.00); volumen en banco/suelto/viajes sin doble conteo con la fosa de F3; estados `sin_zanjas / vigente / desactualizada`; avisos NSR-10 que **no bloquean**; «Rellenar zanjas».
- **Avisos de colocación (F2.2–F2.4d):** apoyada (|Δy| ≤ 2 cm y contacto ≥ 60 %), flotante, hundida, superpuesta; solo informativos; botones Apoyar/Desapoyar (50 cm) con animación de 200 ms y deshacer.
- **Cámara (F1):** colisión con muros; «🩻 Rayos X» la desactiva.
- **Programar:** bloques arrastrables para el foco inteligente según día/noche.

---

## 11. Módulos puros

Reglas: sin DOM ni Babylon (`calculos.js`, `manipulacion.js`, `replanteo.js`, `cimentacion.js` y las `referencia*.js`); entradas no válidas → valor seguro, nunca excepción en `sanear*`; las constantes técnicas viven **solo** en `referencia*.js` con `{valor, unidad, fuente:{documento, tabla, pagina_impresa, pagina_pdf}, es_estimacion, derivado, nota}`. `casa.js` **no** debe contener constantes de la base documental.

- `calculos.js`: `calcularAreaTecho`, `calcularExcavacion`, `factorBancoSuelto`, `volumenSuelto`, `viajesVolqueta`, `calcularPiezasMuro`, `calcularDimensionesMuro`, `sumarAreaPisos`, `calcularCoberturaPiso`, `calcularTotalConcreto`, `validarMezclaConcretoLibre`, `calcularDimensionCubierta`; plano: `sanearPlano`, `sanearHabitaciones`, `sanearVanos`, `generarPlantilla`, `detectarParedesCompartidas`, `generarParedes3D`, `generarParedConHuecos`, `compactarMaterializado`/`expandirMaterializado`/`sanearMaterializado` y constantes `PLANO_*`, `HAB_*`, `VANO_*`, `PARED_*`.
- `referencia.js`: `DOCUMENTOS`, `PARAMETROS`, `A1_FACTORES_SUELO` … `A11_COMPARACION_SISTEMAS`, `CONCRETO_CICLOPEO`, `MODELO_CPE`, `TABLAS_POR_ETAPA`, `EJEMPLOS_FUENTE`, `ERRATAS_APLICADAS`.
- `manipulacion.js`: `PARAMETROS_MANIPULACION` (`toleranciaApoyo` 0.02, `solapeMinimoPlanta`, **`contactoMinimo` 0.60 — único lugar del 60 %**, estimación de diseño), `clasificarColocacion`, `buscarApoyo`, `desplazamientoParaApoyar` (número o `null`), `interseccionPoligonos` (Sutherland–Hodgman).
- `replanteo.js` y `cimentacion.js`: ver §10.6; serializan en mm enteros y tienen `sanearReplanteo` / `sanearCimentacion` (si una fila es inválida, se descarta todo).

---

## 12. Historial de fases (dos numeraciones)

Hay **dos esquemas de numeración** y conviven en comentarios y documentos:

**A. Plan original (CLAUDE.md, comentarios «Fase N» en el código)**

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Pruebas de regresión Playwright + casas de referencia sintéticas | hecho |
| 1 | Cálculos puros extraídos a `calculos.js` (fórmula original comentada junto a cada uso) | hecho |
| 2 | Estado v2 aditivo con migrador de lectura | hecho (servidor `SCHEMA_VERSION = 2`, migración 013, `tests/migracion_v2.test.js` 29/29) |
| 3 | Construcción libre (`?libre=1`, concreto libre) | hecho (parcial: interruptor de sesión) |
| 4 | Materiales centralizados (`materiales.js`, parte 1) | hecho (parte 1) |

**B. «Prompt Maestro» F0–F14 (documentos `docs/F*_cierre.md`)**

| Fase | Contenido | Cierre |
|---|---|---|
| F0 | `referencia.js` (fuente única de datos, erratas) | `docs/F0_cierre.md` |
| F1 | Cámara libre, colisión, Rayos X | `docs/F1_cierre.md` |
| F2.1 | `manipulacion.js` (sin documento de cierre: deuda documental) | — |
| F2.2 / F2.3 | Avisos de colocación / criterio único de contacto 60 % | `F2.2`, `F2.3` |
| F2.4a–d | Nacimiento sobre la losa, `buscarApoyo`, Apoyar, Desapoyar | `F2.4a…d` |
| D4 | Limpieza del código de tormenta | `D4_cierre.md` |
| F3 | Terreno y tipo de suelo, volqueta | `F3_cierre.md` |
| F4a–d | Editor 2D, habitaciones, vanos, materialización | `F4a…d` |
| Presentación 20-nov | Texturas, cubierta, pisos, puertas/ventanas 3D | `PRESENTACION.md` |
| F5 | Replanteo básico | `F5_cierre.md` |
| F6a | Zanjas de cimentación | `F6a_cierre.md` (pide correr en tu equipo 11 suites que no se corrieron allí) |

Cada fase se autoriza explícitamente con decisiones numeradas (D1, D2…, condiciones C1…). **Regla de parada: no se inicia la siguiente fase sin autorización.**

---

## 13. Pruebas

| Comando | Qué |
|---|---|
| `npm run test:referencia` | `calculos`, `casas_referencia`, `entrega`, `integracion`, `referencia` (Node, rápidas). |
| `node --test tests/<nombre>.test.js` | Una suite Node. En Node 24 usar `--test-reporter=tap` para ver `# tests / # pass / # fail`. |
| `npx playwright install chromium` (una vez) y `npm run test:e2e` | 26 specs, ~261 pruebas, **API simulada** en `tests/helpers.js` (sin BD). Levanta Vite en :3000 (`reuseExistingServer`). 1 worker. Lento sin GPU (horas); correr por suite: `npx playwright test tests/<spec>.spec.js`. |

- ⚠️ **Nunca** definir `UPDATE_GOLDEN=1` en una corrida normal: sobrescribe `tests/dorados/*.json`.
- Suites Node que necesitan PostgreSQL se **omiten** sin BD: `http_guardado` (28), `guardado_pg` (9), `evaluaciones_pg` (9). `google_registro.test.js` necesita PostgreSQL y falla sin él.

**Estado medido el 2026-11-28 (Windows, Node 24, sin PostgreSQL):**

| Suite | Resultado |
|---|---|
| calculos 102 · manipulacion 45 · replanteo 46 · cimentacion 57 · referencia 22 · casas_referencia 12 · entrega 6 · integracion 5 · techos 6 · proyectos 6 · migracion_v2 29 | **todas pasan** |
| concreto 16/19 · materiales 16/17 | **4 fallas solo por saltos de línea CRLF** (`core.autocrlf=true` convierte la copia de trabajo; estas pruebas estáticas buscan `'\n}\n'` en `casa.js`). Con los mismos archivos en LF: **36/36**. No es regresión del código. |
| http_guardado, guardado_pg, evaluaciones_pg | 46 omitidas (sin PostgreSQL) |

**Fallas preexistentes conocidas en e2e:** `12_concreto_libre` C-D y C-F (tiempo de espera en máquinas sin GPU, desde F3).

**Si una prueba falla o un cambio puede alterar algo existente: detenerse e informar** (CLAUDE.md).

---

## 14. Convenciones del código

- Todo en **español** (variables, comentarios, textos de UI, mensajes de commit).
- **Cambios aditivos e inserciones**: los documentos de cierre miden `+N −0` en archivos existentes. Ganchos de **una línea** en funciones aprobadas; nuevos bloques al final con banner `// ── FX · NOMBRE ──`.
- **No reescribir `casa.js`**; extraer lógica pura a un módulo y dejar la fórmula original **comentada como respaldo** junto al uso.
- Guardas `typeof fn === 'function'` cuando `tests/integracion.test.js` ejecuta funciones aisladas (p. ej. `setupGizmos`).
- Claves de guardado **aditivas** + `sanear*` que nunca lanza + compatibilidad con casas antiguas (fixtures en `tests/casas/`).
- **Avisos que no bloquean** (filosofía de construcción libre); validar solo datos inválidos.
- Superposiciones 3D (cubierta, pisos, vanos 3D, estacas, zanjas) **fuera de `objList`**: no seleccionables, sin colisión, no entran en Programar ni en `resumenEscena().objetos`.
- Texto del alumno insertado en SVG/HTML **siempre escapado** (`planoEscapar`).
- Ganchos de prueba solo bajo `?steamTest=1` y de solo lectura.
- Permisos **en el backend** (no solo ocultar botones). Secretos solo en `.env`.
- Al cerrar una fase: `docs/<fase>_cierre.md` con decisiones, archivos, líneas añadidas, pruebas y limitaciones.

---

## 15. Problemas conocidos y deuda técnica

Observaciones del análisis del 2026-11-28. **Ninguna se corrigió**; requieren tu decisión.

**Permisos / seguridad**
1. `GET /api/guardado?alumno_id=` y `/guardado/meta` dejan que **cualquier maestro** lea la casa de **cualquier** alumno (no comprueba que esté en sus cursos) — [`server/routes/guardado.js:204`](../server/routes/guardado.js#L204), [`:235`](../server/routes/guardado.js#L235).
2. Varias rutas confían en `req.user.rol_nombre` **del JWT** (guardado docente, dashboard del alumno, evaluación, telemetría admin) mientras `requireRole` mira la BD: tras un cambio de rol, el token viejo conserva el rol anterior hasta 24 h.
3. `POST /auth/register` firma el JWT **sin `rol_nombre`** ([`server/routes/auth.js:168`](../server/routes/auth.js#L168)) → recién registrado, `/api/alumno/dashboard` responde 403 ([`server/routes/alumno.js:76`](../server/routes/alumno.js#L76)) hasta volver a iniciar sesión.
4. **Corregido (2026-11-30):** ya no hay secreto de respaldo. [`server/middleware/auth.js`](../server/middleware/auth.js) y [`server/routes/auth.js`](../server/routes/auth.js) terminan con `FATAL` si falta `JWT_SECRET` o tiene menos de 32 caracteres. El beacon ([`guardado.js:310`](../server/routes/guardado.js#L310)) sigue leyendo `process.env.JWT_SECRET` directo, pero el servidor ya no puede arrancar sin esa variable.
5. **Corregido (2026-11-30):** `.env.example` ya no trae valores reales. Si el `JWT_SECRET` que traía antes se usó en algún `.env`, conviene rotarlo: sigue en versiones anteriores del archivo.

**Datos / lógica**
6. Objetivos fijos en el servidor: 5 paredes, 2 puertas, 3 ventanas ([`server/routes/alumno.js:39`](../server/routes/alumno.js#L39)) — choca con la orientación de construcción libre y no cuenta `wall_lamina` ni las paredes del plano.
7. `promedio_global` del dashboard del alumno promedia las calificaciones de **todos** los alumnos ([`server/routes/alumno.js:102`](../server/routes/alumno.js#L102)).
8. Proyecto 1 fijo: telemetría ([`src/scripts/telemetria.js:48`](../src/scripts/telemetria.js#L48)), progreso de módulos (`RUTA_TITULO`, [`server/routes/progreso.js:18`](../server/routes/progreso.js#L18)), lista de alumnos del maestro ([`server/routes/maestro.js:212`](../server/routes/maestro.js#L212)), práctica «Examen Final: Construcción de Casa» por título. Es la «Etapa 1 — Generalización del Core» del informe.
9. `cerrarSesion()` usa `fetch` en `beforeunload` (no confiable) → la evaluación STEAM puede no generarse.
10. `programa_ejecutado` no envía `correcto` → no se puntúa (§9).
11. Borrar un usuario solo limpia `calificaciones` y `avance_rutas` ([`server/routes/admin.js:98`](../server/routes/admin.js#L98)); un maestro con cursos (`rutas_aprendizaje.profesor_id` sin CASCADE) no se puede borrar (error 500).
12. `GET /maestro/cursos` crea un curso automáticamente la primera vez (efecto secundario en un GET).

**Simulador (limitaciones documentadas en los cierres)**
13. Cubierta = rectángulo que engloba todas las habitaciones (casas en L/T quedan con alero de más); pisos/cubierta/vanos 3D no bloquean la cámara; la puerta no se abre; los pisos no siguen a una excavación posterior.
14. Zanjas: solo habitaciones rectangulares alineadas a ejes; hay que guardar el plano antes de excavar; ≤ 50 habitaciones; sin acero/cimbra/concreto (F6b–F6d); rejilla de F3 cruza zanjas más hondas (estético).
15. Vanos de paredes compartidas no se sincronizan (F4c D8). Sin deshacer en el plano (F4d D6).
16. Overlay de avisos a 216 px del borde derecho (decisión UX provisional, F2.2); hook de prueba lee una propiedad privada de Babylon 9 (`highlightLayer._thinEffectLayer`).
17. Id `btnConcreto` = botón de concreto (`btnStorm` renombrado a `btnConcreto` en Día 5).

**Repositorio**
18. Archivos heredados en la raíz (§4.4) que confunden; `diff.txt` en UTF-16.
19. Saltos de línea: el repo guarda LF y Windows los convierte a CRLF → 4 pruebas estáticas fallan localmente (§13). Una opción sería `.gitattributes` con `eol=lf` (no aplicada).

---

## 16. Pendiente / hoja de ruta

- **Construcción (Prompt Maestro):** F6b acero · F6c cimbra · F6d concreto y cadena · F7 muros reales con ladrillos/hiladas · F8 instalaciones embebidas · F9 losa · F11 acabados avanzados · F12 carpintería detallada · F14 fibra vegetal. (F1.bis Havok, CSG2/Manifold y física: sin autorizar; Havok no está instalado.)
- **Orientación libre (CLAUDE.md):** convertir matemáticas y concreto en actividades opcionales; criterios educativos opcionales que el docente active.
- **Plataforma (INFORME §6):** generalizar `proyecto_id` (telemetría, progreso, objetivos desde `progreso.objetivos`), plantilla `plantilla-simulador.js` para los equipos, `lecciones.json` / `manifest.json` por proyecto, registrar proyectos nuevos vía migración.
- **Nada de esto se inicia sin aprobación explícita.**

---

## 17. Discrepancias entre documentos

| Dónde | Dice | Realidad en el código |
|---|---|---|
| `tests/generar_casas.mjs` (comentario) | Uso: `node tests/fixtures/generar_casas.mjs` | El archivo está en `tests/generar_casas.mjs` y escribe en `tests/casas/`. |
| `CLAUDE.md` · e2e | «unos 10 min» | Los cierres reportan horas sin GPU (≈ 334 min completos); con GPU es mucho menos. |
| `GUIA_PROYECTOS_STEAM.md` §3.4 | Eventos con `contexto.exito` | El evaluador lee `contexto.correcto`. |
| `GUIA` / `INFORME` | Fases STEAM obligatorias y desbloqueables | La orientación vigente es construcción libre (fases opcionales). |
| `README.md` | Estructura `casa-vite/` con `casa.js` en `src/` | Desactualizado (los scripts están en `src/scripts/`, hay backend, etc.). |

---

## 18. Cómo mantener este documento

- Al cerrar una fase o cambiar algo estructural (endpoint, tabla, clave de guardado, bloque de `casa.js`), actualiza la sección correspondiente y la fecha del encabezado.
- Si encuentras una contradicción entre este documento y el código, **manda el código**: corrige aquí y avisa.
- No pongas aquí secretos, datos de alumnos ni contenido del `.env`.
