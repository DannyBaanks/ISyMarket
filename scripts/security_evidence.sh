#!/usr/bin/env bash
# Runs every gate of the phase-3 security block (+ phase-4 sites/commerce: S16-S20) and stores raw, redacted output with exit codes.
#   scripts/security_evidence.sh [outDir]      (default evidence/security/<today>)
# Never touches a real database: tests use :memory: or temp files; Docker runs throwaway containers.
set -u
cd "$(dirname "$0")/.."
OUT="${1:-evidence/security/$(date +%F)}"
mkdir -p "$OUT/logs" "$OUT/xss" "$OUT/ui_payment" "$OUT/ui_store" "$OUT/ui_onboarding"
CMDS="$OUT/commands.tsv"
printf 'gate\tcommand\texit_code\tseconds\tlog\n' > "$CMDS"
run() { # gate name, log name, command...
  local gate="$1" log="$2"; shift 2
  local t0=$(date +%s)
  "$@" > "$OUT/logs/$log" 2>&1
  local rc=$?
  printf '%s\t%s\t%s\t%s\t%s\n' "$gate" "$*" "$rc" "$(( $(date +%s) - t0 ))" "logs/$log" >> "$CMDS"
  echo "[$gate] rc=$rc $*"
}
{
  echo "commit: $(git rev-parse HEAD)"
  echo "dirty_tracked: $(git status --porcelain --untracked-files=no | wc -l)"
  echo "date_utc: $(date -u +%FT%TZ)"
  echo "bun: $(bun --version)"
  echo "kernel: $(uname -r)"
  echo "bwrap: $(bwrap --version 2>&1)"
  echo "docker: $(docker --version 2>&1)"
  echo "chrome: $(${CHROME:-/usr/bin/google-chrome} --version 2>&1)"
} > "$OUT/ENV.txt"

run G01 typecheck.log bunx tsc --noEmit
run G01-G06 bun_test.log env ISYM_EVIDENCE_DIR="$OUT" bun test
run G01 demo_slice.log bun run scripts/demo_slice.ts
run G01 demo_payment_fixture.log bun run scripts/demo_payment_fixture.ts
run G01 ui_payment.log timeout 180 bun run scripts/ui_payment_check.ts "$OUT/ui_payment"
run G04-S08 race_multiprocess.log timeout 180 bun run scripts/race_multiprocess.ts 12
run S14 backup_restore.log timeout 120 bun run scripts/backup_restore_check.ts
run S16 ui_store.log timeout 180 bun run scripts/ui_store_check.ts "$OUT/ui_store"
run S20 ui_onboarding.log timeout 180 bun run scripts/ui_onboarding_check.ts "$OUT/ui_onboarding"
run S11 ui_xss.log timeout 180 bun run scripts/ui_xss_check.ts "$OUT/xss"
run G08 docker_build.log timeout 900 docker build -t isymarket:dev .
run G08 docker_smoke.log timeout 300 bun run scripts/docker_smoke.ts isymarket:dev
run S04-S05 secret_scan.log timeout 600 bun run scripts/secret_scan.ts --image isymarket:dev

# Redaction pass: no token or webhook secret value may survive in stored output.
if grep -rEl 'ism_[A-Za-z0-9_-]{40,}|whsec_[A-Za-z0-9+/=]{24,}' "$OUT" --exclude=SHA256SUMS; then
  echo "REDACTION FAILURE: secret-shaped values found in $OUT" >&2
  exit 3
fi
( cd "$OUT" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS )
echo "done -> $OUT"
column -t -s $'\t' "$CMDS"
