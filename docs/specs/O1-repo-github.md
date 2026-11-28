# O1 — Repo privado y protección de main

- Módulo: Setup
- Agente / modelo: Óscar (sesión 1, viernes noche, junto con O2–O4)
- Depende de: ninguna
- Te necesita: sí. Grok Bot no puede crear el repo.

## Objetivo

Crear el repositorio privado `soloandcrew` en GitHub y proteger `main`: solo entra código por PR con CI verde.

## Archivos a tocar

Ninguno de aplicación. En GitHub: el repo y la regla de la rama `main` (requiere PR; opcionalmente exigir el check `lint-typecheck-test` cuando C3 ya haya fusionado el workflow).

## Criterio de terminado

El repo existe y es privado. `main` no acepta push directo. Óscar es quien fusiona.
