# Rebuild: what to review

New features come first because those are the ones to keep or cut.

## New features

Each can be removed without affecting the others.

| Feature | What it does | Main file |
|---|---|---|
| Your own library | Workouts belong to an account. Edit, rename, delete, stop sharing. | `backend/routes/workouts.py` |
| Community search | Search shared workouts by name, sort by most run or newest. | `frontend/src/pages/Library.tsx` |
| History | Past runs, this week's total, day streak, and a Repeat button. | `frontend/src/pages/History.tsx` |
| Guest runs carry over | Runs done signed out move into the account on sign-in. | `backend/routes/attempts.py` |
| Spoken cues | Optional. Says the next exercise out loud. Off by default. | `frontend/src/timer/speech.ts` |
| Sound settings | Volume, test sound, vibration, get-ready length, play in silent mode (iPhone). | `frontend/src/ui/SettingsDialog.tsx` |
| Timer controls | Previous, +15s, and the whole screen as a pause or done button, swipe left or right to change exercise. Keyboard: space, arrows, enter, M, escape. | `frontend/src/pages/Run.tsx` |
| Resume after reload | A closed or reloaded tab comes back paused where it was. | `frontend/src/timer/session.ts` |
| Undo | For every edit, including AI changes. | `frontend/src/lib/draft.ts` |
| Start over | Back to the first screen with your original text, and a link back to the workout you left. | `frontend/src/pages/Create.tsx` |
| Starter timers | Tabata, 40/20, EMOM, 5 × 5. These need no account. | `frontend/src/lib/templates.ts` |
| Max and decimal amounts | "Pushups to failure", "1.5 miles". | `backend/parsing/schema.py` |
| Length estimate | "About 20 min", with rough paces for reps and distances. | `frontend/src/lib/workout.ts` |
| Copy as text, home screen icon | Small extras. | |

## What was wrong, and the fix

**Sign-in not lasting.** Tokens expired after a fixed 7 days, and any 401, even a mistyped password, wiped the token and reloaded the page. Sign-in is now a session stored on the server with a cookie scripts can't read. It lasts 180 days and renews as you use the app. Only a definite "signed out" answer signs you out, never an outage.

**Timer glitches.** At the end of a step, a leftover animation frame could fire the change twice and skip an exercise. Background tabs also froze the clock. The new timer works everything out from timestamps.

**No sound.** Each beep created its own audio context outside a tap, which browsers block. There is now one, unlocked by Start, with sounds scheduled ahead on the audio clock.

**Security, found along the way.** Any signed-in user could overwrite anyone's workout. The token secret fell back to a constant in the repo. All visitors shared one rate limit. All fixed.

## Parsing

One call to a model with a strict output format, then validation. Claude Sonnet 5.6 (low effort) goes first. GPT-6.1 Terra takes over if it fails, and is started alongside it after 4 seconds without an answer. The whole request stops at 20 seconds.

Results on 82 cases, each run twice:

| Model | Correct | Median | Slowest 5% start at |
|---|---|---|---|
| Sonnet 5.6, low (in use) | 164/164 | 1.7s | 6.0s |
| GPT-6.1 Terra, no reasoning (backup) | 157/164 | 2.3s | 4.6s |

These times are for each model alone, without the 4 second overlap. An earlier round of 77 cases, also run twice, covered more models:

| Model | Correct | Median | Slowest 5% start at |
|---|---|---|---|
| Sonnet 5.6, low | 153/154 | 1.7s | 5.0s |
| GPT-6.1 Terra, no reasoning | 153/154 | 2.4s | 4.8s |
| GPT-6 Luna, low | 150/154 | 1.9s | 4.4s |
| Haiku 5.5, low | 148/154 | 2.0s | 4.9s |
| GPT-5.4 mini, low | 141/154 | 1.6s | 3.5s |

Sonnet costs more per request than Haiku or Luna. To switch, set `PARSE_MODELS`. Cases were partly tuned while building, so treat the scores as a comparison, not a promise. Groq was not measured because its free tier limits are too low.

"Rest between exercises" followed by a longer rest between rounds has its own cases, so a stray short rest before the long one counts as a failure.

## Before deploying

1. Set `ANTHROPIC_API_KEY` on Railway. Without it, parsing uses only the OpenAI model. `OPENAI_API_KEY` is still needed for the backup and for exercise matching.
2. Everyone has to sign in once more.
3. The database migration runs on deploy and only adds to the schema. For local development, run it yourself: `cd backend && venv/bin/alembic upgrade head`.

## Behaviour changes to know about

- Shared workouts saved before this have no recorded owner, so nobody can edit or delete them in the app. They still open and run.
- Using Google on an account that had a password removes the password, because the app never checked who owned the email address.
- New passwords need 8 characters. Existing ones still work.
- Building from text needs an account, as before. Starter timers and building by hand don't.

## Not tested

- A real iPhone or Android phone: sound with the silent switch on, screen staying awake, vibration, spoken cues.
- A full Google sign-in. The redirect and the return step are tested separately.
- The Docker image itself. Its steps were run outside Docker.

## Left out on purpose

- Password reset and email verification (needs an email provider)
- Running offline from a cold start
- Plan 4, monetization
