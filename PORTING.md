# PORTING — Evolución del 22 de diciembre de 2026

Copia de trabajo: `C:\Users\Pytho\OneDrive\Desktop\prueba\STEAM-main`. La carpeta original no se tocó.
Este documento cubre los cambios de cantidades libres, losa a la medida y paredes con huecos libres.

## Resumen

| Mejora | Nivel | Estado |
|---|---|---|
| 1. Cantidades libres (sin topes ni pasos obligatorios) | L1 | Hecha |
| 2. Losa a la medida y mezcla calculada sobre ella | L1 | Hecha |
| 3. Paredes con cualquier número de puertas y ventanas | L1 | Hecha |
| 4. Aviso de antepecho alto y filas bajo la ventana | L1 | Hecha (umbral orientativo) |
| Costo en pesos (castillos, techo, piso) | L1 | Pendiente: faltan precios |
| Bitácora PDF, arranque en un clic, aviso de 500 objetos, instancing | L2 | Pendiente |
| Habitante virtual, sol real de Ciudad Victoria, película de obra | L3 | Pendiente |
| Pruebas de estrés, retos del profesor | L4 | Pendiente |

Dependencias nuevas: ninguna. Cambios de base de datos o migraciones: ninguno. Variables nuevas de `.env`: ninguna.

## Mejoras

Todas las rutas son relativas a `C:\Users\Pytho\OneDrive\Desktop\prueba\STEAM-main\`.

### 1. Cantidades libres (L1)
Archivos: `src\scripts\casa.js`, `src\sandbox.html`, `src\scripts\tutorial.js`, `src\scripts\sim-interfaz.js`,
`tests\helpers.js`, `tests\cantidades_libres.spec.js` (nuevo), `tests\05_construccion_libre.spec.js`,
`tests\12_concreto_libre.spec.js`, `tests\camara.spec.js`, `tests\duplicar.spec.js`.

- El modo libre arranca encendido. El modo guiado sigue con el interruptor o con `?libre=0`.
- Sin topes de puertas, ventanas ni lámparas. Los contadores muestran lo que hay en la casa.
- "Programar" se habilita con una pared.

Cómo probar: abrir el simulador, poner 4 puertas desde el catálogo, borrar una y recargar. El contador debe coincidir.
Coherencia: fuente única (la lista de objetos), recálculo al borrar, persistencia al recargar.

### 2. Losa a la medida (L1)
Archivos: `src\scripts\calculos.js`, `src\scripts\casa.js`, `src\sandbox.html`, `tests\losa_concreto.test.js` (nuevo),
`tests\losa_libre.spec.js` (nuevo), `tests\12_concreto_libre.spec.js`, `tests\10_etiqueta_losa.spec.js`,
`tests\bugs_ui_dia2.spec.js`, `tests\03_calculos_ui.spec.js`, `tests\dorados\calculos_ui.json`.

- Largo y ancho de 1 a 20 m; espesor de 0.05 a 0.5 m.
- Mezcla: 1:2:3 sobre el volumen de la losa, más 10 % de agua. 20 × 20 × 0.2 = 80 m³ (antes se pedían 6000 m³).
- Las losas guardadas sin medidas se leen como 20 × 20 × 0.2.
- Los campos numéricos aceptan reemplazar un decimal por otro (antes se bloqueaba).

Cómo probar: "Crear concreto" con 8 × 6 × 0.15 (7.2 m³), crear y recargar.
Casos límite: medida 25 (se explica y no se crea), campos vacíos.

### 3 y 4. Paredes con huecos libres y antepecho (L1)
Archivos: `src\scripts\calculos.js`, `src\scripts\casa.js`, `src\sandbox.html`, `src\Css\casa.css`,
`src\scripts\guardado.js`, `tests\vanos.test.js` (nuevo), `tests\vanos.spec.js` (nuevo).

- Casillas para el número de puertas y ventanas. Si no caben, se dice cuántas columnas hacen falta.
- Ancho y alto desde 1. Con huecos, el alto mínimo es de 4 filas.
- Aviso cuando la ventana empieza a más de 1.1 m (valor orientativo, constante `ALTURA_VISTA_NINO`).
- Campo nuevo y opcional `vanos` en el objeto guardado. Solo aparece cuando la disposición no es la de siempre.
  El servidor lo conserva sin cambios. Las casas guardadas antes se ven igual.
- Las paredes de lámina con hueco ya no se duplican (la copia perdía el hueco).
- La ventana del constructor ahora se desplaza: con las casillas nuevas, el botón quedaba fuera de pantalla.

Cómo probar: pared de 20 columnas y 5 filas, 6 puertas y 9 ventanas; recargar y comparar.

## Intentos fallidos o revertidos
No se revirtió ninguna mejora. Lo que falló al probar y se corrigió:
- El filtro de teclado impedía reemplazar 0.2 por 0.15.
- El constructor de paredes quedaba más alto que la pantalla.

## Orden de portado (de menor a mayor riesgo)
1. `src\scripts\calculos.js` y las pruebas `*.test.js` (funciones puras).
2. `src\Css\casa.css`.
3. `src\scripts\tutorial.js`, `src\scripts\sim-interfaz.js`, `src\scripts\guardado.js`.
4. `src\sandbox.html` junto con `src\scripts\casa.js` (no funcionan por separado).

Antes de copiar, compara con la carpeta original. Esta copia incluye cambios de días anteriores; si la original
tiene cambios propios posteriores, no la sobrescribas con archivos completos.

## Volver atrás
Los originales del inicio del día están en `_respaldo_20261222\` con la terminación `.bak`. Copia cada uno sobre
su archivo (quitando `.bak`). Restáuralos todos juntos; mezclar versiones deja el simulador incoherente.
(No pude ejecutar comandos en tu equipo, así que en lugar de la línea base que pediste guardé en esta carpeta
solo los archivos que cambié.)

## Riesgos
- En modo libre la mezcla no se califica como correcta o incorrecta; se informa lo que falta o sobra.
- Muchas ventanas en una pared quedan pegadas entre sí.
- Con más de unas 4 lámparas, algunos materiales pueden no recibir todas las luces (límite de Babylon).
- Más de 500 objetos: el guardado falla y solo dice "Error al guardar".

## Prueba de humo
```powershell
cd C:\Users\Pytho\OneDrive\Desktop\prueba\STEAM-main
node --test tests/vanos.test.js tests/losa_concreto.test.js tests/calculos.test.js
npx playwright test tests/cantidades_libres.spec.js tests/losa_libre.spec.js tests/vanos.spec.js
npm run dev:full
```

Fallas que ya existían antes de estos cambios:
- `node --test`: 7 (cuatro requieren base de datos o Google, dos comprueban el texto antiguo de funciones de
  concreto y una marca como mal codificado un comentario de `sesion.js`).
- `tests\duplicar.spec.js`: D1 y D4 esperan emojis donde hoy hay iconos.
