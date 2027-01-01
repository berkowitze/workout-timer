#!/usr/bin/env bash
# Runs the checks side by side and prints the output of those that fail.
# Usage: scripts/check.sh [backend|frontend]
set -um # -m gives each check its own process group, so stopping it stops its children
cd "$(dirname "$0")/.." || exit
. scripts/lib.sh

part=${1:-all}
case $part in all | backend | frontend) ;; *) die "Usage: $0 [backend|frontend]" ;; esac
[ "$part" = frontend ] || need_backend
[ "$part" = backend ] || need_frontend

logs=$(mktemp -d)
names=()
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill -- "-$pid" 2>/dev/null; done
  rm -rf "$logs"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

check() { # name, folder, command...
  local name=$1 dir=$2
  shift 2
  (
    SECONDS=0
    if (cd "$dir" && "$@") >"$logs/$name" 2>&1 </dev/null; then
      printf '  ok    %-9s %ss\n' "$name" "$SECONDS"
    else
      printf '  FAIL  %-9s %ss\n' "$name" "$SECONDS"
      exit 1
    fi
  ) &
  names+=("$name")
  pids+=($!)
}

if [ "$part" != frontend ]; then
  check black backend venv/bin/black --check .
  check ruff backend venv/bin/ruff check .
  check mypy backend venv/bin/mypy app.py services parsing routes
  check pytest backend venv/bin/python -m pytest tests
fi
if [ "$part" != backend ]; then
  check prettier frontend node_modules/.bin/prettier --check src
  check eslint frontend npm run lint
  check vitest frontend npm test
  check build frontend npm run build
fi

failed=()
for i in "${!pids[@]}"; do
  wait "${pids[$i]}" || failed+=("${names[$i]}")
done

if [ ${#failed[@]} -eq 0 ]; then
  echo "All checks passed."
  exit
fi
for name in "${failed[@]}"; do
  printf '\n=== %s ===\n' "$name"
  cat "$logs/$name"
done
printf '\nFailed: %s\n' "${failed[*]}"
case " ${failed[*]} " in
  *" black "* | *" ruff "* | *" prettier "* | *" eslint "*) echo "make fix repairs formatting and most lint." ;;
esac
exit 1
