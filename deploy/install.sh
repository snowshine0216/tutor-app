#!/bin/bash
# Repeatable root install for Tutor and Phoenix. Never overwrites env, keys, secrets or data.
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck source=install-lib.sh
. "$HERE/install-lib.sh"
# shellcheck source=pins
. "$HERE/pins"
require_root
DOMAIN=${1:-}

require_domain() {
  local env_file
  env_file=$(path_of /etc/phoenix/phoenix.env)
  if [ -n "$DOMAIN" ] && ! valid_domain "$DOMAIN"; then
    echo "invalid base domain: $DOMAIN" >&2
    exit 1
  fi
  if [ -e "$env_file" ] || [ -L "$env_file" ]; then
    validate_phoenix_env "$env_file"
    if [ -n "$DOMAIN" ] && ! grep -Fqix "PHOENIX_ROOT_URL=https://phoenix.${DOMAIN}" "$env_file"; then
      echo "given base domain differs from the existing Phoenix domain; keeping phoenix.env" >&2
    fi
  elif [ -z "$DOMAIN" ]; then
    echo "first install needs a base domain" >&2
    exit 1
  fi
}

require_domain

ensure_user tutor /var/lib/tutor
ensure_user tutor-build /var/cache/tutor-build
ensure_user phoenix /var/lib/phoenix

ensure_dir "$(path_of /opt/tutor)" 0755
ensure_dir "$(path_of /opt/tutor/releases)" 0755
ensure_dir "$(path_of /opt/tutor/age)" 0755
ensure_dir "$(path_of /opt/phoenix)" 0755
ensure_dir "$(path_of /etc/tutor)" 0700
ensure_dir "$(path_of /etc/phoenix)" 0700
ensure_dir "$(path_of /var/lib/tutor/data)" 0700
ensure_dir "$(path_of /var/lib/tutor-deploy)" 0700
ensure_dir "$(path_of /var/lib/tutor-preflight)" 0755
ensure_dir "$(path_of /var/lib/tutor-offsite)" 0755
ensure_dir "$(path_of /var/lib/tutor-offsite/stage)" 0700
ensure_dir "$(path_of /var/cache/tutor-build)" 0755
ensure_dir "$(path_of /var/lib/phoenix)" 0700
ensure_dir "$(path_of /var/backups/tutor)" 0700
ensure_dir "$(path_of /var/backups/phoenix)" 0700
ensure_dir "$(path_of /etc/systemd/system)" 0755
own tutor:tutor "$(path_of /var/lib/tutor/data)"
own root:root "$(path_of /var/lib/tutor-preflight)"
own root:root "$(path_of /var/lib/tutor-offsite)"
own root:root "$(path_of /var/lib/tutor-offsite/stage)"
own tutor-build:tutor-build "$(path_of /var/cache/tutor-build)"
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

install_deploy_key() (
  dest=$(path_of /etc/tutor/deploy_key)
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    if [ -L "$dest" ] || [ ! -f "$dest" ] || ! ssh-keygen -y -P '' -f "$dest" >/dev/null 2>&1; then
      echo "incomplete deploy key: check /etc/tutor/deploy_key" >&2
      exit 1
    fi
  else
    umask 077
    stage=$(mktemp -d "${dest}.XXXXXX")
    trap 'rm -rf "$stage"' EXIT
    ssh-keygen -t ed25519 -f "$stage/key" -N '' -C tutor-deploy >/dev/null
    mv "$stage/key.pub" "${dest}.pub"
    mv "$stage/key" "$dest"
  fi
  echo "Deploy public key (/etc/tutor/deploy_key.pub):"
  if [ -f "${dest}.pub" ] && [ ! -L "${dest}.pub" ]; then cat "${dest}.pub"; fi
)

install_phoenix_env() (
  dest=$(path_of /etc/phoenix/phoenix.env)
  if keep_file "$dest"; then return 0; fi
  umask 077
  stage=$(mktemp "${dest}.XXXXXX")
  trap 'rm -f "$stage"' EXIT
  secret=$(openssl rand -hex 32)
  pass=$(openssl rand -hex 16)
  origin="https://phoenix.${DOMAIN}"
  sed -e "s/^PHOENIX_SECRET=$/PHOENIX_SECRET=${secret}/" \
    -e "s/^PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD=$/PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD=${pass}/" \
    -e "s#https://phoenix.example.com#${origin}#g" \
    "$HERE/env/phoenix.env.example" > "$stage"
  validate_phoenix_env "$stage"
  mv "$stage" "$dest"
)

install_deployer() {
  dest=$(path_of /opt/tutor/deployer)
  next=$(path_of /opt/tutor/deployer.new)
  rm -rf "$next"
  mkdir -p "$next"
  if [ -d "$HERE/src" ]; then cp -R "$HERE/src" "$next/"; fi
  if [ -d "$dest" ]; then rm -rf "${dest}.old"; mv "$dest" "${dest}.old"; fi
  mv "$next" "$dest"
  rm -rf "${dest}.old"
}

install_node() {
  dest=$(path_of /opt/tutor/node)
  if [ -x "$dest/bin/node" ]; then return 0; fi
  if ! is_real; then return 0; fi
  tmp=$(mktemp -d)
  fetch_checked "$tmp" "$NODE_FILE" "https://nodejs.org/dist/v${NODE_VERSION}/${NODE_FILE}" "$NODE_SHA256"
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
  fetch_checked "$tmp" "$UV_FILE" "https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/${UV_FILE}" "$UV_SHA256"
  tar -xzf "$tmp/$UV_FILE" -C "$tmp"
  mv "$tmp/uv-x86_64-unknown-linux-gnu/uv" "$dest"
  chmod 0755 "$dest"
  rm -rf "$tmp"
}

install_age() {
  dest=$(path_of /opt/tutor/age/age)
  if [ -x "$dest" ]; then return 0; fi
  if ! is_real; then return 0; fi
  install_age_archive "$dest" "$AGE_VERSION" "$AGE_FILE" "$AGE_SHA256"
}

install_phoenix() {
  venv=$(path_of /opt/phoenix/venv)
  ok=$(path_of /opt/phoenix/installed-ok)
  if [ -f "$ok" ]; then return 0; fi
  if ! is_real; then return 0; fi
  rm -rf "$venv"
  "$(path_of /opt/phoenix/uv)" venv --python /usr/bin/python3 "$venv"
  UV_HTTP_TIMEOUT=120 "$(path_of /opt/phoenix/uv)" pip install --python "$venv/bin/python" --require-hashes -r "$HERE/phoenix/requirements.txt"
  : > "$ok"
}

enable_units() {
  if ! is_real; then return 0; fi
  systemctl daemon-reload
  systemctl enable tutor.service phoenix.service tutor-deploy.timer tutor-backup.timer phoenix-backup.timer
  systemctl start phoenix.service tutor-deploy.timer tutor-backup.timer phoenix-backup.timer
  systemctl enable tutor-offsite-db.timer tutor-offsite-photos.timer
  systemctl start tutor-offsite-db.timer tutor-offsite-photos.timer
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
install_age
install_uv
install_phoenix
enable_units
