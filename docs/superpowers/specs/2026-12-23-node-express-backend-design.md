# Node.js + Express Backend Design

## Goal

Initialize a CommonJS Node.js backend in `/server` for `.ed` (CS Study
Software v1), with a PostgreSQL foundation and a minimal health endpoint.

## Structure and runtime

- `/server/package.json` owns the backend package and its dependencies:
  `express`, `pg`, `dotenv`, `cors`, `bcryptjs`, `jsonwebtoken`, and `zod`.
- `/server/index.js` loads environment configuration, creates the Express app,
  applies JSON and CORS middleware, mounts placeholder API routers, exposes
  `GET /api/health`, and starts the configured HTTP port when run directly.
- `/server/db/index.js` exports a shared PostgreSQL pool configured from
  `DATABASE_URL`; hosted Neon/Supabase PostgreSQL connections use TLS with
  certificate verification enabled.
- `/server/routes/` contains small placeholder routers for the initial API
  areas. They do not implement authentication or business operations yet.
- `.env.example` documents the port, database URL, JWT secret, and CORS origin.

## Database schema

`/server/db/schema.sql` creates the requested tables with UUID identifiers,
timestamps, relational foreign keys, suitable unique constraints, and checks
for enumerated values. `users` stores a unique email, password hash, the
requested role (`student`, `content_manager`, `admin`) and tier (`free`,
`standard`, `founder`), plus nullable `tier_expires_at`.

The schema includes `founder_audit_log`, `courses`, `enrollments`, `resources`,
`course_videos`, `notes`, `announcements`, `notification_reads`,
`resource_activity`, and `course_waitlist`. Course-associated data references
its course, and user-associated data references its user where applicable.
Course seed rows are `COS 101`, `COS 103`, `STA 111`, `MTH 101`, and `PHY 101`
with `active` status, plus `PHY 107` with `coming_soon` status. Seed inserts
are repeatable by unique course code.

## Behavior and validation

The health endpoint is a process liveness response and does not claim that the
database is reachable. Database errors remain visible to callers of the pool;
this initialization does not add broad error fallbacks or authentication
behavior. Validation will use the package's available install/build checks,
syntax checks, and direct checks of the SQL and health route where practical.

## Out of scope

Authentication flows, production migrations, role-based authorization,
business endpoints, and database-backed readiness checks are not part of this
initialization.
