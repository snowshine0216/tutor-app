#!/bin/sh
# Stop the instance launch.sh started (by its pid, never by name), confirm its temp dataDir is gone and the port is
# free, and show that the evidence is still there. Keeps qa/runs/* (evidence and server.log). Usage: cleanup.sh
set -u
ROOT=$(git rev-parse --show-toplevel)
PORT=${QA_PORT:-8788}
STATE="$ROOT/qa/runs/serve-$PORT"
pid=$(cat "$STATE/pid" 2>/dev/null || true)
dataDir=$(sed -n 's/.*(dataDir \(.*\)); Ctrl-C to stop$/\1/p' "$STATE/server.log" 2>/dev/null)
if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
  kill -TERM "$pid"
  i=0
  while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 20 ]; do i=$((i + 1)); sleep 0.5; done
  kill -0 "$pid" 2>/dev/null && { echo "pid $pid ignored TERM; killing it"; kill -KILL "$pid"; }
  echo "stopped pid $pid"
else
  echo "no running instance from launch.sh on port $PORT"
fi
rm -f "$STATE/pid"
bad=0
lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1 && { echo "FAIL  port $PORT is still taken"; bad=1; } || echo "ok    port $PORT is free"
if [ -n "$dataDir" ] && [ -e "$dataDir" ]; then echo "FAIL  temp dataDir $dataDir is still there"; bad=1; else echo "ok    temp dataDir removed"; fi
echo "evidence kept:"
ls -d "$ROOT"/qa/runs/*-e2e 2>/dev/null | tail -3 | sed "s|$ROOT/|  |"
exit $bad
