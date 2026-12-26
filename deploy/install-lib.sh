# Helpers for deploy/install.sh. Paths stay under TUTOR_INSTALL_ROOT when tests set it.

path_of() { printf '%s%s' "${TUTOR_INSTALL_ROOT:-}" "$1"; }

is_real() { [ -z "${TUTOR_INSTALL_ROOT:-}" ]; }

require_root() {
  if is_real && [ "$(id -u)" -ne 0 ]; then
    echo "deploy/install.sh must run as root" >&2
    exit 1
  fi
}

keep_file() {
  if [ -e "$1" ]; then return 0; fi
  return 1
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'
  else shasum -a 256 "$1" | awk '{print $1}'
  fi
}

fetch_checked() {
  tmp=$1
  name=$2
  url=$3
  want=$4
  if ! curl -fsSL --retry 5 --retry-all-errors --connect-timeout 15 -o "$tmp/$name" "$url"; then
    rm -rf "$tmp"
    echo "download failed: $url" >&2
    exit 1
  fi
  got=$(sha256_of "$tmp/$name")
  if [ "$got" != "$want" ]; then
    rm -rf "$tmp"
    echo "SHA-256 mismatch for $tmp/$name" >&2
    exit 1
  fi
}

ensure_dir() {
  if [ -L "$1" ]; then echo "refusing symlink directory: $1" >&2; return 1; fi
  mkdir -p "$1"
  if [ -n "${2:-}" ]; then chmod "$2" "$1"; fi
}

ensure_user() {
  if ! is_real; then return 0; fi
  if id "$1" >/dev/null 2>&1; then return 0; fi
  useradd --system --home "$2" --shell /usr/sbin/nologin "$1"
}

own() {
  if is_real; then chown -h "$1" "$2"; fi
}

valid_domain() {
  local LC_ALL=C label='[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?' pattern
  pattern="^${label}(\\.${label})+$"
  [[ ${#1} -le 253 && "$1" =~ $pattern ]]
}

has_secret() {
  awk -v key="$1" '
    index($0, key "=") == 1 {
      value = substr($0, length(key) + 2)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", value)
      count++
    }
    END { exit !(count == 1 && value != "" && value != "\"\"" && value != "\047\047" && value !~ /^#/) }
  ' "$2"
}

validate_phoenix_env() {
  if [ ! -L "$1" ] && [ -f "$1" ] && has_secret PHOENIX_SECRET "$1" &&
     has_secret PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD "$1"; then return 0; fi
  echo "incomplete Phoenix configuration: check PHOENIX_SECRET and PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD" >&2
  return 1
}

install_age_archive() {
  dest=$1
  version=$2
  file=$3
  want=$4
  tmp=$(mktemp -d)
  fetch_checked "$tmp" "$file" "https://github.com/FiloSottile/age/releases/download/v${version}/${file}" "$want"
  tar -xzf "$tmp/$file" -C "$tmp"
  mv "$tmp/age/age" "$dest"
  chmod 0755 "$dest"
  own root:root "$dest"
  rm -rf "$tmp"
}
