#!/bin/bash
# Disposable Ubuntu 26.04 container only. Never run this on a real server.
# docker run --rm -e TUTOR_REHEARSE=1 -v "$PWD:/src:ro" ubuntu:26.04 bash /src/deploy/rehearse.sh
set -eu

refuse() { echo "rehearse.sh refuses: $1" >&2; exit 1; }

if [ "${TUTOR_REHEARSE:-}" != 1 ]; then refuse "set TUTOR_REHEARSE=1 inside a disposable container"; fi
if [ ! -f /.dockerenv ] && [ ! -f /run/.containerenv ]; then refuse "container marker missing"; fi
if [ "$(id -u)" -ne 0 ]; then refuse "run as root in the container"; fi

SRC=${TUTOR_REHEARSE_SRC:-/src}
if touch "$SRC/.rehearse-write" 2>/dev/null; then refuse "repo mount must be read-only"; fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl ca-certificates xz-utils openssl python3 tar >/dev/null

install_standin
bash "$SRC/deploy/install.sh" example.com
prepare_upstream
write_tutor_env
deploy_once first
deploy_once second
rollback_keeps_writable_db
paused_does_nothing
broken_build_leaves_app
restore_checked_backup
echo "rehearse ok"

install_standin() {
  cat > /usr/local/bin/systemctl <<'EOF'
#!/bin/bash
set -eu
cmd=${1:-}; shift || true
pidfile=/run/tutor-rehearse.pid
alive() { [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; }
case "$cmd" in
  daemon-reload|enable|reset-failed) exit 0 ;;
  is-active)
    if alive; then echo active; exit 0; fi
    echo inactive; exit 3
    ;;
  stop)
    if alive; then kill "$(cat "$pidfile")" || true; fi
    for _ in 1 2 3 4 5 6 7 8 9 10; do alive || break; sleep 0.2; done
    if alive; then kill -9 "$(cat "$pidfile")" || true; fi
    rm -f "$pidfile"
    echo inactive
    exit 0
    ;;
  start)
    for unit in "$@"; do
      [ "$unit" = tutor.service ] || continue
      alive && continue
      set -a; . /etc/tutor/tutor.env; set +a
      cd /opt/tutor/current/backend
      runuser -u tutor -- env HOST=127.0.0.1 PORT=8787 TUTOR_DATA_DIR=/var/lib/tutor/data \
        NODE_ENV=production TZ=Asia/Singapore PATH=/opt/tutor/node/bin:/usr/bin HOME=/var/lib/tutor \
        /opt/tutor/node/bin/node --import tsx src/main.ts >/var/log/tutor-rehearse.log 2>&1 &
      echo $! > "$pidfile"
    done
    exit 0
    ;;
  *) exit 0 ;;
esac
EOF
  chmod 0755 /usr/local/bin/systemctl
  export PATH="/usr/local/bin:$PATH"
}

prepare_upstream() {
  rm -rf /var/tmp/rehearse-work
  mkdir -p /var/tmp/rehearse-work
  tar -C "$SRC" --exclude=node_modules --exclude=.git -cf - . | tar -C /var/tmp/rehearse-work -xf -
  git -C /var/tmp/rehearse-work init -q
  git -C /var/tmp/rehearse-work config user.email rehearse@example.com
  git -C /var/tmp/rehearse-work config user.name rehearse
  git -C /var/tmp/rehearse-work add -A
  git -C /var/tmp/rehearse-work commit -qm first
  git -C /var/tmp/rehearse-work branch -M main
  export TUTOR_UPSTREAM=/var/tmp/rehearse-work
}

write_tutor_env() {
  cat > /etc/tutor/tutor.env <<'EOF'
TUTOR_PUBLIC_HOST=tutor.example.com
DOUBAO_API_KEY=fake-doubao
DEEPSEEK_API_KEY=fake-deepseek
DASHSCOPE_API_KEY=fake-dashscope
EOF
  chmod 0600 /etc/tutor/tutor.env
}

cli() { /opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts "$@"; }

live_sha() { basename "$(readlink /opt/tutor/current)"; }

health_ok() { curl -fsS http://127.0.0.1:8787/api/health | grep -q '"ok":true'; }

commit_work() {
  git -C /var/tmp/rehearse-work add -A
  git -C /var/tmp/rehearse-work commit -qm "$1"
}

deploy_once() {
  if [ "$1" = second ]; then
    echo second >> /var/tmp/rehearse-work/README.md
    commit_work second
  fi
  cli run
  health_ok
  echo "$1 deploy $(live_sha)"
}

rollback_keeps_writable_db() {
  printf '\nif (process.env.PORT === "8787") process.exit(1);\n' >> /var/tmp/rehearse-work/backend/src/main.ts
  commit_work fail-live
  if cli run; then refuse "unhealthy live release must fail the deploy"; fi
  health_ok
  runuser -u tutor -- /opt/tutor/node/bin/node --input-type=module -e '
    import { DatabaseSync } from "node:sqlite";
    const db = new DatabaseSync("/var/lib/tutor/data/tutor.sqlite");
    db.exec("CREATE TABLE IF NOT EXISTS rehearse_writes (note TEXT); INSERT INTO rehearse_writes VALUES (\"after-rollback\");");
    db.close();
  '
}

paused_does_nothing() {
  before=$(live_sha)
  cli pause
  echo paused >> /var/tmp/rehearse-work/README.md
  commit_work paused
  cli run
  [ "$(live_sha)" = "$before" ]
  cli resume
}

broken_build_leaves_app() {
  before=$(live_sha)
  printf '\nexit 1\n' >> /var/tmp/rehearse-work/web/package.json
  commit_work broken-build
  if cli run; then refuse "broken build must fail the deploy"; fi
  health_ok
  [ "$(live_sha)" = "$before" ]
}

restore_checked_backup() {
  cli pause
  backup=$(ls -1t /var/backups/tutor/tutor-*.sqlite | head -n 1)
  cli_restore=$backup
  /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts "$cli_restore" /var/lib/tutor/data/tutor.sqlite tutor.service
  health_ok
  cli resume
}
