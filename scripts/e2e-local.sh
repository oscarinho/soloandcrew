#!/usr/bin/env bash
# Pruebas E2E (Playwright) contra Supabase LOCAL. Nunca toca la base de la nube.
# Requisitos: Docker en marcha. Uso, desde la raíz del repo:
#   bash scripts/e2e-local.sh            (levanta Supabase, resetea con el seed, compila y prueba)
#   KEEP_DB=1 bash scripts/e2e-local.sh  (no resetea la base antes de probar)
# Reporte: e2e-report/html/index.html  ·  capturas: e2e-report/capturas/
# Compatible con bash 3.2 (macOS).
set -euo pipefail
SB="${SUPABASE_CLI:-npx --yes supabase@3.4.0}"

docker info >/dev/null 2>&1 || { echo "Docker no está en marcha. Abre Docker Desktop y vuelve a lanzar."; exit 1; }
[ -f AGENTS.md ] || { echo "Lánzalo desde la raíz del repo soloandcrew."; exit 1; }

$SB start -x realtime,imgproxy,edge-runtime,logflare,vector,studio,mailpit,supavisor
[ "${KEEP_DB:-0}" = 1 ] || $SB db reset

ENVF="$(mktemp)"
$SB status -o env > "$ENVF"
val() { grep "^$1=" "$ENVF" | head -1 | cut -d= -f2- | tr -d '"'; }
NEXT_PUBLIC_SUPABASE_URL="$(val API_URL)"
NEXT_PUBLIC_SUPABASE_ANON_KEY="$(val ANON_KEY)"
SUPABASE_TEST_SERVICE_ROLE_KEY="$(val SERVICE_ROLE_KEY)"
export NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_TEST_SERVICE_ROLE_KEY
rm -f "$ENVF"

npx playwright install chromium
mkdir -p e2e-report/capturas
# Las variables del proceso ganan a .env.local: el build de prueba apunta al Supabase local.
npx playwright test "$@"
