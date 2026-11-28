# B1b — Brand kit: pantalla Marca

- Módulo: Brand kit
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: B1a
- Te necesita: solo fusionar

## Objetivo

En `/espacio/marca` el dueño define y aprueba colores, tipografías, logos y voz.

## Alcance

- Vista de la versión aprobada: muestras de color, tipografías aplicadas a un titular y un párrafo de ejemplo con `font-family` y respaldo del sistema (sin cargar fuentes externas nuevas), logos con URL firmada de 1 hora, y voz con ejemplos y palabras que evitar.
- Editor del borrador (se crea copiando la aprobada si no existe): añadir, quitar o renombrar colores con `input type=color`; tipografías de una lista corta; voz; ejemplos y lista de cosas a evitar. Validación en servidor reutilizando el formato de B1a.
- Subida de logos desde el navegador con la sesión del usuario a `brand-assets/<workspace_id>/logos/<uuid>.<ext>`, y guardar la ruta en el borrador. Tipos y tamaño validados antes de subir.
- Botón «Aprobar versión» visible para quien puede aprobar (la RPC decide).
- `lib/nav.ts`: Marca pasa a `ready: true`.

## Fuera de alcance

Editor de diseño, plantillas, generación con IA, fuentes personalizadas.

## Criterios de aceptación (criterio de terminado)

El owner crea un borrador con dos colores, una tipografía, un logo y la voz, lo aprueba y lo ve como versión vigente. El viewer solo ve la aprobada.

## Pruebas obligatorias

Unitarias de validación (hex, lista de tipografías, extensión y tamaño de archivo, ruta generada siempre bajo el workspace) y del armado del borrador a partir de la versión aprobada.
