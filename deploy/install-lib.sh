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

check_sha() {
  got=$(sha256_of "$1")
  if [ "$got" != "$2" ]; then
    echo "SHA-256 mismatch for $1" >&2
    exit 1
  fi
}

ensure_dir() {
  mkdir -p "$1"
  if [ -n "${2:-}" ]; then chmod "$2" "$1"; fi
}

ensure_user() {
  if ! is_real; then return 0; fi
  if id "$1" >/dev/null 2>&1; then return 0; fi
  useradd --system --home "$2" --shell /usr/sbin/nologin "$1"
}

own() {
  if is_real; then chown "$1" "$2"; fi
}

valid_domain() {
  case "$1" in
    ''|.*|*.|*..*|*[!A-Za-z0-9.-]*) return 1 ;;
  esac
  case "$1" in
    *.*) return 0 ;;
  esac
  return 1
}
