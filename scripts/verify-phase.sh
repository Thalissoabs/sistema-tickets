#!/usr/bin/env bash
# Phase quality gate. Run from the repository root.
#
#   bash scripts/verify-phase.sh docs     # documentation-only phase
#   bash scripts/verify-phase.sh code     # API + web, no browser
#   bash scripts/verify-phase.sh browser  # code + Playwright + axe
#   bash scripts/verify-phase.sh all      # same as browser
#
# Browser gates assume the compose stack is running on :8080.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="${1:---all}"
BASE_URL="${E2E_BASE_URL:-http://localhost:8080}"

say() {
  printf '\n\033[1;36m== %s ==\033[0m\n' "$1"
}

fail() {
  printf '\n\033[1;31mGATE FALHOU: %s\033[0m\n' "$1" >&2
  exit 1
}

case "$MODE" in
  docs|code|browser|all) ;;
  *) fail "modo inválido: $MODE (use docs, code, browser ou all)" ;;
esac

cd "$ROOT"

say "Documentação: links e marcadores"
python - <<'PY'
import pathlib
import re
import sys

root = pathlib.Path(".")
missing = []
markers = []
for path in [pathlib.Path("README.md"), pathlib.Path("SECURITY.md"), *pathlib.Path("docs").rglob("*.md")]:
    text = path.read_text(encoding="utf-8")
    if "HERMES-CONTEXT-COMPRESSION" in text:
        markers.append(str(path))
    for target in re.findall(r"\]\(([^)]+)\)", text):
        if target.startswith(("http", "#", "mailto:")):
            continue
        candidate = (path.parent / target.split("#")[0]).resolve()
        if not candidate.exists():
            missing.append(f"{path}: {target}")
if missing:
    print("Links quebrados:")
    print("\n".join(missing))
    sys.exit(1)
if markers:
    print("Arquivos com marcador de compressão:")
    print("\n".join(markers))
    sys.exit(1)
print("Links e marcadores OK")
PY

say "Relatório HTML: estrutura e links"
python scripts/check-report.py

if [ "$MODE" = "docs" ]; then
  say "Gate de documentação aprovado"
  exit 0
fi

say "API: lint, typecheck e testes"
(
  cd api
  npm run lint
  npm run typecheck
  npm test
)

say "Web: lint, typecheck, testes e build"
(
  cd web
  npm run lint
  npm run typecheck
  npm test
  npm run build
)

if [ "$MODE" = "code" ]; then
  say "Gate de código aprovado (browser não executado)"
  exit 0
fi

say "Stack de navegador disponível"
status="$(curl -s -o .gate-health.json -w '%{http_code}' "$BASE_URL/api/v1/branding" || true)"
rm -f .gate-health.json
[ "$status" = "200" ] || fail "a stack não respondeu em ${BASE_URL} (HTTP ${status}); suba o compose antes do gate de navegador"

say "Playwright E2E"
(
  cd web
  E2E_BASE_URL="$BASE_URL" npm run e2e
)

say "axe WCAG 2.2 AA"
(
  cd web
  E2E_BASE_URL="$BASE_URL" npm run audit:axe
)

say "axe do relatório HTML"
(
  cd web
  npm run audit:report
)

printf '\n\033[1;32mGATE COMPLETO APROVADO (%s)\033[0m\n' "$MODE"
printf 'Lembrete: os testes E2E criam dados; rode o reset do demo antes da entrega.\n'
