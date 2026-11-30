#!/usr/bin/env bash
# Corrige un PR cuyo CI falló solo porque lib/supabase/types.ts no coincide con el esquema.
# Uso: bash scripts/fix-pr-types.sh <número-de-PR>
# Hace checkout del PR, espera sus checks y, si falló un job, intenta bajar el artefacto
# types-generated de esa corrida. Si lo hay, lo copia a lib/supabase/types.ts, hace commit
# y push al mismo PR. Si el fallo es otro, muestra el final del log y termina con error.
# Requisitos: git y gh (con gh auth login). Compatible con bash 3.2. Nunca hace push a main.
set -euo pipefail

TYPES_FILE="lib/supabase/types.ts"
ARTIFACT="types-generated"

die() { echo "fix-pr-types: $*" >&2; exit 1; }

[ "$#" -eq 1 ] || die "uso: bash scripts/fix-pr-types.sh <número-de-PR>"
PR="$1"
case "$PR" in
  '' | *[!0-9]*) die "el número de PR debe ser un entero: $PR" ;;
esac
command -v gh >/dev/null 2>&1 || die "falta gh"
command -v git >/dev/null 2>&1 || die "falta git"
cd "$(git rev-parse --show-toplevel)"
if ! git diff --quiet || ! git diff --cached --quiet; then
  die "hay cambios sin commitear; limpia el árbol antes"
fi

gh pr checkout "$PR"
BRANCH="$(git branch --show-current)"
case "$BRANCH" in
  '' | main | master) die "la rama del PR es '$BRANCH'; no hago push ahí" ;;
esac

if gh pr checks "$PR" --watch --fail-fast; then
  echo "fix-pr-types: los checks del PR #$PR están en verde; nada que hacer."
  exit 0
fi

SHA="$(git rev-parse HEAD)"
# Con --fail-fast la corrida puede seguir en curso (otros jobs): espera a que termine.
for id in $(gh run list --branch "$BRANCH" --commit "$SHA" --json databaseId --jq '.[].databaseId'); do
  gh run watch "$id" >/dev/null 2>&1 || true
done
RUN_ID="$(gh run list --branch "$BRANCH" --commit "$SHA" --status failure --limit 1 \
  --json databaseId --jq '.[0].databaseId // empty')"
[ -n "$RUN_ID" ] || die "no encontré una corrida fallida de Actions para $SHA (¿falló un check externo, como Vercel?)"

TMP="$(mktemp -d "${TMPDIR:-/tmp}/fix-pr-types.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

if ! gh run download "$RUN_ID" -n "$ARTIFACT" -D "$TMP" >/dev/null 2>&1 || [ ! -f "$TMP/types.generated.ts" ]; then
  echo "fix-pr-types: la corrida $RUN_ID no falló por types.ts. Últimas líneas del log:" >&2
  gh run view "$RUN_ID" --log-failed 2>&1 | tail -n 60 >&2 || true
  exit 1
fi

cp "$TMP/types.generated.ts" "$TYPES_FILE"
if git diff --quiet -- "$TYPES_FILE"; then
  die "el artefacto coincide con $TYPES_FILE; el fallo debe de ser otro (gh run view $RUN_ID --log-failed)"
fi

CARD="$(printf '%s\n' "$BRANCH" | sed -n 's|^card/\([^-]*\)-.*|\1|p')"
PREFIX="${CARD:+[$CARD] }"
git add -- "$TYPES_FILE"
git commit -m "${PREFIX}corrige: types.ts regenerado por CI (corrida $RUN_ID)"
git push origin "HEAD:refs/heads/$BRANCH"
echo "fix-pr-types: types.ts actualizado y subido a $BRANCH (PR #$PR)."
