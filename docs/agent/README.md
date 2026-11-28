# Corrida larga de tarjetas

Una sola orden hace, por cada tarjeta de la cola: implementar, revisión independiente con checklist, corregir, verificar en local, push, abrir el PR, esperar CI (y corregir si queda en rojo) y pasar a la siguiente tarjeta apilada.

    bash scripts/run-cards.sh                     # cola por defecto: N1b-fix N4 N2
    CARDS="N4 N2" bash scripts/run-cards.sh
    DRY_RUN=1 bash scripts/run-cards.sh           # ensayo sin llamar a claude ni hacer push

Requisitos en el Mac: git, gh (con "gh auth login" hecho), claude y npm, y estar en la raíz del repo con el árbol limpio.
Parar: crear el archivo .agent-logs/STOP. Reanudar: lanzar el mismo comando (cada tarjeta recuerda su etapa).
Ajustes por variable de entorno: REVIEW_ROUNDS (1), FIX_ATTEMPTS (2), CI_ATTEMPTS (3), MAX_TURNS (150), IMPL_MODEL (sonnet), REVIEW_MODEL.

Lo que tiene que hacer una persona queda en .agent-logs/TAREAS-OSCAR.md (ignorado por git) y se imprime al final.
Solo Óscar fusiona. Los PR se fusionan de abajo hacia arriba con merge commit.

Dónde vive cada cosa: docs/agent/prompts (plantillas de las tres sesiones), docs/agent/CHECKLIST-REVISION.md, docs/agent/cards/<ID>.md (decisiones por tarjeta), docs/specs (specs).
Para añadir una tarjeta: un archivo en docs/agent/cards, y sus líneas en branch_of, dep_of y title_of de scripts/run-cards.sh.
