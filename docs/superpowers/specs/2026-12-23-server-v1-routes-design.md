# `.ed` v1 Backend Routes Design

## Goal

Implement the existing Express router placeholders for courses, resources,
notes, and announcements. Preserve the CommonJS structure, per-router database
injection, `zod` request validation, and `node:test` integration-test style
already used by the backend.

## Architecture

- Keep one router module per domain under `server/routes/`.
- Follow the existing `createXRouter({ getPool })` pattern so handlers use
  parameterized PostgreSQL queries and tests can inject mock pools.
- The routers are already mounted in `server/index.js`; no mount-path changes
  are required.
- Require authentication for all course, resource, note, and announcement
  endpoints. Restrict resource and announcement creation to
  `admin`/`content_manager`.

## Schema

Update `server/db/schema.sql` for fresh database initialization; do not add a
migration for an already-initialized database.

- Add `courses.sort_order` and seed values that preserve the requested order:
  COS 101, COS 103, STA 111, MTH 101, PHY 101, then PHY 107.
- Add `academic_session`, `semester`, `r2_object_key`, `is_verified`, and
  `is_published` to resources. Add uniqueness for
  `(course_id, title, academic_session, resource_type)`.
- Make `notes.course_id` nullable and add nullable `notes.resource_id` with a
  foreign key that sets it to null when its resource is deleted.
- Add nullable `announcements.course_id`; null represents a global
  announcement, and deleting a course leaves the announcement global.

Resource API responses contain only public metadata; they never include the
R2 object key or storage credentials.

## Route contracts

### Courses

- `GET /api/courses` returns `{ courses }`, ordered by `sort_order` then `code`.
  Each course includes `is_enrolled`, `on_waitlist`, `resource_count`, and
  `video_count`; counts include only verified and published resources.
- `GET /api/courses/:code` returns `{ course, resources, videos }`. Resources
  are metadata-only and verified/published; videos are ordered by `position`.
- `POST /api/courses/:id/waitlist` toggles membership and returns
  `{ on_waitlist }`. Only `coming_soon` courses accept waitlist changes. Lock
  the course row while toggling so concurrent requests serialize; return 404
  for an unknown course and 409 for a course that is not coming soon.

### Resources

- `GET /api/resources` accepts validated `course_id`, `resource_type`,
  `semester`, `academic_session`, and `q` filters and returns only verified,
  published resources as `{ resources }`. Search `q` against resource title
  and description.
- `POST /api/resources` accepts required course/title/type/session/semester/R2
  key metadata and optional description. Set `uploaded_by` to the current
  user and set both `is_verified` and `is_published` to true. Return 409 for a
  duplicate metadata tuple, including conflicts detected by the unique
  constraint.
- `POST /api/resources/:id/activity` accepts only `opened`, `downloaded`, or
  `completed`. Record activity only for a currently visible resource; return
  404 for an unknown or unpublished/unverified resource.

### Notes

- `GET /api/notes` supports optional `q` and `course_id` filters and returns
  only the current user's notes.
- `POST /api/notes` creates a note with a required title and content plus
  optional `course_id` and `resource_id`.
- `PATCH /api/notes/:id` updates only supplied note fields; reject an empty
  patch.
- `DELETE /api/notes/:id` removes the current user's note.
- Return 404 for missing notes and notes owned by another user. Responses use
  `{ notes }` for lists and `{ note }` for single-note operations; deletion
  returns 204.

### Announcements

- `GET /api/announcements` returns published global and course announcements
  with `is_read` for the current user.
- `POST /api/announcements/:id/read` records a read idempotently and returns
  404 when the announcement is not available.
- `POST /api/announcements` is limited to admins and content managers. It
  accepts title/body and an optional course ID (null means global); new
  announcements are published immediately.

## Validation and errors

- Validate query strings, path UUIDs, and JSON request bodies with `zod`.
- Return 400 with the existing `{ error: 'Invalid request', details }` shape
  for invalid input.
- Let database failures reach Express error handling rather than returning a
  success-shaped fallback.
- Preserve `requireAuth` 401 and `requireRole` 403 behavior.

## Tests and verification

Add focused integration tests in `server/test/` for the route behavior,
authorization, validation, safe resource serialization, waitlist toggling,
duplicate resources, owner isolation, and announcement read idempotency.
Extend schema assertions for the new columns and constraints. Run
`npm test` in `server` and run `node --check` over the server JavaScript files.
