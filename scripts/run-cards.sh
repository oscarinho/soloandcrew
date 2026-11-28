#!/usr/bin/env bash
# Corrida larga: una tarjeta por sesión NUEVA de agente, sin pedir input.
# Uso (desde la raíz del repo, en tu Mac):
#   AGENT=claude CARDS="N1b N3"  scripts/run-cards.sh
#   AGENT=codex  CARDS="N4 N2"   scripts/run-cards.sh
#   DRY_RUN=1 ...                 muestra qué haría, sin llamar al agente
# Para parar entre tarjetas: touch .agent-logs/STOP
# Compatible con bash 3.2 (el de macOS).
set -u

AGENT="${AGENT:-claude}"
CARDS="${CARDS:-N1b N3}"
DRY_RUN="${DRY_RUN:-0}"
MAX_TURNS="${MAX_TURNS:-150}"   # solo Claude; ajústalo si una tarjeta se queda corta

ROOT="$(git rev-parse --show-toplevel)" || exit 1
cd "$ROOT" || exit 1
LOGS="$ROOT/.agent-logs"
mkdir -p "$LOGS"
# Logs y estados locales: que git no los vea (sin tocar el .gitignore del repo).
grep -qxF '.agent-logs/' .git/info/exclude 2>/dev/null || echo '.agent-logs/' >> .git/info/exclude
grep -qxF 'propuesto/' .git/info/exclude 2>/dev/null || echo 'propuesto/' >> .git/info/exclude
# Permisos del proyecto para que la corrida no se detenga a pedir confirmaciones.
if [ ! -f .claude/settings.json ] && [ -f propuesto/.claude/settings.json ]; then
  mkdir -p .claude && cp propuesto/.claude/settings.json .claude/settings.json
fi

# --- Datos por tarjeta (funciones, no arrays asociativos: bash 3.2) -------------
branch_of() {
  case "$1" in
    N1|N1fix) echo "card/N1-migracion-nucleo" ;;
    N1b)   echo "card/N1b-rls-por-rol" ;;
    N2)    echo "card/N2-login-google" ;;
    N3)    echo "card/N3-bandeja-aprobaciones" ;;
    N4)    echo "card/N4-pruebas-rls" ;;
    *)     echo "" ;;
  esac
}
dep_of() {   # tarjeta de la que depende (la más cercana)
  case "$1" in
    N1b) echo "N1fix" ;;
    N2)  echo "N1fix" ;;
    N3)  echo "N1b" ;;
    N4)  echo "N1b" ;;
    *)   echo "" ;;
  esac
}
title_of() {
  case "$1" in
    N1fix) echo "[N1] correcciones" ;;
    N1b) echo "[N1b] RLS por rol" ;;
    N2)  echo "[N2] Login con Google y layout base" ;;
    N3)  echo "[N3] Bandeja de Aprobaciones" ;;
    N4)  echo "[N4] Pruebas RLS por rol" ;;
  esac
}
model_of() {  # solo Claude
  case "$1" in
    N1b) echo "opus" ;;     # seguridad/RLS: vale el modelo fuerte
    N1fix) echo "sonnet" ;;
    *)   echo "sonnet" ;;
  esac
}
notes_of() {
  case "$1" in
    N1b) cat <<'TXT'
Decisiones ya tomadas para N1b (no preguntes):
- Además de las políticas, crea en la MISMA migración nueva:
  a) función security definer `public.create_workspace(p_name text)` que, para auth.uid(), crea workspace + membership owner activa + audit_event, y devuelve el id del workspace. EXECUTE solo para authenticated.
  b) función security definer `public.decide_change_proposal(p_proposal uuid, p_approve boolean)`: solo owner, o employee con approval_delegation vigente (revoked_at null, valid_from <= now() < valid_until) para ese proposal_type. No puede decidir quien propuso. Actualiza status/decided_by/decided_at e inserta el audit_event (persona o agente, membresía, concesión). EXECUTE solo para authenticated.
  c) trigger que impida degradar o revocar al último owner activo de un workspace.
  d) comparaciones de proposal_type siempre en minúsculas; añade check de minúsculas si hace falta.
- Identidad del agente: claim del JWT `agent_grant_id`. Si existe, los permisos efectivos son la intersección del miembro y de la concesión (agent_grant no revocado, no vencido, scope necesario). Documenta el claim en el cuerpo del PR.
- Grants: cada tabla/función nueva lleva su GRANT explícito (Supabase no expone tablas nuevas por defecto). anon nunca recibe nada.
- No edites la migración de N1 ni la de grants. Solo migraciones nuevas. No cambies supabase/seed.sql salvo lo mínimo.
TXT
    ;;
    N3) cat <<'TXT'
Decisiones ya tomadas para N3 (no preguntes):
- Aprobar o rechazar SOLO llama a la función `public.decide_change_proposal` de N1b (RPC con la sesión del usuario). El cliente no puede escribir en audit_event.
- No cambies migraciones ni políticas. Si falta algo en la base, anótalo en el cuerpo del PR y márcalo BLOCKED.
TXT
    ;;
    N4) cat <<'TXT'
Decisiones ya tomadas para N4 (no preguntes):
- Pruebas con vitest en tests/rls-roles.test.ts (los 8 casos de G4) usando supabase-js contra la base local de CI.
- Variables que CI exporta en el job `db`: SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_ROLE_KEY, SUPABASE_TEST_JWT_SECRET, SUPABASE_TEST_DB_URL. Si faltan, las pruebas se saltan (describe.skipIf) para que el job `check` siga verde.
- Los usuarios del seed no tienen contraseña: firma tus propios JWT con SUPABASE_TEST_JWT_SECRET (sub = id del seed, role = authenticated; para agentes añade agent_grant_id).
- No borres filas para limpiar: audit_event es inmutable. Cada prueba que escriba debe revertirse (transacción por SQL directo) o usar datos propios únicos.
- Aquí no hay Docker: no puedes correr las pruebas localmente. Valida con CI y reporta el resultado real. Si una prueba falla, NO relajes políticas: descríbelo en el PR y márcalo BLOCKED.
TXT
    ;;
    N2) cat <<'TXT'
Decisiones ya tomadas para N2 (no preguntes):
- Primer login: llama por RPC a `public.create_workspace` (de N1b) si el usuario no tiene membresía activa. No uses ni pidas la service role key.
- El login real con Google necesita que Óscar configure el cliente OAuth y Supabase (tareas T-10 a T-12 de TAREAS-OSCAR.md). Implementa y deja pruebas unitarias; en el PR di claramente que la prueba con Google real queda pendiente de esas tareas. Esto NO es motivo para marcar BLOCKED: marca DONE con esa nota.
- No toques migraciones ni políticas.
TXT
    ;;
  esac
}

status_of() { [ -f "$LOGS/$1.status" ] && head -1 "$LOGS/$1.status" || echo ""; }

build_prompt() {  # $1 = tarjeta, $2 = base (rama o main), $3 = tarjeta/PR base o vacío
  local card="$1" base="$2" br; br="$(branch_of "$card")"
  if [ "$card" = "N1fix" ]; then
  cat <<TXT
Eres el agente que corrige el PR #2 ([N1] Migración núcleo multiusuario) del repo soloandcrew. Trabajas sin supervisión: nadie contestará preguntas.

1. git fetch origin && git switch ${br} && git pull --ff-only. Lee AGENTS.md.
2. La carpeta propuesto/ (en la raíz del repo, sin commitear) trae archivos ya probados. Cópialos a la misma ruta relativa: .github/workflows/ci.yml, supabase/migrations/20261128150000_grants_data_api.sql, lib/supabase/types.ts (reemplaza el escrito a mano), .claude/settings.json (si no existe ya), scripts/run-cards.sh. Aplica propuesto/config-auto-expose.patch con git apply. NO copies deploy-migrations.yml. No edites la migración 20261128142458_nucleo_multiusuario.sql.
3. En AGENTS.md cambia el comando de tipos por: supabase gen types typescript --schema public > lib/supabase/types.ts, y añade una línea: "CI regenera types.ts y falla si difiere; si falla, baja el artefacto types-generated de la corrida (gh run download <run-id> -n types-generated) y cópialo a lib/supabase/types.ts".
4. Verifica: npm run lint, npm run typecheck, npm test, npm run build (NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 y NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder). Sin Docker: no corras supabase start.
5. Un solo commit "[N1] Grants explícitos, types.ts generado y CI con Supabase". git push origin ${br} (misma rama; NO abras otro PR). gh pr checks ${br} --watch; si falla, gh run view --log-failed, corrige, push; máximo 2 rondas.
6. Escribe .agent-logs/N1fix.status: "DONE <url del PR #2>" o "BLOCKED <motivo>". Lo que solo Óscar pueda hacer, como línea en .agent-logs/TAREAS-NUEVAS.md ("- [N1fix] qué | dónde | por qué").

Reglas duras: no fusiones, no push a main, no --force, nada contra la nube (supabase link/db push), no secretos. Respuesta final: 3 líneas.
TXT
    return 0
  fi
  cat <<TXT
Eres el agente de la tarjeta ${card} del repo soloandcrew. Trabajas sin supervisión: nadie contestará preguntas. Si dudas, elige la opción más segura y anótala en el cuerpo del PR.

1. Lee AGENTS.md, CLAUDE.md y docs/specs/${card}-*.md. De G4 y del resto lee solo lo que esa spec nombre. No leas el repo entero.
2. git fetch origin. Crea la rama ${br} desde origin/${base}. (Si ${br} ya existe, continúa sobre ella.)
3. Implementa SOLO ${card}. No reescribas lo que ya funciona ni reformatees archivos ajenos.
4. Verifica en local: npm run lint, npm run typecheck, npm test y npm run build (para build usa NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 y NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder). Esta máquina no tiene Docker: NO ejecutes supabase start ni db reset; esa verificación la hace el job db de CI.
5. git push -u origin ${br}. Abre el PR con: gh pr create --base ${base} --title "$(title_of "$card")" y un cuerpo con: qué cambió, cómo probarlo, "Apilado sobre: ${base}" cuando base no sea main, y una sección "Necesita a Óscar" (o "nada").
6. gh pr checks --watch hasta que terminen. Si falla algo: gh run view --log-failed, corrige, haz push. Máximo 2 rondas de corrección. Si el job db dice que types.ts no coincide, baja el artefacto: gh run download <run-id> -n types-generated -D /tmp/tg, cópialo a lib/supabase/types.ts y haz push.
7. Escribe en .agent-logs/${card}.status UNA línea: "DONE <url del PR>" o "BLOCKED <motivo en una frase>". Lo que solo Óscar pueda hacer (cuentas, llaves, consolas externas) añádelo como líneas en .agent-logs/TAREAS-NUEVAS.md con formato "- [${card}] qué | dónde | por qué". Nunca escribas secretos en ningún archivo, PR o log.

Reglas duras (de AGENTS.md): no fusiones ningún PR, no hagas push a main, no uses --force, no ejecutes supabase link, db push ni nada contra la nube, no toques secretos ni variables de GitHub/Vercel. Una tarjeta, un PR. Respuesta final: 3 líneas máximo (estado, URL del PR, pendientes para Óscar).

$(notes_of "$card")
TXT
}

run_agent() {  # $1 = tarjeta, lee el prompt de stdin
  local card="$1" log="$LOGS/$1.log"
  if [ "$DRY_RUN" = "1" ]; then echo "[dry-run] ${AGENT} sesión nueva para ${card}"; cat >/dev/null; return 0; fi
  case "$AGENT" in
    claude)
      # -p = una sesión nueva y sin interacción. acceptEdits + allowlist de .claude/settings.json:
      # lo que no esté permitido se NIEGA (no se queda esperando).
      claude -p "$(cat)" --model "$(model_of "$card")" --permission-mode acceptEdits \
        --max-turns "$MAX_TURNS" --name "card-${card}" >"$log" 2>&1 ;;
    codex)
      # exec = sin interacción. --approve-for-me = revisión automática de aprobaciones + sandbox workspace-write.
      # La red hace falta para git push / gh / npm.
      codex exec --approve-for-me -c 'sandbox_workspace_write.network_access=true' - >"$log" 2>&1 ;;
    *) echo "AGENT debe ser claude o codex"; exit 2 ;;
  esac
}

# --- Bucle ---------------------------------------------------------------------
for card in $CARDS; do
  [ -f "$LOGS/STOP" ] && { echo "STOP encontrado. Termino."; break; }
  br="$(branch_of "$card")"; dep="$(dep_of "$card")"
  [ -z "$br" ] && { echo "Tarjeta desconocida: $card"; continue; }

  if [ "$(status_of "$card" | cut -d' ' -f1)" = "DONE" ]; then
    echo "[$card] ya estaba DONE, la salto."; continue
  fi

  # Si una dependencia quedó BLOCKED en esta corrida, no tiene sentido seguir con esta.
  if [ -n "$dep" ] && [ "$(status_of "$dep" | cut -d' ' -f1)" = "BLOCKED" ]; then
    echo "BLOCKED dependencia $dep" > "$LOGS/$card.status"
    echo "[$card] saltada: depende de $dep, que está BLOCKED."; continue
  fi

  git fetch origin --quiet
  # Base: main si la dependencia ya se fusionó; si no, la rama de la dependencia (PR apilado).
  base="main"
  if [ -n "$dep" ]; then
    depbr="$(branch_of "$dep")"
    state="$(gh pr view "$depbr" --json state -q .state 2>/dev/null || echo "")"
    if [ "$state" = "MERGED" ]; then
      base="main"
    elif git ls-remote --exit-code --heads origin "$depbr" >/dev/null 2>&1; then
      base="$depbr"
    else
      echo "BLOCKED la rama de la dependencia $dep ($depbr) no existe en origin" > "$LOGS/$card.status"
      echo "[$card] saltada: no existe $depbr."; continue
    fi
  fi

  echo "[$card] base=$base agente=$AGENT $(date '+%H:%M')"
  rm -f "$LOGS/$card.status"   # que un estado viejo no se confunda con el de esta corrida
  build_prompt "$card" "$base" "$dep" | run_agent "$card"
  rc=$?
  st="$(status_of "$card")"
  echo "[$card] terminó rc=$rc estado='${st:-sin estado}'"
  if [ -z "$st" ] && [ "$DRY_RUN" != "1" ]; then
    echo "Sin archivo de estado: probablemente se acabó el cupo del plan o falló el agente. Revisa $LOGS/$card.log. Paro la cola."
    break
  fi
done

echo "--- Resumen ---"
for card in $CARDS; do echo "$card: $(status_of "$card")"; done
[ -f "$LOGS/TAREAS-NUEVAS.md" ] && { echo "--- Tareas nuevas para Óscar ---"; cat "$LOGS/TAREAS-NUEVAS.md"; }
