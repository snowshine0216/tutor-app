#!/bin/bash
# Repeatable root install for Tutor and Phoenix. Never overwrites env, keys, secrets or data.
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck source=install-lib.sh
. "$HERE/install-lib.sh"
# shellcheck source=pins
. "$HERE/pins"
require_root

ensure_user tutor /var/lib/tutor
ensure_user tutor-build /opt/tutor
ensure_user phoenix /var/lib/phoenix

ensure_dir "$(path_of /opt/tutor)" 0755
ensure_dir "$(path_of /opt/tutor/releases)" 0755
ensure_dir "$(path_of /opt/phoenix)" 0755
ensure_dir "$(path_of /etc/tutor)" 0700
ensure_dir "$(path_of /etc/phoenix)" 0700
ensure_dir "$(path_of /var/lib/tutor/data)" 0700
ensure_dir "$(path_of /var/lib/tutor-deploy)" 0700
ensure_dir "$(path_of /var/lib/phoenix)" 0700
ensure_dir "$(path_of /var/backups/tutor)" 0700
ensure_dir "$(path_of /var/backups/phoenix)" 0700
ensure_dir "$(path_of /etc/systemd/system)" 0755
own tutor:tutor "$(path_of /var/lib/tutor/data)"
own phoenix:phoenix "$(path_of /var/lib/phoenix)"

install_units() {
  cp "$HERE/systemd/"*.service "$HERE/systemd/"*.timer "$(path_of /etc/systemd/system)/"
}

install_known_hosts() {
  dest=$(path_of /etc/tutor/known_hosts)
  if keep_file "$dest"; then return 0; fi
  cp "$HERE/github-known-hosts" "$dest"
  chmod 0644 "$dest"
}

install_deploy_key() {
  dest=$(path_of /etc/tutor/deploy_key)
  if keep_file "$dest"; then
    echo "Deploy public key (/etc/tutor/deploy_key.pub):"
    if [ -f "${dest}.pub" ]; then cat "${dest}.pub"; fi
    return 0
  fi
  ssh-keygen -t ed25519 -f "$dest" -N '' -C tutor-deploy >/dev/null
  chmod 0600 "$dest"
  echo "Deploy public key (/etc/tutor/deploy_key.pub):"
  cat "${dest}.pub"
}

install_phoenix_env() {
  dest=$(path_of /etc/phoenix/phoenix.env)
  if keep_file "$dest"; then return 0; fi
  secret=$(openssl rand -hex 32)
  pass=$(openssl rand -hex 16)
  sed -e "s/^PHOENIX_SECRET=$/PHOENIX_SECRET=${secret}/" \
    -e "s/^PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD=$/PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD=${pass}/" \
    "$HERE/env/phoenix.env.example" > "$dest"
  chmod 0600 "$dest"
}

install_deployer() {
  dest=$(path_of /opt/tutor/deployer)
  ensure_dir "$dest" 0755
  if [ -d "$HERE/src" ]; then cp -R "$HERE/src" "$dest/"; fi
}

install_node() {
  dest=$(path_of /opt/tutor/node)
  if [ -x "$dest/bin/node" ]; then return 0; fi
  if ! is_real; then return 0; fi
  tmp=$(mktemp -d)
  curl -fsSL -o "$tmp/$NODE_FILE" "https://nodejs.org/dist/v${NODE_VERSION}/${NODE_FILE}"
  check_sha "$tmp/$NODE_FILE" "$NODE_SHA256"
  tar -xJf "$tmp/$NODE_FILE" -C "$tmp"
  rm -rf "$dest"
  mv "$tmp/node-v${NODE_VERSION}-linux-x64" "$dest"
  rm -rf "$tmp"
}

install_uv() {
  dest=$(path_of /opt/phoenix/uv)
  if [ -x "$dest" ]; then return 0; fi
  if ! is_real; then return 0; fi
  tmp=$(mktemp -d)
  curl -fsSL -o "$tmp/$UV_FILE" "https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/${UV_FILE}"
  check_sha "$tmp/$UV_FILE" "$UV_SHA256"
  tar -xzf "$tmp/$UV_FILE" -C "$tmp"
  mv "$tmp/uv-x86_64-unknown-linux-gnu/uv" "$dest"
  chmod 0755 "$dest"
  rm -rf "$tmp"
}

install_phoenix() {
  venv=$(path_of /opt/phoenix/venv)
  if [ -x "$venv/bin/phoenix" ]; then return 0; fi
  if ! is_real; then return 0; fi
  "$(path_of /opt/phoenix/uv)" venv --python /usr/bin/python3 "$venv"
  "$(path_of /opt/phoenix/uv)" pip install --python "$venv/bin/python" --require-hashes -r "$HERE/phoenix/requirements.txt"
}

enable_units() {
  if ! is_real; then return 0; fi
  systemctl daemon-reload
  systemctl enable tutor.service phoenix.service tutor-deploy.timer tutor-backup.timer phoenix-backup.timer
  systemctl start phoenix.service tutor-deploy.timer tutor-backup.timer phoenix-backup.timer
  if [ -f "$(path_of /etc/tutor/tutor.env)" ] && [ -e "$(path_of /opt/tutor/current)" ]; then
    systemctl start tutor.service
  else
    echo "tutor.service stays stopped until /etc/tutor/tutor.env and a release exist"
  fi
}

install_units
install_known_hosts
install_deploy_key
install_phoenix_env
install_deployer
install_node
install_uv
install_phoenix
enable_units
