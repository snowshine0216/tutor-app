#!/bin/sh
# Prove the skill end to end (create-verification-skill step 4): launch, doctor, drive J1, cleanup, then check the
# evidence survived the cleanup. Exit 0 only if every step passed. Usage: prove.sh [journey grep, default J1]
set -eu
ROOT=$(git rev-parse --show-toplevel)
HERE=$(cd "$(dirname "$0")" && pwd)
GREP=${1:-J1}
OUT="$ROOT/qa/runs/$(date -u +%Y%m%d-%H%M%S)-$(git -C "$ROOT" rev-parse --short=7 HEAD)-e2e"
export QA_OWNER=$(node -p 'crypto.randomUUID()')
"$HERE/launch.sh"
trap '"$HERE/cleanup.sh" >/dev/null 2>&1 || true' EXIT
"$HERE/doctor.sh"
(cd "$ROOT" && QA_REUSE=1 QA_E2E_OUT="$OUT" npm run -s verify:e2e -w @tutor/qa -- --grep "$GREP")
trap - EXIT
"$HERE/cleanup.sh"
echo "evidence after cleanup in ${OUT#"$ROOT"/}:"
missing=0
for f in video.webm trace.zip 01-check-page.png 05-explanation.png; do
  hit=$(find "$OUT" -name "$f" | head -1)
  if [ -n "$hit" ]; then echo "  ok  ${hit#"$OUT"/} ($(wc -c < "$hit" | tr -d ' ') bytes)"; else echo "  MISSING $f"; missing=1; fi
done
exit $missing
