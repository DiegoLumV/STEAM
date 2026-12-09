# Limitaciones conocidas

## Badge del objetivo (texto morado «🎨 Objetivo: …»)

- **Badge del objetivo no verificado por debajo de 700 px de ancho. En pantallas menores puede desbordar.**
- Sí está verificado (prueba `U5` de `tests/bugs_ui_dia2.spec.js`): 1280×720 y 1024×768 con ≥ 400 px de ancho y ≤ 2 líneas; 800×600 con ≥ 300 px y ≤ 3 líneas; sin palabras cortadas y sin tocar el aviso de posición del objeto seleccionado.
- Motivo: el badge ocupa la franja libre bajo la barra, entre el catálogo (izquierda) y el botón «Plano» (derecha); esa franja mide el ancho de la pantalla menos 434 px, así que por debajo de ~700 px queda menos de ~270 px.

## Barra superior en ventanas angostas (tutorial, paso 4)

- **Por debajo de ~906 px de ancho el botón «Construir Paredes y Pisos» (`#btnWall`) no se ve completo; a 800 px queda totalmente fuera de la ventana, igual que los botones que van a su derecha en la barra.**
- Motivo: la barra superior desborda (sus botones suman ~1430 px) y no se ajusta ni se desplaza; con 800 px, `#btnWall` está en x = 806–906.
- El tutorial lo tiene en cuenta (prueba `T5` de `tests/tutorial_flecha.spec.js`): en ese caso la flecha del paso 4 se pega al borde derecho, a la altura del botón y apuntando hacia él, y el cuadro avisa de que hay que ampliar la ventana. A 1024×768 y 1280×720 la flecha va pegada al botón, centrada.
- Verificado en 1280×720, 1024×768 y 800×600: ninguna flecha se sale de la ventana ni tapa el cuadro de texto, en los 7 pasos (prueba `T4`).
- Solución de fondo, fuera del alcance de esta entrega: que la barra se ajuste o se desplace en pantallas angostas (cambia el diseño del simulador).

## Limitaciones conocidas post-entrega

### Plataforma
- Chip en learn.html no tiene timeout. En conexiones muy lentas,
  puede quedarse en "Cargando..." hasta que responda el servidor.
  Trade-off: con timeout, bloquea completar lecciones en conexiones lentas.

## Bugs reportados por testers — NO arreglados en esta entrega

Los siguientes bugs fueron reportados en el PDF de testers. Se
priorizaron los 8 críticos de seguridad y los funcionales. Los
siguientes quedan para post-entrega:

### Visuales / cosméticos
- ~~Bug 17: Indentación del panel superior (cuadro rosa).~~ Resuelto el 8 dic (Bug 2 del reporte nuevo).
- ~~Bug 20: Números y colores del mapa de lecciones.~~ Resuelto el 8 dic (Bug 13 del reporte nuevo).
- ~~Bug 23: Título "Topografia : Planos" tiene espacio extra.~~ Resuelto el 8 dic.
- ~~Bug 24: Doble candado en notificación de lección desbloqueada.~~ Resuelto el 8 dic.
- ~~Bug 35: robots.txt y sitemap.xml no son reales (SPA).~~ Resuelto el 8 dic (Bug 68 del reporte nuevo).
- ~~Bug 36-37: Metadescripciones y títulos duplicados (SEO).~~ Resuelto el 8 dic (Bugs 28, 29 y 30).
- ~~Bug 38: JS/CSS sin comprimir en build.~~ Resuelto el 8 dic (Bug 31).

### Contenido
- Bug 16: Lecciones Iluminación (5.2) y Seguridad (5.4) tienen
  contradicciones texto/pseudocódigo.

### Funcionales menores
- Bug 30-31: Google edad/género (parcialmente mitigado en Bug 13). El registro normal ya pide edad, género y carrera (opcionales) y el alumno los edita en «Ajustes» (8 dic).
- Bug 43-44: Selector de rol no distingue gravedad (admin vs alumno).

### Simulador
- sandbox.html no es responsive. A <768px la barra superior requiere
  scroll horizontal. Priorizado para siguiente iteración.

### Foro, Ajustes y SEO (8 dic)
- Foro: no hay «respuesta solución» ni marca «(editado)» (necesitan una columna nueva); la lista muestra las 100 preguntas más recientes y dice el total.
- Foro: la guarda contra doble envío (10 s) y el límite de intentos de contraseña (5 fallos = 15 min) están en la memoria del servidor; se reinician con él.
- Ajustes: solo el alumno tiene pantalla de edición de perfil; maestro y admin no.
- `sitemap.xml` solo lista la portada; `robots.txt` no nombra los paneles privados (llevan `noindex`).
- «Referencias y fuentes» de las lecciones son citas en texto, sin enlaces; la norma NMX-C-407 se dejó fuera por posible sustitución.

### Panel de soporte (9 dic)
- Panel de soporte: la regla .sp-panel[hidden]{display:none} aplicada en la Decisión 2 hace que el panel aparezca sin animación de fade-in. Es cosmético; la animación de cierre sigue funcionando. Se puede restaurar con 'void panel.offsetWidth;' antes del requestAnimationFrame en soporte.js (fuera del alcance de esta entrega).

### Por qué
Estos bugs no afectan la funcionalidad principal ni la seguridad.
Se documentan para que el equipo los priorice post-entrega.
