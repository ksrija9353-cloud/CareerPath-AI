# CareerPath AI — PostgreSQL & Gemini Backend Setup Guide

This project includes a complete **Node.js + Express (`server.ts`)** backend with parameterized **PostgreSQL (`pg`)** persistence and **Gemini AI (`@google/genai`)** roadmap generation.

> **Preview Environment Note:** If PostgreSQL environment variables (`PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`) are not configured yet, `/api/health` automatically reports `"databaseMode": "firestore"` so the hosted preview remains operational with Firebase Authentication & Firestore. As soon as PostgreSQL credentials are configured and the schema is applied, the server runs in `"databaseMode": "postgresql"` and routes all student, roadmap, skill gap, resource, progress, and coordinator operations through PostgreSQL.

---

## 1. Environment Variables

Configure these secrets in your server environment or **Settings → Secrets** (never prefix secrets with `VITE_`):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes | Google Gemini API key for `/api/roadmap/generate` |
| `PGHOST` | Yes (for PostgreSQL) | PostgreSQL server host (or Cloud SQL Unix socket path) |
| `PGPORT` | Optional (default `5432`) | PostgreSQL port |
| `PGDATABASE` | Yes (for PostgreSQL) | Target database name (e.g. `careerpath_ai`) |
| `PGUSER` | Yes (for PostgreSQL) | PostgreSQL username |
| `PGPASSWORD` | Yes (for PostgreSQL) | PostgreSQL password |
| `PGSSL` | Optional (`false`) | Set to `true` for hosted TLS databases (e.g. Neon, RDS, Supabase) |
| `SESSION_SECRET` | Recommended | Random 32+ byte secret used to sign Bearer session tokens |

---

## 2. Create Database & Apply Schema

Create the PostgreSQL database and apply `/database/schema.sql`:

```bash
createdb careerpath_ai
psql "$DATABASE_URL" -f database/schema.sql
# Or with explicit host/user flags:
PGPASSWORD="$PGPASSWORD" psql -h "$PGHOST" -p "${PGPORT:-5432}" -U "$PGUSER" -d "$PGDATABASE" -f database/schema.sql
```

On server startup in PostgreSQL mode, the backend also idempotently seeds the `career_roles` and `learning_resources` tables from `src/data/careerCatalog.ts` so every role and curated learning link exists in SQL.

---

## 3. Run Application

```bash
npm install
npm run dev
```

Production build & start:

```bash
npm run build
npm start
```

---

## 4. API Endpoints Overview

- `GET /api/health` — Returns service health and active `databaseMode` (`postgresql` or `firestore`)
- `POST /api/auth/register` — Register Student or Placement Coordinator (`scrypt` password hash + Bearer token)
- `POST /api/auth/login` — Authenticate with email/password (`scrypt` + timing-safe compare)
- `GET /api/auth/me` — Fetch authenticated user's profile, roadmaps, skill assessments, and daily tasks
- `GET /api/profile` & `PUT /api/profile` — Read/update student academic details, skills, languages, and projects
- `GET /api/careers` — Retrieve career roles catalog (from PostgreSQL when configured)
- `POST /api/skills/analyze` & `GET /api/skills/assessments` — Run NLP skill gap analysis and save snapshots
- `POST /api/roadmap/generate` — Generate AI roadmap via Gemini API and persist to PostgreSQL
- `GET /api/roadmaps`, `PATCH /api/roadmaps/:id/progress`, `PATCH /api/roadmaps/:id/goal` — Load/update completed topics, milestones, projects, tasks, and weekly study goals
- `GET /api/daily-tasks`, `POST /api/daily-tasks`, `PATCH /api/daily-tasks/:id`, `DELETE /api/daily-tasks/:id` — Daily study task tracking
- `GET /api/resources`, `POST /api/resources/recommend`, `POST /api/resources/saved`, `POST /api/resources/completed` — Resource catalog, gap-prioritized recommendations, bookmarks, and completion state
- `GET /api/coordinator/analytics`, `GET /api/coordinator/pending`, `POST /api/coordinator/approve` — Role-restricted Placement Coordinator analytics & approval APIs
