# Corrida larga de tarjetas

Una sola orden hace, por cada tarjeta de la cola, estos pasos:

1. Implementar.
2. Revisión independiente con la checklist.
3. Corregir los hallazgos.
4. Verificar en local.
5. Push y abrir el PR.
6. Esperar CI y corregir si queda en rojo.
7. Pasar a la siguiente tarjeta, apilada sobre la anterior.

    caffeinate -i bash scripts/run-cards.sh       # cola por defecto (ver abajo); caffeinate evita que el Mac se duerma
    CARDS="C2 C3b" bash scripts/run-cards.sh
    DRY_RUN=1 bash scripts/run-cards.sh           # ensayo sin llamar a claude ni hacer push

Cola por defecto, en orden: W1 E2 O7 (la cola de O6 ya está fusionada; para otra usa `CARDS`). Specs en `docs/specs/<ID>-*.md`.

Requisitos en el Mac:
- git, gh (con `gh auth login` hecho), claude y npm instalados.
- Estar en la raíz del repo, en main actualizado y con el árbol limpio.

Cómo se apilan las tarjetas:
- Cada tarjeta parte de la última tarjeta DONE de la cola que aún no esté fusionada, o de main si no hay ninguna.
- Si una tarjeta queda BLOCKED, se saltan solo las que dependen de ella. Las dependencias están en `dep_of`, dentro de `scripts/run-cards.sh`.
- Se fusiona de abajo hacia arriba, en el orden que imprime el resumen, con merge commit.

Cupo de Claude (plan Pro):
- Si una sesión toca el límite de uso, el script espera `LIMIT_WAIT_MIN` minutos (30) y reintenta la misma sesión, hasta `LIMIT_RETRIES` veces (12, unas 6 h).
- Si aun así se agota, la cola para con un aviso. Relanzar el mismo comando retoma la tarjeta en la etapa donde quedó.
- Para gastar menos cupo: `REVIEW_ROUNDS=1` (por defecto) y modelos `sonnet` (por defecto). `IMPL_MODEL` y `REVIEW_MODEL` permiten cambiarlos.

Otros ajustes por variable de entorno: `FIX_ATTEMPTS` (2), `CI_ATTEMPTS` (3), `MAX_TURNS` (150).
Para parar: crear el archivo `.agent-logs/STOP`. Para reanudar: lanzar el mismo comando.

Migraciones:
- El agente nunca las aplica a la nube.
- Si alguna tarjeta terminada trae migraciones, el resumen final lo dice y deja en las tareas `npx supabase db push --remote`, que se ejecuta desde main después de fusionar.

Lo que tiene que hacer una persona queda en `.agent-logs/TAREAS-OSCAR.md` (ignorado por git) y se imprime al final.
Solo Óscar fusiona.

Dónde vive cada cosa:
- `docs/agent/prompts`: plantillas de las tres sesiones.
- `docs/agent/CHECKLIST-REVISION.md`: checklist de la revisión.
- `docs/agent/cards/<ID>.md`: decisiones por tarjeta (opcional).
- `docs/specs`: specs.

Para añadir una tarjeta: escribe su spec y añade sus líneas en `branch_of`, `dep_of` y `title_of` de `scripts/run-cards.sh`.
