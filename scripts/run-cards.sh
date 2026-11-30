#!/usr/bin/env bash
# Corrida larga v2 (Claude Code). UNA corrida por cola de tarjetas. Por cada tarjeta:
#   1) implementa (sesión nueva)  2) revisa (sesión nueva, checklist)  3) corrige hallazgos (sesión nueva)
#   4) verifica en local, hace push y abre el PR  5) espera CI (gh pr checks --watch) y, si falla,
#   lee gh run view --log-failed y corrige hasta CI_ATTEMPTS veces  6) sigue con la siguiente tarjeta.
# Nunca fusiona: solo Óscar fusiona. Todo lo que el agente necesita está en el repo (AGENTS.md, docs/specs, docs/agent).
#
# Uso:     caffeinate -i bash scripts/run-cards.sh         (cola por defecto; caffeinate evita que el Mac se duerma)
#          CARDS="C2 C3b" bash scripts/run-cards.sh
#          DRY_RUN=1 bash scripts/run-cards.sh             (ensayo: no llama a claude ni hace push)
# Parar:   touch .agent-logs/STOP      Reanudar: volver a lanzar (cada tarjeta recuerda su etapa)
# Límite de uso de Claude: el script espera LIMIT_WAIT_MIN minutos y reintenta la misma sesión,
#          hasta LIMIT_RETRIES veces; si se agota, para y al relanzar retoma donde quedó.
#          Reconoce también «You've hit your limit», «5-hour limit reached ∙ resets 8pm», etc., aunque
#          claude salga con código 0. Si la implementación no deja commits, espera y reintenta
#          NOCOMMIT_RETRIES veces (por si fue un corte de cupo con otro texto). Texto propio: LIMIT_PATTERN_EXTRA.
# Migraciones: el agente nunca las aplica a la nube; el resumen final te da el comando.
# Salida:  .agent-logs/TAREAS-OSCAR.md (lo único que tienes que hacer tú), un log por sesión y un resumen al final.
# Compatible con bash 3.2 (macOS).

set -u
# El script se copia y se re-ejecuta desde la copia: al cambiar de rama el original puede cambiar en disco.
if [ -z "${RUN_CARDS_COPY:-}" ]; then
  mkdir -p .agent-logs
  cp "$0" .agent-logs/run-cards.running.sh && RUN_CARDS_COPY=1 exec bash .agent-logs/run-cards.running.sh "$@"
fi
CARDS="${CARDS:-G2 C5 Z2 R1 A1 M2 M3}"
REVIEW_ROUNDS="${REVIEW_ROUNDS:-1}"   # rondas revisión -> corrección por tarjeta
FIX_ATTEMPTS="${FIX_ATTEMPTS:-2}"     # correcciones si falla la verificación local
CI_ATTEMPTS="${CI_ATTEMPTS:-3}"       # correcciones si CI queda en rojo
MAX_TURNS="${MAX_TURNS:-150}"         # turnos máximos por sesión
CHECKS_WAIT="${CHECKS_WAIT:-180}"     # segundos esperando a que CI registre checks tras el push
LIMIT_WAIT_MIN="${LIMIT_WAIT_MIN:-30}" # espera tras tocar el límite de uso de Claude
LIMIT_RETRIES="${LIMIT_RETRIES:-12}"  # reintentos tras el límite (12 x 30 min = 6 h)
NOCOMMIT_RETRIES="${NOCOMMIT_RETRIES:-2}" # reintentos si la implementación no deja commits (espera LIMIT_WAIT_MIN)
LIMIT_PATTERN_EXTRA="${LIMIT_PATTERN_EXTRA:-}" # regex extra (grep -E) para mensajes de cupo nuevos
DRY_RUN="${DRY_RUN:-0}"
LOGS=".agent-logs"
[ "$DRY_RUN" = 1 ] && LOGS=".agent-logs/ensayo"   # el ensayo no deja estado que afecte a la corrida real
TASKS="$LOGS/TAREAS-OSCAR.md"
DOCS=".agent-logs/agent-docs"   # copia de docs/agent: las ramas apiladas pueden no tenerlo
PROMPTS="$DOCS/prompts"

# --- Tarjetas: rama, dependencia real, título, spec y modelos ------------------------------
# Se apilan en el orden de CARDS: cada tarjeta parte de la última DONE aún sin fusionar, así
# types.ts y las migraciones nunca chocan. dep_of es la dependencia funcional: si quedó BLOCKED,
# la tarjeta se salta; las que no dependen de ella siguen.
branch_of() { case "$1" in
  U1) echo card/U1-portada-navegacion-perfil;; C1) echo card/C1-crm-esquema;; C2) echo card/C2-crm-ui;;
  C3b) echo card/C3b-tareas-y-hoy;; C4) echo card/C4-registrar-conversacion;;
  M1a) echo card/M1a-tokens-personales;; M1b) echo card/M1b-servidor-mcp;;
  B1a) echo card/B1a-brand-kit-esquema;; B1b) echo card/B1b-brand-kit-ui;;
  K1) echo card/K1-calendario;; E1) echo card/E1-piezas-de-contenido;; P1) echo card/P1-paginas;;
  I1) echo card/I1-importar-contactos-csv;;
  W1) echo card/W1-pizarra;; E2) echo card/E2-editor-de-diseno;;
  O7) echo card/O7-integracion-modulos;;
  S1) echo card/S1-endurecimiento-seguridad;;
  T1) echo card/T1-pruebas-e2e;; F1) echo card/F1-arreglos-e2e;; N5) echo card/N5-equipo-invitaciones;;
  G2) echo card/G2-proveedores-anthropic-google;; C5) echo card/C5-contenido-con-ia;;
  Z2) echo card/Z2-tablero-y-tareas;; M2) echo card/M2-mcp-propuestas;;
  R1) echo card/R1-indicadores-tareas;; A1) echo card/A1-trae-tu-ia-piloto;; M3) echo card/M3-mcp-oauth;;
  A2) echo card/A2-trae-tu-ia-lienzos;; L1) echo card/L1-markdown-obsidian-notion;; *) echo "";; esac; }
dep_of() { case "$1" in
  C1) echo U1;; C2) echo C1;; C3b) echo C2;; C4) echo C3b;; M1a) echo C3b;; M1b) echo M1a;;
  B1a) echo M1a;; B1b) echo B1a;; K1) echo C3b;; E1) echo K1;; P1) echo C1;; I1) echo C2;; E2) echo W1;; O7) echo E2;;
  F1) echo T1;; N5) echo F1;; G2) echo O7;; C5) echo G2;; Z2) echo O7;; M2) echo F1;;
  R1) echo C3b;; A1) echo R1;; M3) echo M2;; A2) echo A1;; L1) echo A2;; *) echo "";; esac; }
title_of() { case "$1" in
  U1) echo "[U1] Portada, navegación del espacio y perfil editable";;
  C1) echo "[C1] CRM: esquema, RLS y pruebas";; C2) echo "[C2] CRM: pantallas de Personas";;
  C3b) echo "[C3b] Tareas con fecha y vista Hoy";; C4) echo "[C4] Registrar conversación con siguiente paso";;
  M1a) echo "[M1a] Tokens personales para agentes";; M1b) echo "[M1b] Servidor MCP de solo lectura";;
  B1a) echo "[B1a] Brand kit: esquema, Storage y RLS";; B1b) echo "[B1b] Brand kit: pantalla Marca";;
  K1) echo "[K1] Calendario propio y descarga .ics";; E1) echo "[E1] Piezas de contenido con aprobación";;
  P1) echo "[P1] Páginas con búsqueda y etiquetas";; I1) echo "[I1] Importar contactos desde CSV";;
  W1) echo "[W1] Pizarra infinita con Excalidraw";;
  E2) echo "[E2] Editor de diseño con Konva";;
  O7) echo "[O7] Integración de módulos en la navegación";;
  S1) echo "[S1] Endurecimiento de seguridad";;
  T1) echo "[T1] Pruebas E2E";; F1) echo "[F1] Arreglos de los fallos E2E";;
  N5) echo "[N5] Equipo: invitaciones, roles y accesos";;
  G2) echo "[G2] Generación de texto con Anthropic y Google";;
  C5) echo "[C5] Borrador con IA desde Contenido";;
  Z2) echo "[Z2] Tarjetas del tablero enlazadas con Tareas";;
  M2) echo "[M2] MCP: proponer tareas desde Grok Bot o Claude";;
  R1) echo "[R1] Indicadores de tareas: ciclo, ritmo, límite y valor";;
  A1) echo "[A1] Trae tu IA en Contenido, Tareas y CRM";;
  M3) echo "[M3] MCP con OAuth para Claude web y Desktop";;
  A2) echo "[A2] Trae tu IA en Pizarra, Diseño y Documentos";;
  L1) echo "[L1] Importar y exportar Markdown (Obsidian y Notion)";;
  *) echo "[$1]";; esac; }
spec_of() { echo "docs/specs/$1-*.md"; }
impl_model_of() { echo "${IMPL_MODEL:-sonnet}"; }
review_model_of() { echo "${REVIEW_MODEL:-sonnet}"; }

# --- Permisos de las sesiones de Claude (se suman a .claude/settings.json) ---------------
SETTINGS_JSON=$(cat <<'JSON'
{"permissions":{
"allow":["Edit","Write","Bash(npm run *)","Bash(npm test *)","Bash(npm ci)","Bash(npm install *)",
"Bash(npx vitest *)","Bash(npx tsc *)","Bash(npx eslint *)","Bash(supabase migration new *)","Bash(npx supabase migration new *)",
"Bash(git status *)","Bash(git diff *)","Bash(git log *)","Bash(git show *)","Bash(git branch *)","Bash(git rev-parse *)",
"Bash(git merge-base *)","Bash(git fetch *)","Bash(git add *)","Bash(git commit *)","Bash(git restore *)","Bash(git ls-tree *)",
"Bash(git push -u origin card/*)","Bash(git push origin card/*)",
"Bash(gh pr create *)","Bash(gh pr view *)","Bash(gh pr list *)","Bash(gh pr checks *)",
"Bash(gh run list *)","Bash(gh run view *)","Bash(gh run download *)","Bash(mkdir *)","Bash(ls *)"],
"deny":["Bash(git push --force*)","Bash(git push -f*)","Bash(git push *--force*)","Bash(git push * -f *)","Bash(git push --delete *)",
"Bash(git push origin main*)","Bash(git push origin HEAD:main*)","Bash(git push * main)","Bash(git push * HEAD:main)","Bash(git push * refs/heads/main)",
"Bash(git reset --hard*)","Bash(git clean *)","Bash(git rebase *)",
"Bash(gh pr merge *)","Bash(gh pr close *)","Bash(gh pr review *)","Bash(gh pr comment *)","Bash(gh issue *)",
"Bash(gh repo *)","Bash(gh secret *)","Bash(gh variable *)","Bash(gh api *)","Bash(gh auth *)","Bash(gh workflow *)","Bash(gh release *)",
"Bash(supabase link *)","Bash(supabase login *)","Bash(supabase db push *)","Bash(npx supabase link *)","Bash(npx supabase db push *)",
"Bash(vercel *)","Bash(sudo *)","Bash(rm -rf *)","Bash(curl *)","Bash(wget *)",
"Read(./.env)","Read(./.env.local)","Read(./.env.*.local)","Read(~/.ssh/**)","Read(~/.aws/**)","Read(~/.config/gh/**)",
"Read(~/.supabase/**)","Read(~/.config/supabase/**)","Bash(supabase logout*)","Bash(npx supabase logout*)","Bash(supabase projects *)","Bash(npx supabase projects *)","Bash(supabase secrets *)","Bash(npx supabase secrets *)"]}}
JSON
)

# --- Utilidades ---------------------------------------------------------------------------
say() { printf '%s\n' "$*"; }
status_of() { cat "$LOGS/$1.status" 2>/dev/null || echo "SIN-ESTADO"; }
set_status() { printf '%s\n' "$2" >"$LOGS/$1.status"; }
stage_of() { cat "$LOGS/$1.stage" 2>/dev/null || echo none; }
set_stage() { printf '%s\n' "$2" >"$LOGS/$1.stage"; }
rank() { case "$1" in none) echo 0;; impl) echo 1;; review) echo 2;; pr) echo 3;; done) echo 4;; *) echo 0;; esac; }
stage_ge() { [ "$(rank "$(stage_of "$1")")" -ge "$(rank "$2")" ]; }
add_task() { printf -- '- %s\n' "$1" >>"$TASKS"; }
count_ahead() { git rev-list --count "origin/$1..HEAD" 2>/dev/null || echo 0; }

blocked() { # tarjeta motivo
  set_status "$1" "BLOCKED: $2"
  say "  !! $1 BLOCKED: $2"
  add_task "[$1] La tarjeta se detuvo: $2 | $LOGS/$1.*.log | revisar el log y relanzar (retoma donde quedó) | 5-10 min"
  return 1
}

render() { # plantilla tarjeta rama base [kind] [info]
  sed -e "s|{{CARD}}|$2|g" -e "s|{{BRANCH}}|$3|g" -e "s|{{BASE}}|$4|g" \
      -e "s|{{SPEC}}|$(spec_of "$2")|g" -e "s|{{KIND}}|${5:-}|g" -e "s|{{INFO}}|${6:-}|g" "$1"
}

QUOTA_HIT=0
LIMIT_HITS=0
# Mensajes de cupo agotado. ESTRICTO se usa aunque claude salga con 0 (solo en las últimas líneas);
# AMPLIO solo si sale con error.
LIMIT_RE_STRICT="Claude AI usage limit|usage limit reached|hit your (usage |session |weekly )?limit|limit reached.{0,12}reset|limit will reset|out of (extra )?usage|(5-hour|session|weekly|opus) limit|credit balance is too low"
LIMIT_RE_LOOSE="$LIMIT_RE_STRICT|usage limit|rate limit|limit reached|quota|credit balance|too many requests|overloaded"
if [ -n "$LIMIT_PATTERN_EXTRA" ]; then LIMIT_RE_STRICT="$LIMIT_RE_STRICT|$LIMIT_PATTERN_EXTRA"; LIMIT_RE_LOOSE="$LIMIT_RE_LOOSE|$LIMIT_PATTERN_EXTRA"; fi
is_limit_log() { # log rc -> 0 si el log parece un corte por cupo de Claude
  [ -s "$1" ] || return 1
  if [ "$2" -ne 0 ]; then tail -n 40 "$1" | grep -qiE "$LIMIT_RE_LOOSE"
  else tail -n 5 "$1" | grep -qiE "$LIMIT_RE_STRICT"; fi
}
claude_session() { # modelo nombre log   (prompt por stdin; sin tubería, para que QUOTA_HIT y LIMIT_HITS no se pierdan en un subshell)
  local prompt rc tries=0
  prompt="$(cat)"
  if [ "$DRY_RUN" = 1 ]; then say "  [ensayo] claude -p --model $1 --name $2"; return 0; fi
  while :; do
    claude -p "$prompt" --model "$1" --permission-mode acceptEdits --max-turns "$MAX_TURNS" \
      --name "$2" --settings "$SETTINGS_JSON" >"$3" 2>&1
    rc=$?
    is_limit_log "$3" "$rc" || return $rc
    [ $rc -eq 0 ] && rc=75   # salió con 0 pero era un corte de cupo
    LIMIT_HITS=$((LIMIT_HITS + 1)); tries=$((tries + 1))
    if [ "$tries" -gt "$LIMIT_RETRIES" ] || [ -e "$LOGS/STOP" ]; then QUOTA_HIT=1; return $rc; fi
    say "  límite de uso de Claude ($(date '+%H:%M')): espero $LIMIT_WAIT_MIN min y reintento ($tries/$LIMIT_RETRIES)"
    sleep $((LIMIT_WAIT_MIN * 60))
  done
}

gate() { # verificación local determinista (sin Docker)
  [ "$DRY_RUN" = 1 ] && return 0
  { npm run lint && npm run typecheck && npm test \
    && NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder npm run build; } >"$LOGS/$1.gate.log" 2>&1
}

fix_session() { # tarjeta rama base motivo archivo-de-detalle tag
  local card="$1" br="$2" base="$3" before after
  before="$(git rev-parse HEAD)"
  claude_session "$(impl_model_of "$card")" "$card-fix-$6" "$LOGS/$card.fix-$6.log" < <(render "$PROMPTS/fix.md" "$card" "$br" "$base" "$4" "$5")
  after="$(git rev-parse HEAD)"
  [ "$DRY_RUN" = 1 ] && return 0
  if [ "$before" = "$after" ]; then say "  aviso: la sesión de corrección no hizo commits ($6)"; return 1; fi
  return 0
}

is_merged() { # rama -> 0 si su PR está fusionado y no hay otro abierto
  local merged open
  merged="$(gh pr list --head "$1" --state merged --json number -q 'length' 2>/dev/null || echo 0)"
  open="$(gh pr list --head "$1" --state open --json number -q 'length' 2>/dev/null || echo 0)"
  [ "${merged:-0}" -gt 0 ] && [ "${open:-0}" -eq 0 ]
}

resolve_base() { # tarjeta -> la última tarjeta DONE anterior en CARDS aún sin fusionar, o main
  local c prev="" dep depbr
  for c in $CARDS; do
    [ "$c" = "$1" ] && break
    case "$(status_of "$c")" in
      DONE*) is_merged "$(branch_of "$c")" || prev="$(branch_of "$c")";;
    esac
  done
  dep="$(dep_of "$1")"
  if [ -z "$prev" ] && [ -n "$dep" ]; then # dependencia fuera de esta cola y aún abierta: se apila sobre ella
    depbr="$(branch_of "$dep")"
    if ! is_merged "$depbr" && git ls-remote --exit-code --heads origin "$depbr" >/dev/null 2>&1; then prev="$depbr"; fi
  fi
  echo "${prev:-main}"
}

dep_included() { # tarjeta base -> 0 si la dependencia está fusionada o contenida en la base
  local dep depbr
  dep="$(dep_of "$1")"; [ -z "$dep" ] && return 0
  [ "$DRY_RUN" = 1 ] && return 0
  depbr="$(branch_of "$dep")"
  is_merged "$depbr" && return 0
  git ls-remote --exit-code --heads origin "$depbr" >/dev/null 2>&1 || return 1
  git merge-base --is-ancestor "origin/$depbr" "origin/$2" 2>/dev/null
}

prepare_branch() { # rama base
  git fetch origin --prune --quiet || return 1
  if git show-ref --verify --quiet "refs/heads/$1"; then
    git switch --quiet "$1" || return 1
    git merge --ff-only --quiet "origin/$1" 2>/dev/null || true
  elif git ls-remote --exit-code --heads origin "$1" >/dev/null 2>&1; then
    git switch --quiet -c "$1" "origin/$1" || return 1
  else
    git switch --quiet -c "$1" "origin/$2" || return 1
  fi
}

wait_checks() { # pr: espera a que CI registre checks
  local waited=0 n
  [ "$DRY_RUN" = 1 ] && return 0
  while [ "$waited" -lt "$CHECKS_WAIT" ]; do
    n="$(gh pr checks "$1" --json name -q 'length' 2>/dev/null || echo 0)"
    [ "${n:-0}" -gt 0 ] && return 0
    sleep 10; waited=$((waited + 10))
  done
  return 1
}

# --- Una tarjeta, de principio a fin ------------------------------------------------------
run_card() {
  local card="$1" br base dep pr url review_file verdict r n sha runid attempt body rc
  br="$(branch_of "$card")"
  [ -z "$br" ] && { blocked "$card" "tarjeta desconocida"; return 1; }
  say ""; say "=== $card ($br)"
  dep="$(dep_of "$card")"
  if [ -n "$dep" ] && case "$(status_of "$dep")" in BLOCKED*) true;; *) false;; esac; then
    blocked "$card" "depende de $dep, que quedó bloqueada"; return 1
  fi
  git fetch origin --prune --quiet 2>/dev/null || true
  base="$(resolve_base "$card")"
  dep_included "$card" "$base" || { blocked "$card" "su dependencia $dep no está fusionada ni incluida en $base: pon $dep antes en CARDS"; return 1; }
  say "  base: $base"
  [ -n "$(git status --porcelain --untracked-files=no)" ] && { blocked "$card" "hay cambios sin commitear en el árbol de trabajo"; return 1; }
  if [ "$DRY_RUN" = 1 ]; then say "  [ensayo] git switch -c $br origin/$base"
  else prepare_branch "$br" "$base" || { blocked "$card" "no pude preparar la rama"; return 1; }; fi
  if [ "$DRY_RUN" != 1 ]; then npm ci --silent >"$LOGS/$card.npm.log" 2>&1 || { blocked "$card" "npm ci falló"; return 1; }; fi

  # 1) implementar
  if ! stage_ge "$card" impl; then
    say "  1/5 implementando"
    n=0
    while :; do
      claude_session "$(impl_model_of "$card")" "$card-impl" "$LOGS/$card.impl.log" < <(render "$PROMPTS/impl.md" "$card" "$br" "$base")
      [ "$QUOTA_HIT" = 1 ] && return 2
      [ "$DRY_RUN" = 1 ] && break
      [ "$(count_ahead "$base")" -gt 0 ] && break
      n=$((n + 1))
      if [ "$n" -gt "$NOCOMMIT_RETRIES" ] || [ -e "$LOGS/STOP" ]; then
        blocked "$card" "la implementación no dejó commits (fin del log: $(tail -n 3 "$LOGS/$card.impl.log" 2>/dev/null | tr '\n' ' ' | cut -c1-200))"; return 1
      fi
      cp "$LOGS/$card.impl.log" "$LOGS/$card.impl-nocommit-$n.log" 2>/dev/null || true
      say "  la implementación no dejó commits ($(date '+%H:%M')): puede ser falta de cupo; espero $LIMIT_WAIT_MIN min y reintento ($n/$NOCOMMIT_RETRIES)"
      sleep $((LIMIT_WAIT_MIN * 60))
    done
    set_stage "$card" impl
  fi

  # 2) revisar y 3) corregir
  if ! stage_ge "$card" review; then
    r=1; verdict="SIN-REVISION"
    while [ "$r" -le "$REVIEW_ROUNDS" ]; do
      say "  2/5 revisión independiente (ronda $r)"
      review_file="$LOGS/$card.review.md"; rm -f "$review_file"
      claude_session "$(review_model_of "$card")" "$card-review-$r" "$LOGS/$card.review-$r.log" < <(render "$PROMPTS/review.md" "$card" "$br" "$base")
      [ "$QUOTA_HIT" = 1 ] && return 2
      verdict="$(grep -o 'VEREDICTO: [A-Z]*' "$review_file" 2>/dev/null | tail -1 | sed 's/VEREDICTO: //')"
      [ "$DRY_RUN" = 1 ] && verdict="OK"
      [ -z "$verdict" ] && verdict="SIN-REVISION"
      cp "$review_file" "$LOGS/$card.review-$r.md" 2>/dev/null || true
      say "      veredicto: $verdict"
      [ "$verdict" = "CORREGIR" ] || break
      say "  3/5 corrigiendo hallazgos"
      fix_session "$card" "$br" "$base" "hallazgos de la revisión independiente" "$review_file" "r$r" || true
      [ "$QUOTA_HIT" = 1 ] && return 2
      r=$((r + 1))
    done
    [ "$verdict" = "SIN-REVISION" ] && add_task "[$card] La revisión independiente no produjo veredicto | $LOGS/$card.review-*.log | léela antes de fusionar | 10 min"
    echo "$verdict" >"$LOGS/$card.verdict"
    set_stage "$card" review
  fi

  # verificación local determinista
  n=0
  while ! gate "$card"; do
    n=$((n + 1))
    [ "$n" -gt "$FIX_ATTEMPTS" ] && { blocked "$card" "falla la verificación local tras $FIX_ATTEMPTS correcciones"; return 1; }
    say "  verificación local falló: corrección $n/$FIX_ATTEMPTS"
    { echo "Falló la verificación local (lint, typecheck, test, build). Últimas líneas:"; tail -n 120 "$LOGS/$card.gate.log"; } >"$LOGS/$card.gate-fail.txt"
    fix_session "$card" "$br" "$base" "falló la verificación local" "$LOGS/$card.gate-fail.txt" "gate$n" || true
    [ "$QUOTA_HIT" = 1 ] && return 2
  done

  # 4) push y PR
  if ! stage_ge "$card" pr; then
    say "  4/5 push y PR"
    if [ "$DRY_RUN" = 1 ]; then say "  [ensayo] git push -u origin $br; gh pr create --base $base --head $br"; set_stage "$card" pr
    else
      git push --quiet -u origin "$br" >"$LOGS/$card.push.log" 2>&1 || { blocked "$card" "git push falló"; return 1; }
      pr="$(gh pr list --head "$br" --state open --json number -q '.[0].number' 2>/dev/null)"
      if [ -z "$pr" ]; then
        body="$LOGS/$card.pr-final.md"
        { cat "$LOGS/$card.pr-body.md" 2>/dev/null || echo "Implementación automática de $card. Ver docs/specs."
          printf '\n---\nBase: %s. Revisión independiente: %s. ' "$base" "$(cat "$LOGS/$card.verdict" 2>/dev/null)"
          printf 'Generado por scripts/run-cards.sh; solo Óscar fusiona.\n'; } >"$body"
        url="$(gh pr create --base "$base" --head "$br" --title "$(title_of "$card")" --body-file "$body" 2>"$LOGS/$card.pr.log")" \
          || { blocked "$card" "gh pr create falló"; return 1; }
        say "  PR: $url"
      fi
      set_stage "$card" pr
    fi
  else
    [ "$DRY_RUN" != 1 ] && git push --quiet -u origin "$br" >"$LOGS/$card.push.log" 2>&1
  fi

  # 5) CI
  if [ "$DRY_RUN" = 1 ]; then say "  [ensayo] gh pr checks --watch; gh run view --log-failed"; set_status "$card" "DONE (ensayo)"; set_stage "$card" "done"; return 0; fi
  pr="$(gh pr list --head "$br" --state open --json number -q '.[0].number' 2>/dev/null)"
  url="$(gh pr view "$pr" --json url -q .url 2>/dev/null)"
  attempt=0
  while :; do
    say "  5/5 esperando CI del PR #$pr"
    wait_checks "$pr" || { blocked "$card" "CI no registró checks en $CHECKS_WAIT s (revisa Actions)"; return 1; }
    gh pr checks "$pr" --watch --fail-fast --interval 15 >"$LOGS/$card.ci.log" 2>&1; rc=$?
    [ "$rc" -eq 0 ] && break
    attempt=$((attempt + 1))
    [ "$attempt" -gt "$CI_ATTEMPTS" ] && { blocked "$card" "CI sigue en rojo tras $CI_ATTEMPTS correcciones ($url)"; return 1; }
    sha="$(git rev-parse HEAD)"
    runid="$(gh run list --branch "$br" --commit "$sha" --json databaseId,conclusion -q '[.[]|select(.conclusion=="failure")][0].databaseId' 2>/dev/null)"
    if [ -z "$runid" ] || [ "$runid" = "null" ]; then
      add_task "[$card] Un check falla fuera de GitHub Actions (p. ej. Vercel) | $url | mira el detalle del check | 5 min"
      blocked "$card" "falló un check que no es de Actions ($url)"; return 1
    fi
    say "      CI en rojo (corrida $runid): corrección $attempt/$CI_ATTEMPTS"
    { echo "CI en rojo. Id de la corrida: $runid. Últimas líneas de gh run view --log-failed:"
      gh run view "$runid" --log-failed 2>&1 | tail -n 200; } >"$LOGS/$card.ci-fail.txt"
    fix_session "$card" "$br" "$base" "CI en rojo en el PR #$pr" "$LOGS/$card.ci-fail.txt" "ci$attempt" || true
    [ "$QUOTA_HIT" = 1 ] && return 2
    gate "$card" || say "      aviso: la verificación local sigue fallando; se empuja igual para que CI decida"
    git push --quiet origin "$br" >"$LOGS/$card.push.log" 2>&1 || { blocked "$card" "git push falló"; return 1; }
    sleep 20
  done
  set_status "$card" "DONE $url"; set_stage "$card" "done"
  say "  OK $card -> $url"
}

# --- Programa principal -------------------------------------------------------------------
mkdir -p "$LOGS"
touch "$TASKS"
grep -qx '.agent-logs/' .git/info/exclude 2>/dev/null || echo '.agent-logs/' >>.git/info/exclude

if [ "$DRY_RUN" != 1 ]; then
  for c in git gh claude npm; do command -v "$c" >/dev/null 2>&1 || { say "Falta '$c' en el PATH."; exit 1; }; done
  gh auth status >/dev/null 2>&1 || { say "gh no está autenticado: ejecuta 'gh auth login' una vez."; exit 1; }
fi
[ -d docs/agent/prompts ] || { say "Falta docs/agent. ¿Estás en la raíz del repo, con la rama O5 fusionada en main?"; exit 1; }
rm -rf "$DOCS"; mkdir -p "$DOCS"; cp -R docs/agent/. "$DOCS"/
[ -n "$(git status --porcelain --untracked-files=no)" ] && { say "Hay cambios sin commitear. Haz commit o stash y relanza."; exit 1; }

START_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
EXIT=0
for card in $CARDS; do
  if [ -e "$LOGS/STOP" ]; then say "STOP encontrado: paro."; EXIT=4; break; fi
  case "$(status_of "$card")" in DONE*) say "$card ya estaba DONE: la salto."; continue;; esac
  rm -f "$LOGS/$card.status"
  run_card "$card"; rc=$?
  if [ "$rc" -eq 2 ]; then
    set_status "$card" "BLOCKED: límite del plan de Claude"
    add_task "[$card] Se alcanzó el límite de uso de Claude | $LOGS/$card.*.log | espera a que se renueve y relanza el mismo comando (retoma donde quedó) | 0 min"
    say "!! Límite de uso de Claude. Paro la cola; relanza luego el mismo comando."; EXIT=3; break
  fi
done
git switch --quiet "$START_BRANCH" 2>/dev/null || true

# --- Resumen ------------------------------------------------------------------------------
say ""; say "================ RESUMEN ================"
for card in $CARDS; do say "$card: $(status_of "$card")"; done
say ""
ORDER=""
for card in $CARDS; do case "$(status_of "$card")" in DONE*) ORDER="$ORDER $card";; esac; done
say "Fusiona tú, de abajo hacia arriba y con merge commit, en este orden:${ORDER:- (ninguna tarjeta terminó)}"
say "Antes activa 'Automatically delete head branches' para que GitHub reencauce los PR apilados."
MIGS=""
for card in $ORDER; do
  [ -n "$(git diff --name-only --diff-filter=A "origin/main...origin/$(branch_of "$card")" -- supabase/migrations 2>/dev/null)" ] && MIGS="$MIGS $card"
done
if [ -n "$MIGS" ]; then
  say ""
  say "Traen migraciones nuevas:$MIGS. El agente NO las aplica a la nube. Cuando las fusiones, desde la raíz del repo en main actualizado:"
  say "    npx supabase db push --remote"
  add_task "[O6] Tras fusionar$MIGS: npx supabase db push --remote (desde main actualizado) | terminal | sin esto producción no tiene las tablas nuevas | 5 min"
fi
say ""
say "Cupo de Claude: si se toca el límite, el script espera $LIMIT_WAIT_MIN min y reintenta solo (hasta $LIMIT_RETRIES veces); si aun así para, relanza el mismo comando y retoma donde quedó."
[ "$LIMIT_HITS" -gt 0 ] && say "En esta corrida se tocó el límite $LIMIT_HITS vez/veces."
say ""
if [ -s "$TASKS" ]; then say "Lo que te toca a ti ($TASKS):"; awk '!seen[$0]++' "$TASKS"; else say "Nada pendiente para ti."; fi
exit "$EXIT"
