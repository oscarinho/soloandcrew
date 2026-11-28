# Claude Code

@AGENTS.md

## Modelos en Pro

- Esquema y migraciones (N1, N1b): `/model opusplan` (Opus planifica, Sonnet ejecuta). [model-config](https://code.claude.com/docs/en/model-config)
- Volumen (UI, API, correcciones): `/model sonnet`. Sonnet cubre la mayoría de tareas de código y cuesta menos que Opus. [costs](https://code.claude.com/docs/en/costs)
- No elijas Fable salvo que Óscar acepte créditos extra: en planes de suscripción Fable puede pedirse con usage credits. [model-config](https://code.claude.com/docs/en/model-config)

## Cupo

- Entre tarjetas no relacionadas: `/clear`. Si quieres recuperarla, `/rename` antes. [costs](https://code.claude.com/docs/en/costs)
- Si el hilo se alarga: `/compact`. [commands](https://code.claude.com/docs/en/commands)
- Antes de un cambio grande: `/plan`. [commands](https://code.claude.com/docs/en/commands)
- Revisa el uso con `/usage` (los suscriptores ven las barras del plan). [costs](https://code.claude.com/docs/en/costs)
- `/status` también muestra la asignación restante, según la guía de uso de Pro. [Usage](https://support.claude.com/en/articles/11145838)
- Si tienes `ANTHROPIC_API_KEY` en el entorno, Claude Code cobra API y no el cupo de Pro. Quítala para esta sesión. [Usage](https://support.claude.com/en/articles/11145838)
