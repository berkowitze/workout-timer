#!/usr/bin/env bash
# Prepares a checkout. Safe to run again, for example after dependencies change.
# Usage: scripts/setup.sh [backend|frontend|database|hooks]...   (default: all four)
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh

make_venv() {
  local python
  # 3.12 first: it is what production runs. Every match on PATH is tried, because some
  # (a symlink to a Python from uv, for one) cannot create a working venv.
  while read -r python; do
    "$python" -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2>/dev/null || continue
    rm -rf backend/venv
    if "$python" -m venv backend/venv >/dev/null 2>&1; then
      echo "Created backend/venv with $("$python" --version) from $python"
      return
    fi
  done < <(type -ap python3.12 python3.13 python3.14 python3.11 python3)
  rm -rf backend/venv
  die "Could not create backend/venv. Python 3.11 or newer is needed, ideally 3.12."
}

backend() {
  backend/venv/bin/python -m pip --version >/dev/null 2>&1 || make_venv
  backend/venv/bin/python -m pip install --quiet --disable-pip-version-check \
    -r backend/requirements-dev.txt
}

frontend() {
  use_node
  (cd frontend && npm ci --no-audit --no-fund)
}

database() {
  need_backend
  cd backend
  venv/bin/python -m scripts.create_database
  venv/bin/alembic upgrade head ||
    die "Migrating failed. If a revision cannot be located, a branch with newer migrations has
used this database. Give this checkout its own with DATABASE_URL in backend/.env."
  cd ..
}

hooks() {
  local current
  current=$(git config core.hooksPath || true)
  if [ -n "$current" ] && [ "$current" != .githooks ]; then
    echo "core.hooksPath is already $current, so the commit hook was not installed." >&2
    return
  fi
  # A relative path is looked up in whichever worktree is committing.
  git config core.hooksPath .githooks
}

[ $# -gt 0 ] || set -- backend frontend database hooks
for part in "$@"; do
  case $part in
    backend | frontend | database | hooks) ;;
    *) die "Usage: $0 [backend|frontend|database|hooks]..." ;;
  esac
done
for part in "$@"; do
  echo "== $part"
  "$part"
done
echo "Done."
