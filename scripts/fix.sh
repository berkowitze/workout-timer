#!/usr/bin/env bash
# Fixes formatting and whatever lint can be fixed automatically.
set -u
cd "$(dirname "$0")/.." || exit
. scripts/lib.sh
need_backend
need_frontend

status=0
cd backend || exit
venv/bin/ruff check --fix . || status=1
venv/bin/black . || status=1
cd ../frontend || exit
npm run --silent lint -- --fix || status=1
node_modules/.bin/prettier --write --log-level warn src || status=1

[ $status -eq 0 ] || echo "Some problems above need fixing by hand." >&2
exit $status
