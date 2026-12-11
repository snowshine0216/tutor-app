#!/bin/sh
# Read-only: is the instance on QA_PORT (default 8788) the fake-mode tutor this run started, and worth driving?
# Exit 0 = drive it. Usage: doctor.sh
set -u
ROOT=$(git rev-parse --show-toplevel)
PORT=${QA_PORT:-8788}
STATE="$ROOT/qa/runs/serve-$PORT"
BASE="http://127.0.0.1:$PORT"
bad=0
ok() { echo "ok    $1"; }
fail() { echo "FAIL  $1"; bad=1; }

pid=$(cat "$STATE/pid" 2>/dev/null || true)
listener=$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -1)
if [ -n "$pid" ] && [ "$pid" = "$listener" ]; then ok "port $PORT is ours (pid $pid)"; else fail "port $PORT listener '${listener:-none}' is not the pid launch.sh wrote ('${pid:-none}')"; fi
curl -fsS "$BASE/api/health" >/dev/null 2>&1 && ok "/api/health answers" || fail "/api/health does not answer"
curl -fsS "$BASE/api/settings" 2>/dev/null | grep -q '测试宝贝' && ok "synthetic seed DB (child 测试宝贝)" || fail "not the synthetic seed: never drive the real app"
curl -fsS "$BASE/check" 2>/dev/null | grep -q 'id="root"' && ok "web app served" || fail "web app not served: run npm run build, then launch again"
dataDir=$(sed -n 's/.*(dataDir \(.*\)); Ctrl-C to stop$/\1/p' "$STATE/server.log" 2>/dev/null)
case "$dataDir" in
  "$ROOT"/*|'') fail "dataDir '${dataDir:-unknown}' is not a temp dir" ;;
  *) [ -d "$dataDir" ] && ok "temp dataDir $dataDir" || fail "temp dataDir $dataDir does not exist (stale log?)" ;;
esac
src=$(git -C "$ROOT" log -1 --format=%ct -- web/src shared/src)
dist=$(stat -f %m "$ROOT/web/dist/index.html" 2>/dev/null || echo 0)
[ "$dist" -ge "$src" ] && ok "web/dist is newer than the last web/shared commit" || fail "web/dist is older than web/src: cleanup.sh, then launch.sh (it builds)"
exit $bad
