# Job Application Tracker Portal

A full-stack portal for tracking job applications through every stage (Saved → Applied → OA → Screen → Technical → HM → Offer). Each application holds its own tasks with reminders, contacts, resume and cover-letter uploads, notes and stage history. The portal also has analytics (funnel, response rate, time to response) and a JD keyword extractor with a resume match score.

## One-command deploy

You only need **Docker Desktop**, nothing else.

```bash
./runall.sh          # macOS / Linux / WSL / Git Bash
runall.cmd           # Windows (double-click works too) → runs runall.ps1
```

`runall` does the following:

1. Checks that Docker is installed and running, and warns about busy ports.
2. Creates `.env` from `.env.example` with a random `JWT_SECRET`.
3. Builds the images for **api**, **worker**, **web** and **nlp**.
4. Starts **postgres** and **redis**, and waits until they are healthy.
5. Starts **nlp**, then **api** (the API syncs the Prisma schema and seeds demo data), then **worker** (BullMQ reminders), then **web**.
6. Health-checks every service and prints the URLs.

| Service | URL |
|---|---|
| Web app | http://localhost:3000 (demo login: `demo@jobtracker.dev` / `demo1234`) |
| API | http://localhost:3001/health |
| NLP (FastAPI docs) | http://localhost:8000/docs |

Other commands:

```bash
./runall.sh status        # container state + HTTP health of nlp/api/web
./runall.sh logs api      # follow one service (or all with no name)
./runall.sh dev           # infra in Docker; api, worker, web and nlp run locally with hot reload (needs Node 20+, Python 3.10+)
./runall.sh test          # Jest (API) + pytest (NLP)
./runall.sh restart       # rebuild and restart
./runall.sh down          # stop and keep data
./runall.sh reset         # stop and delete all volumes
```

On Windows the same commands are `.\runall.ps1 status`, `.\runall.ps1 logs api` and so on. `dev` mode is bash-only, so on Windows use WSL or Git Bash for it.

## Architecture

```
            ┌──────────── browser ────────────┐
            │  Next.js + Tailwind (PWA) :3000 │
            └──────────────┬──────────────────┘
                 /api/* same-origin proxy (httpOnly JWT cookie)
                           ▼
   ┌───────────────── NestJS API :3001 ──────────────────┐
   │ auth · applications · tasks · contacts · docs ·      │──► FastAPI NLP :8000 (/keywords, /match)
   │ reports · import          (Prisma ORM)               │      ↳ falls back to a local extractor if it is down
   └──────┬──────────────┬──────────────┬─────────────────┘
          ▼              ▼              ▼
     PostgreSQL     Redis (BullMQ)   uploads volume (or S3)
                         │
                         ▼
                 Reminder worker ──► e-mail with .ics (SMTP), or stored .ics file
```

```
apps/web     Next.js 14 (App Router): Kanban board, list, tasks, contacts, reports, import
apps/api     NestJS 10 + Prisma 5: REST API, reminder worker (src/worker.ts), seed (src/seed.ts)
apps/nlp     FastAPI keyword + match-score microservice
infra        docker-compose.yml for the whole stack
runall.*     deploy scripts (bash, PowerShell, cmd)
```

## Features

- **Auth**: JWT in an httpOnly cookie, bcrypt password hashing, rate limiting (10/min on login and register), and per-user ownership checks on every row.
- **Pipeline board**: drag cards between stage columns. Every move is logged in `StageChange` with an optional note.
- **Application detail drawer**: edit fields and tags; manage tasks (with `.ics` download), documents (resume, cover letter, portfolio; PDF/DOC/DOCX/TXT/MD only, 5 MB max). Files go on a Docker volume and are streamed only to their owner. Set `STORAGE_DRIVER=s3` to use AWS S3 or Cloudflare R2 with 5-minute signed URLs, notes, contacts at the company, and stage history.
- **Reminders**: each task schedules a delayed BullMQ job 30 minutes before it is due (configurable with `REMINDER_LEAD_MINUTES`). The worker e-mails an ICS invite when `SMTP_*` is set, and otherwise writes the `.ics` file to the `reminders` volume.
- **Quick add**: paste the JD text (and URL), and the role and company are extracted heuristically, with no server-side scraping.
- **CSV / JSON import** with per-row error reporting, plus a sample CSV. **CSV export** from the list view.
- **Keyword extraction and match score**: about 37 skills with aliases and word-boundary matching (so "JavaScript" does not count as Java). Paste a resume to get coverage and the missing skills.
- **Reports**: applications per week, a cumulative stage funnel, response rate, offer rate, average days to first response, open and overdue tasks, and counts by source.
- **PWA**: a manifest plus a service worker that caches the app shell.

## API

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register`, `/auth/login`, `/auth/logout` · GET `/auth/me` | sets/clears the `token` cookie (Bearer also accepted) |
| GET/POST | `/applications` | `?q=&stage=&tag=` quick search |
| GET/PATCH/DELETE | `/applications/:id` | detail includes tasks, docs, notes, history and company contacts |
| PATCH | `/applications/:id/stage` | `{stage, note?}` |
| POST/DELETE | `/applications/:id/notes[/:noteId]` | |
| POST | `/applications/:id/skills` · `/applications/:id/match` | NLP extract · `{resumeText}` |
| GET/POST · PATCH/DELETE | `/tasks` · `/tasks/:id` | `?upcoming=true` |
| GET | `/tasks/:id/ics` | calendar file |
| GET/POST · PATCH/DELETE | `/contacts` · `/contacts/:id` | |
| POST · GET · DELETE | `/docs` (multipart) · `/docs/:id/url` · `/docs/:id` | |
| GET | `/reports/summary` | KPIs, funnel, perWeek |
| POST | `/import/csv` · `/import/quick-add` · `/import/quick-add/preview` | |
| POST | NLP `/keywords` · `/match` | |

## Changes from the original spec

- The weekly report query used `$queryRawUnsafe` with string interpolation, which allowed SQL injection. It now uses the parameterised `$queryRaw` tagged template.
- `updatedAt` now uses `@updatedAt`. Child rows cascade on delete. A `StageChange` model was added so the funnel and velocity metrics can be computed.
- The reminder worker in the spec read `job.data.dueAt`, which was never set. It now loads the task from the database.
- The skill regex now matches on word boundaries, so it no longer counts "java" inside "javascript" or "rest" inside "rest of the day".
- The spec's MinIO container was dropped because MinIO deleted its official Docker images in September 2026. Documents use a local volume by default, and any S3-compatible service can be plugged in instead.
- The schema is applied with `prisma db push` at container start, so there are no migration files to generate. Switch to `prisma migrate` once the schema settles.

## Tests

- `apps/api/test/skills.spec.ts`: skill extraction, match score, quick-add parsing and KPI maths (Jest).
- `apps/nlp/test_skills.py`: extractor and `/match` endpoint (pytest).
- `apps/web/e2e/flow.spec.ts`: Playwright run that registers a user, adds an application, moves its stage and completes a task. Run it with the stack up: `cd apps/web && npx playwright install chromium && npm run e2e`.
- `.github/workflows/ci.yml`: builds and tests each app, then runs `./runall.sh up` end to end.
