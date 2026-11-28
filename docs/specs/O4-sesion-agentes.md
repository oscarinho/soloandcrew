# O4 — Sesión de agentes: Claude Code, Codex y Grok Bot

- Módulo: Setup
- Agente / modelo: Óscar (sesión 1)
- Depende de: O1
- Te necesita: sí. Inicios de sesión y permisos.

## Objetivo

Los tres agentes ven el repo. Claude Code con tu Pro (sin `ANTHROPIC_API_KEY` si quieres gastar el plan). Codex conectado a GitHub, con entorno Cloud y revisión automática de PR. Grok Bot con GitHub conectado; entonces puedes decir «sí, crea las issues» (G3).

## Archivos a tocar

Ninguno en el repo.

## Criterio de terminado

`claude` y Codex autentican en tu Mac. Un PR nuevo puede recibir `@codex review`. Grok Bot tiene acceso de lectura/issues (sin permiso para fusionar).
