# O6 — Cola larga sin intervención

- Módulo: Operación
- Agente / modelo: Claude Code / sonnet
- Depende de: O5
- Te necesita: fusionar y lanzar la corrida

## Objetivo

Dejar en el repo trece specs pequeñas y verificables con CI, y una corrida que las encadene sin intervención: U1, C1, C2, C3b, C4, M1a, M1b, B1a, B1b, K1, E1, P1, I1.

## Alcance

- Las specs nuevas en `docs/specs/`.
- `scripts/run-cards.sh`:
  - Cola por defecto nueva.
  - Apilado sobre la última tarjeta DONE sin fusionar; solo se saltan las tarjetas que dependen de una BLOCKED.
  - Espera y reintento al tocar el límite de uso de Claude.
  - Aviso de `npx supabase db push --remote` si hubo migraciones.
- Prompts de sesión: retoman el trabajo parcial.
- Checklist: datos de prueba solo en el seed y migraciones nunca a la nube desde un agente.
- `AGENTS.md`: reglas de las tarjetas de producto.
- `docs/agent/README.md` actualizado.

## Fuera de alcance

LinkedIn API, Gmail, Google o Microsoft Calendar, video, OAuth por usuario para MCP y Caja/cobros: son decisiones abiertas de Óscar.

## Criterios de aceptación (criterio de terminado)

`bash -n scripts/run-cards.sh` pasa. `DRY_RUN=1 bash scripts/run-cards.sh` recorre las 13 tarjetas. Lint, typecheck y test siguen en verde.
