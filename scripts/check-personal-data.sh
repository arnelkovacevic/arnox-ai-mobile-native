#!/usr/bin/env bash
# Provjera ličnih i okruženjskih vrijednosti u sadržaju koji ide u commit (indeks git-a).
# Ručno (radni direktorijum, praćeni fajlovi): npm run check:personal-data
# Pre-commit hook koristi --staged (sadržaj indeksa).
# Ne ispisuje sadržaj pogodaka, samo putanju i broj reda.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

# Fajlovi koji se namjerno preskaču:
#  - CLAUDE.md: lokalna bilješka, ostaje praćen do Faze 3 (uklanja se iz historije).
#  - ova skripta i hook: sadrže obrasce za pretragu.
SKIP=("CLAUDE.md" "scripts/check-personal-data.sh" ".githooks/pre-commit")

# Konkretne vrijednosti su razbijene u klase ([1], [a], ...) da se ovaj fajl ne bi sam pogodio.
PATTERNS='100\.122\.117\.41|100\.66\.115\.53|192\.168\.1\.130|\.ts\.net|tail79[1]958|macbook-pro-di-[a]rnel|[A-Za-z0-9._%+-]+@(gmail|icloud)\.com|/Users/|arnel[7]|89c8ede[c]-2e3d-406c-aca4-511cda17b2d0'

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

MODE="working-tree"
if [ "${1:-}" = "--staged" ]; then
  MODE="staged"
fi

if [ "$MODE" = "staged" ]; then
  # Sadržaj iz indeksa (ono što ide u commit). Koristi ga pre-commit hook.
  git checkout-index -a --prefix="$TMP/"
else
  # Praćeni i nepraćeni (ne-ignorisani) fajlovi iz radnog stabla, kopirani u TMP.
  git ls-files -z --cached --others --exclude-standard | while IFS= read -r -d "" f; do
    [ -f "$f" ] || continue
    mkdir -p "$TMP/$(dirname "$f")"
    cp "$f" "$TMP/$f"
  done
fi
for p in "${SKIP[@]}"; do rm -f "$TMP/$p"; done

# Izuzetak: javni kontakt e-mail autora, dozvoljen SAMO u README.md. Uklanja se samo iz kopije za skeniranje.
# Ista adresa u bilo kom drugom fajlu i dalje se prijavljuje.
if [ -f "$TMP/README.md" ]; then
  ALLOW='arnel\.kovacevic@icloud\.com' perl -pi -e 's/$ENV{ALLOW}//g' "$TMP/README.md"
fi

status=0

# 1) Obrasci: putanja i broj reda, bez sadržaja.
hits="$(cd "$TMP" && grep -rIn -E "$PATTERNS" . 2>/dev/null | cut -d: -f1,2 || true)"
if [ -n "$hits" ]; then
  echo "NAĐENE LIČNE VRIJEDNOSTI (putanja:red):"
  echo "$hits"
  status=1
fi

# 2) gitleaks, ako je instaliran (konfiguracija u .gitleaks.toml).
if command -v gitleaks >/dev/null 2>&1; then
  if ! gitleaks dir "$TMP" --config "$ROOT/.gitleaks.toml" --no-banner --redact --exit-code 1 >/dev/null 2>&1; then
    echo "gitleaks: nađen mogući tajni podatak (pokreni: gitleaks dir ... za detalje)."
    status=1
  fi
else
  echo "napomena: gitleaks nije instaliran, preskačem tu provjeru."
fi

if [ "$status" -eq 0 ]; then
  echo "check-personal-data: čisto."
fi
exit "$status"
