#!/usr/bin/env bash
# Starts the backend and the frontend, and stops both on Ctrl-C or when either one exits.
# Set BACKEND_PORT and FRONTEND_PORT to run a second checkout next to the first.
set -um # -m: see check.sh
cd "$(dirname "$0")/.." || exit
. scripts/lib.sh
need_backend
need_frontend

export BACKEND_PORT=${BACKEND_PORT:-5001} # vite.config.ts reads it
port=${FRONTEND_PORT:-5173}
export FRONTEND_URL=http://localhost:$port

# Without this, the frontend would quietly talk to another checkout's backend.
for p in "$BACKEND_PORT" "$port"; do
  if (exec 3<>"/dev/tcp/localhost/$p") 2>/dev/null; then
    die "Port $p is in use. Stop what is using it, or set BACKEND_PORT and FRONTEND_PORT."
  fi
done

pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill -- "-$pid" 2>/dev/null; done
}
trap cleanup EXIT
trap 'exit 130' INT TERM

(cd backend && exec venv/bin/flask --app app run --debug --port "$BACKEND_PORT") </dev/null &
pids+=($!)
(cd frontend && exec node_modules/.bin/vite --port "$port" --strictPort) </dev/null &
pids+=($!)

while kill -0 "${pids[0]}" 2>/dev/null && kill -0 "${pids[1]}" 2>/dev/null; do sleep 1; done
echo "One of the servers stopped, so the other is being stopped too." >&2
exit 1
