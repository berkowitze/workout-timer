# Countdown

Describe a workout in plain words and get a timer that runs it.

Flask and Postgres behind a React app, served from one origin.

## Run it locally

You need Python 3.11+, Node 22.22+ and Postgres.

```bash
createdb workout_timer
cd backend
python3 -m venv venv
venv/bin/pip install -r requirements-dev.txt
venv/bin/alembic upgrade head
venv/bin/python app.py          # http://localhost:5001
```

```bash
cd frontend
npm install
npm run dev                     # http://localhost:5173, proxies /api
```

`backend/.env`:

| Variable | Needed for |
|---|---|
| `DATABASE_URL` | Defaults to `postgresql://localhost:5432/workout_timer` |
| `ANTHROPIC_API_KEY` | Parsing (first choice) |
| `OPENAI_API_KEY` | Parsing (backup) and exercise matching |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `GOOGLE_REDIRECT_URI` | Only if the callback differs from `<site>/api/auth/google/callback` |
| `FRONTEND_URL` | Local only: `http://localhost:5173` |
| `SECRET_KEY` | Optional. Derived from another secret if missing |
| `PARSE_MODELS` | Optional. Overrides the model order, e.g. `openai:gpt-6-luna@low` |

## Check it

```bash
cd backend && venv/bin/python -m pytest tests     # creates its own database
cd frontend && npm test && npm run lint && npm run build
cd backend && venv/bin/python -m evals.run -v     # parsing accuracy, calls the real model
```

## Where things are

- `backend/parsing/`: text to workout. `evals/` measures it.
- `backend/services/sessions.py`: sign-in state.
- `frontend/src/timer/engine.ts`: the clock, as pure functions. `session.ts` connects it to sound, speech and saving.
- `frontend/src/lib/workout.ts`: the workout format and everything worked out from it.

## Deploy

Railway builds the `Dockerfile`, which runs migrations and then starts the server. Set the variables above, except `FRONTEND_URL`.
