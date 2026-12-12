#!/bin/sh
# Start the fake-mode tutor for verification: the built web app on scripted providers, a synthetic seed and a temp
# dataDir (no keys, no spend, never backend/data). Writes qa/runs/serve-<port>/{pid,server.log}. Usage: launch.sh
set -eu
ROOT=$(git rev-parse --show-toplevel)
PORT=${QA_PORT:-8788}
STATE="$ROOT/qa/runs/serve-$PORT"
mkdir -p "$STATE"
mkdir "$STATE/launching" || { echo "another launch in progress" >&2; exit 1; }
trap 'rmdir "$STATE/launching"' EXIT
if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "port $PORT already answers: run doctor.sh to see whose it is; cleanup.sh only stops an instance this run started" >&2
  exit 1
fi
(cd "$ROOT" && npm run -s build >/dev/null)
cd "$ROOT/qa"
owner=${QA_OWNER:-$(node -p 'crypto.randomUUID()')}
QA_PORT=$PORT nohup node --import tsx e2e/server.ts "--owner=$owner" > "$STATE/server.log" 2>&1 &
pid=$!
echo "$pid" > "$STATE/pid"
echo "$owner" > "$STATE/owner"
i=0
until grep -q '^fake-mode tutor on' "$STATE/server.log" 2>/dev/null && curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; do
  kill -0 "$pid" 2>/dev/null || { echo "server exited, see $STATE/server.log" >&2; exit 1; }
  i=$((i + 1))
  if [ "$i" -gt 60 ]; then kill -TERM "$pid"; echo "not ready after 30 s; see $STATE/server.log" >&2; exit 1; fi
  sleep 0.5
done
grep '^fake-mode tutor on' "$STATE/server.log"
echo "pid $(cat "$STATE/pid"); next: .claude/skills/verify-tutor/scripts/doctor.sh"
