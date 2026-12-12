#!/bin/sh
# Stop the instance launch.sh started (by its pid, never by name), confirm its temp dataDir is gone and the port is
# free, and show that the evidence is still there. Keeps qa/runs/* (evidence and server.log). Usage: cleanup.sh
set -u
ROOT=$(git rev-parse --show-toplevel)
PORT=${QA_PORT:-8788}
STATE="$ROOT/qa/runs/serve-$PORT"
pid=$(cat "$STATE/pid" 2>/dev/null || true)
dataDir=$(sed -n 's/.*(dataDir \(.*\)); Ctrl-C to stop$/\1/p' "$STATE/server.log" 2>/dev/null)
owner=$(cat "$STATE/owner" 2>/dev/null || true)
case "$pid" in *[!0-9]*|0) echo "invalid pid"; exit 1 ;; esac
owns_server() {
  [ -n "$owner" ] && [ "${QA_OWNER:-$owner}" = "$owner" ] &&
    [ "$(cat "$STATE/pid" 2>/dev/null)" = "$pid" ] &&
    case "$(ps -ww -p "$pid" -o command=)" in
      *" --import tsx e2e/server.ts --owner=$owner") return 0 ;;
      *) return 1 ;;
    esac
}
if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
  owns_server || { echo "pid $pid is not the fake-mode server for this launch"; exit 1; }
  kill -TERM "$pid"
  i=0
  while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 20 ]; do i=$((i + 1)); sleep 0.5; done
  owns_server && { echo "pid $pid ignored TERM; killing it"; kill -KILL "$pid"; }
  echo "stopped pid $pid"
else
  echo "no running instance from launch.sh on port $PORT"
fi
if [ "$(cat "$STATE/pid" 2>/dev/null)" = "$pid" ]; then rm -f "$STATE/pid" "$STATE/owner"; fi
bad=0
lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1 && { echo "FAIL  port $PORT is still taken"; bad=1; } || echo "ok    port $PORT is free"
if [ -n "$dataDir" ] && [ -e "$dataDir" ]; then echo "FAIL  temp dataDir $dataDir is still there"; bad=1; else echo "ok    temp dataDir removed"; fi
echo "evidence kept:"
ls -d "$ROOT"/qa/runs/*-e2e 2>/dev/null | tail -3 | sed "s|$ROOT/|  |"
exit $bad
