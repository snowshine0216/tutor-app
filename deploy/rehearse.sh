#!/bin/bash
# Disposable Ubuntu 26.04 container only. Never run this on a real server.
# docker run --name tutor-t117-rehearse --platform linux/arm64 -e TUTOR_REHEARSE=1 \
#   -v "$PWD:/src:ro" -v tutor-t117-npm:/root/.npm -v tutor-t117-build:/var/cache/tutor-build \
#   ubuntu:26.04 bash /src/deploy/rehearse.sh
set -eu

refuse() { echo "rehearse.sh refuses: $1" >&2; exit 1; }

if [ "${TUTOR_REHEARSE:-}" != 1 ]; then refuse "set TUTOR_REHEARSE=1 inside a disposable container"; fi
if [ ! -f /.dockerenv ] && [ ! -f /run/.containerenv ]; then refuse "container marker missing"; fi
if [ "$(id -u)" -ne 0 ]; then refuse "run as root in the container"; fi

SRC=${TUTOR_REHEARSE_SRC:-/src}
if touch "$SRC/.rehearse-write" 2>/dev/null; then refuse "repo mount must be read-only"; fi

NODE_VERSION=24.19.0
NODE_ARM_FILE=node-v24.19.0-linux-arm64.tar.xz
NODE_ARM_SHA256=01443c1e1a29e531ccad5a46fefa6df490d2189c49f7955904aecdbb0fe86fdc
LOG=/var/log/tutor-rehearse-deploy.log
WAL_ROW=wal-known-row

install_standin() {
  cat > /usr/local/bin/systemctl <<'EOF'
#!/bin/bash
set -eu
cmd=${1:-}; shift || true
pidfile=/run/tutor-rehearse.pid
shafile=/run/tutor-rehearse.sha
unit=/src/deploy/systemd/tutor.service
alive() { [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; }
unit_val() { sed -n "s/^$1=//p" "$unit" | head -n 1; }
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
    rm -f "$pidfile" "$shafile"
    echo inactive
    exit 0
    ;;
  start)
    for name in "$@"; do
      [ "$name" = tutor.service ] || continue
      alive && continue
      [ -f /etc/tutor/tutor.env ] || { echo "tutor.service: EnvironmentFile missing" >&2; exit 1; }
      [ -e /opt/tutor/current ] || { echo "tutor.service: current release missing" >&2; exit 1; }
      work=$(unit_val WorkingDirectory)
      user=$(unit_val User)
      exec_condition=$(unit_val ExecCondition)
      exec_start=$(unit_val ExecStart)
      [ -n "$work" ] && [ -n "$user" ] && [ -n "$exec_condition" ] && [ -n "$exec_start" ] || { echo "tutor.service unit incomplete" >&2; exit 1; }
      ${exec_condition#+} || exit 1
      set -a; . /etc/tutor/tutor.env; set +a
      cd "$work"
      # shellcheck disable=SC2086
      runuser -u "$user" -- env HOME=/var/lib/tutor $exec_start >/var/log/tutor-rehearse.log 2>&1 &
      echo $! > "$pidfile"
      basename "$(dirname "$(readlink -f "$work")")" > "$shafile"
    done
    exit 0
    ;;
  *) exit 0 ;;
esac
EOF
  chmod 0755 /usr/local/bin/systemctl
  export PATH="/usr/local/bin:$PATH"
}

place_arm_node() {
  if [ -x /opt/tutor/node/bin/node ]; then return 0; fi
  mkdir -p /opt/tutor /tmp/node-arm
  curl -fsSL -o "/tmp/node-arm/$NODE_ARM_FILE" "https://nodejs.org/dist/v${NODE_VERSION}/${NODE_ARM_FILE}"
  echo "$NODE_ARM_SHA256  /tmp/node-arm/$NODE_ARM_FILE" | sha256sum -c -
  tar -xJf "/tmp/node-arm/$NODE_ARM_FILE" -C /tmp/node-arm
  rm -rf /opt/tutor/node
  mv "/tmp/node-arm/node-v${NODE_VERSION}-linux-arm64" /opt/tutor/node
}

mark_phoenix_installed() {
  mkdir -p /opt/phoenix
  if [ ! -x /opt/phoenix/uv ]; then
    printf '#!/bin/sh\nexit 0\n' > /opt/phoenix/uv
    chmod 0755 /opt/phoenix/uv
  fi
  : > /opt/phoenix/installed-ok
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

cli() { /opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts "$@" 2>&1 | tee -a "$LOG"; return "${PIPESTATUS[0]}"; }

live_sha() { basename "$(readlink /opt/tutor/current)"; }

running_sha() { cat /run/tutor-rehearse.sha; }

assert_running_current() {
  [ "$(running_sha)" = "$(live_sha)" ] || refuse "running release $(running_sha) is not current $(live_sha)"
}

health_ok() {
  n=0
  while [ "$n" -lt 60 ]; do
    if curl -fsS http://127.0.0.1:8787/api/health | grep -q '"ok":true'; then return 0; fi
    n=$((n + 1))
    sleep 1
  done
  refuse "health check failed"
}

commit_work() {
  git -C /var/tmp/rehearse-work add -A
  git -C /var/tmp/rehearse-work commit -qm "$1"
}

note_present() {
  /opt/tutor/node/bin/node --input-type=module -e "
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync('/var/lib/tutor/data/tutor.sqlite');
    const row = db.prepare('SELECT note FROM rehearse_notes WHERE note = ?').get(process.argv[1]);
    db.close();
    if (!row) process.exit(1);
  " "$1"
}

write_note() {
  runuser -u tutor -- /opt/tutor/node/bin/node --input-type=module -e "
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync('/var/lib/tutor/data/tutor.sqlite');
    db.exec('CREATE TABLE IF NOT EXISTS rehearse_notes (note TEXT)');
    db.prepare('INSERT INTO rehearse_notes (note) VALUES (?)').run(process.argv[1]);
    db.close();
  " "$1"
}

place_wal_db() {
  mkdir -p /var/lib/tutor/data
  chown tutor:tutor /var/lib/tutor/data
  chmod 0700 /var/lib/tutor/data
  runuser -u tutor -- /opt/tutor/node/bin/node --input-type=module -e '
    import { DatabaseSync } from "node:sqlite";
    const db = new DatabaseSync("/var/lib/tutor/data/tutor.sqlite");
    db.exec("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE rehearse_notes (note TEXT);");
    db.prepare("INSERT INTO rehearse_notes (note) VALUES (?)").run(process.argv[1]);
    setInterval(() => undefined, 60_000);
  ' "$WAL_ROW" >/var/log/tutor-rehearse-wal.log 2>&1 &
  echo $! > /run/tutor-rehearse-wal.pid
  n=0
  while [ "$n" -lt 50 ]; do
    [ -f /var/lib/tutor/data/tutor.sqlite-wal ] && return 0
    n=$((n + 1))
    sleep 0.1
  done
  refuse "WAL file missing before first deploy"
}

waiting_without_env() {
  cli run
  grep -q 'waiting for /etc/tutor/tutor.env' "$LOG"
  if curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then refuse "app started without tutor.env"; fi
  echo "waiting without tutor.env"
}

first_deploy_keeps_wal() {
  place_wal_db
  write_tutor_env
  cli run
  health_ok
  assert_running_current
  if [ -f /run/tutor-rehearse-wal.pid ]; then kill "$(cat /run/tutor-rehearse-wal.pid)" || true; fi
  note_present "$WAL_ROW"
  echo "first deploy with WAL row $(live_sha)"
}

second_deploy() {
  echo second >> /var/tmp/rehearse-work/README.md
  commit_work second
  cli run
  health_ok
  assert_running_current
  note_present "$WAL_ROW"
  echo "second deploy $(live_sha)"
}

rollback_keeps_writable_db() {
  printf '\nif (process.env.PORT === "8787") process.exit(1);\n' >> /var/tmp/rehearse-work/backend/src/main.ts
  commit_work fail-live
  if cli run; then refuse "unhealthy live release must fail the deploy"; fi
  health_ok
  assert_running_current
  note_present "$WAL_ROW"
  write_note after-rollback
  note_present after-rollback
  echo "automatic rollback keeps the row and tutor can write"
}

same_bad_commit_stops() {
  cli run || true
  cli run || true
  before=$(live_sha)
  cli run
  [ "$(live_sha)" = "$before" ]
  health_ok
  echo "same bad commit stops after 3 attempts"
}

paused_does_nothing() {
  before=$(live_sha)
  cli pause
  echo paused >> /var/tmp/rehearse-work/README.md
  commit_work paused
  cli run
  [ "$(live_sha)" = "$before" ]
  echo "paused does nothing"
}

resume_retries() {
  cp "$SRC/backend/src/main.ts" /var/tmp/rehearse-work/backend/src/main.ts
  commit_work resume-fix
  cli resume
  cli run
  health_ok
  echo "resume retries $(live_sha)"
}

broken_build_leaves_app() {
  before=$(live_sha)
  printf '\nexit 1\n' >> /var/tmp/rehearse-work/web/package.json
  commit_work broken-build
  if cli run; then refuse "broken build must fail the deploy"; fi
  health_ok
  [ "$(live_sha)" = "$before" ]
  echo "broken build leaves the app up"
}

manual_rollback_keeps_rows() {
  cp "$SRC/web/package.json" /var/tmp/rehearse-work/web/package.json
  commit_work repair-build
  cli resume
  cli run
  health_ok
  write_note newest-before-rollback
  cli rollback
  health_ok
  assert_running_current
  note_present newest-before-rollback
  note_present "$WAL_ROW"
  echo "manual rollback keeps newest rows"
}

e1_unwritable_backup() {
  cli resume
  echo e1 >> /var/tmp/rehearse-work/README.md
  commit_work e1-ready
  cli run
  health_ok
  write_note answer-after-deploy
  chmod 0555 /var/backups/tutor
  cli rollback || true
  chmod 0700 /var/backups/tutor
  cli run || true
  note_present answer-after-deploy
  echo "E1 for real keeps answer-after-deploy"
}

restore_missing_refuses() {
  cli pause
  if /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts /var/backups/tutor/missing.sqlite /var/lib/tutor/data/tutor.sqlite tutor.service >>"$LOG" 2>&1; then
    refuse "missing backup must refuse restore"
  fi
  note_present "$WAL_ROW"
  health_ok
  cli resume
  echo "restore-cli missing file refuses and keeps rows"
}

restore_checked_backup() {
  cli pause
  backup=$(ls -1t /var/backups/tutor/tutor-*.sqlite | head -n 1)
  /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts "$backup" /var/lib/tutor/data/tutor.sqlite tutor.service >>"$LOG" 2>&1
  health_ok
  cli resume
  echo "restore-cli"
}

missing_live_database_requires_restore() {
  local database=/var/lib/tutor/data/tutor.sqlite backup_dir backup
  backup_dir=$(mktemp -d)
  /opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts "$database" "$backup_dir" 14
  backup=$(find "$backup_dir" -name 'tutor-*.sqlite')
  systemctl stop tutor.service
  rm -f "$database" "$database-wal" "$database-shm"
  if systemctl start tutor.service; then refuse "started with a missing live database"; fi
  if cli run; then refuse "deployed with a missing live database"; fi
  [ ! -e "$database" ] || refuse "missing database was recreated"
  cli pause
  /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts "$backup" "$database" tutor.service >>"$LOG" 2>&1
  health_ok
  note_present "$WAL_ROW"
  rm -rf "$backup_dir"
  cli resume
  echo "missing live database requires restore"
}

git_cache_damage_does_not_block() {
  : > /opt/tutor/repo.git/index.lock
  : > /opt/tutor/repo.git/refs/heads/main
  echo cache >> /var/tmp/rehearse-work/README.md
  commit_work cache-damage
  cli run
  health_ok
  echo "index.lock and empty refs/heads/main do not block deploy"
}

empty_state_pauses() {
  : > /var/lib/tutor-deploy/state.json
  cli run
  health_ok
  [ -f /var/lib/tutor-deploy/paused ] || refuse "empty state.json must pause deploys"
  echo "empty state.json pauses and keeps the app running"
  cli resume
}

check_release_modes() {
  tutor_write=$(runuser -u tutor -- find /opt/tutor/releases -writable)
  build_write=$(runuser -u tutor-build -- find /opt/tutor/releases -writable)
  [ -z "$tutor_write" ] || refuse "tutor can write a release file"
  [ -z "$build_write" ] || refuse "tutor-build can write a release file"
  echo "release files not writable by tutor or tutor-build"
}

check_no_keys() {
  if grep -E 'fake-doubao|fake-deepseek|fake-dashscope' "$LOG" >/dev/null; then refuse "fake key value in deploy output"; fi
  echo "no fake key value in any deploy output"
}

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl ca-certificates xz-utils openssl python3 tar >/dev/null

: > "$LOG"
place_arm_node
mark_phoenix_installed
install_standin
bash "$SRC/deploy/install.sh" example.com
chown -Rh tutor-build:tutor-build /var/cache/tutor-build
prepare_upstream
waiting_without_env
first_deploy_keeps_wal
second_deploy
rollback_keeps_writable_db
same_bad_commit_stops
paused_does_nothing
resume_retries
broken_build_leaves_app
manual_rollback_keeps_rows
e1_unwritable_backup
restore_missing_refuses
restore_checked_backup
missing_live_database_requires_restore
git_cache_damage_does_not_block
empty_state_pauses
check_release_modes &
pid_modes=$!
check_no_keys &
pid_keys=$!
wait "$pid_modes"
wait "$pid_keys"
echo "rehearse ok"
