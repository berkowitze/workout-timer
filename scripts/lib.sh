# Shared by the other scripts, which source it from the repo root.

die() {
  echo "$*" >&2
  exit 1
}

node_ok() {
  "$1" -e 'const [a, b] = process.versions.node.split(".").map(Number);
    process.exit((a === 22 && b >= 22) || a >= 24 ? 0 : 1)' 2>/dev/null
}

# Puts a Node the frontend supports first on PATH. An old default is common with nvm,
# so look at what nvm has installed before giving up.
use_node() {
  local dir
  node_ok node && return
  for dir in "${NVM_DIR:-$HOME/.nvm}"/versions/node/v22.*/bin; do
    if node_ok "$dir/node"; then
      PATH="$dir:$PATH"
      return
    fi
  done
  die "Node 22.22 or newer is needed, found $(node -v 2>/dev/null || echo none). With nvm: nvm install"
}

need_backend() {
  [ -x backend/venv/bin/ruff ] || die "The backend is not installed in this checkout. Run: make setup"
}

need_frontend() {
  [ -x frontend/node_modules/.bin/prettier ] ||
    die "The frontend is not installed in this checkout. Run: make setup"
  use_node
}
