# Countdown

Describe a workout in plain words and get a timer that runs it.

Flask and Postgres behind a React app, served from one origin.

## Run it locally

You need Python 3.11+ (3.12 to match production), Node 22.22+, `make` and Postgres, running.

```bash
make setup    # dependencies, database, migrations and the commit hook; run it in each worktree
make dev      # http://localhost:5173, with the backend on 5001
```

To run two checkouts at once: `BACKEND_PORT=5002 FRONTEND_PORT=5174 make dev`. They share a database unless `DATABASE_URL` differs.

`backend/.env`:

| Variable | Needed for |
|---|---|
| `DATABASE_URL` | Defaults to `postgresql://localhost:5432/workout_timer` |
| `ANTHROPIC_API_KEY` | Parsing (first choice) |
| `OPENAI_API_KEY` | Parsing (backup) and exercise matching |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `GOOGLE_REDIRECT_URI` | Only if the callback differs from `<site>/api/auth/google/callback` |
| `FRONTEND_URL` | Local only: `http://localhost:5173`. `make dev` sets it |
| `SECRET_KEY` | Optional. Derived from another secret if missing |
| `PARSE_MODELS` | Optional. Overrides the model order, e.g. `openai:gpt-6-luna@low` |
| `RESEND_API_KEY` | Email, through [Resend](https://resend.com). Without it there are no alerts and no password reset |
| `ALERT_EMAIL` | Who to email when the server or someone's browser hits an error |
| `MAIL_FROM` | Turns on password reset, e.g. `Countdown <hello@example.com>`. The domain has to be verified in Resend |
| `SITE_URL` | Optional. Where links in emails point. Defaults to the Railway domain |
| `AI_DAILY_BUDGET_USD` | Optional, default 5. The most the AI may cost per UTC day. 0 switches it off |
| `AI_USER_DAILY` | Optional, default 100. Text requests per account per day |
| `AI_GUEST_TRIES` | Optional, default 3. Text requests without an account, in total |
| `AI_GUEST_IP_DAILY` | Optional, default 15. Guest text requests per network address per day |

## Check it

```bash
make          # every check: formatting, lint, types, tests and the build
make fix      # fixes formatting and most lint
make evals    # parsing accuracy, calls the real model and costs money
```

GitHub runs the same checks on pull requests and on `main`. The commit hook checks formatting and lint of what is staged. Tests create and drop a database named after the checkout; `TEST_DB` overrides the name and `TEST_ADMIN_URL` the server. `make help` lists the rest.

## Where things are

- `backend/parsing/`: text to workout. `evals/` measures it.
- `backend/services/sessions.py`: sign-in state.
- `backend/services/ai_budget.py`: what the AI may cost. Add a price there when adding a model.
- `backend/services/alerts.py`: emails errors. Anything logged at ERROR is sent.
- `backend/services/visits.py`: where people come from and what they do next, shown on the admin page. Add `?from=name` to a link you post to count it separately.
- `frontend/src/pages/Privacy.tsx`: says what is stored and who it is sent to. Change it whenever that changes.
- `backend/services/previews.py`: what a shared link looks like in a chat. Needs the built frontend, so not `npm run dev`.
- `frontend/src/timer/engine.ts`: the clock, as pure functions. `session.ts` connects it to sound, speech and saving.
- `frontend/src/lib/workout.ts`: the workout format and everything worked out from it.

## Deploy

Railway builds the `Dockerfile`, which runs migrations and then starts the server. Set the variables above, except `FRONTEND_URL`.

To see what the AI has cost:

```sql
SELECT period, scope, requests, cost_micros / 1e6 AS dollars FROM ai_usage
WHERE scope IN ('total', 'guests') OR scope LIKE 'model:%' ORDER BY period DESC, scope;
```
