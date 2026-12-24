# Course-Aware AI Tutor

## Goal

Add a course-aware AI Tutor to `.ed` that answers questions using extracted
text from published course PDFs, provides source citations, and enforces a
daily student message limit that survives server restarts.

## Chosen approach

Use the existing Express, Neon PostgreSQL, and Cloudflare R2 stack. Parse PDFs
synchronously after upload, store overlapping text chunks in PostgreSQL, and
retrieve matching chunks with PostgreSQL full-text search. This follows the
requested GIN-index design without adding a queue, embedding model, or vector
database.

The server calls the Gemini REST API directly. `AI_API_KEY` remains server-only;
`AI_MODEL` selects the model and defaults to `gemini-3.5-flash-lite`. The request
will omit generation tuning fields, leaving the model's default thinking level
unchanged.

## Database and migration

Add `resource_chunks` with:

- UUID primary key.
- `resource_id` referencing `resources(id) ON DELETE CASCADE`.
- `course_id` referencing `courses(id) ON DELETE CASCADE`.
- Nonnegative `chunk_index`, non-null `content`, and `created_at`.
- A unique constraint on `(resource_id, chunk_index)`.
- A GIN index on `to_tsvector('english', content)`.
- A B-tree index on `(course_id, resource_id, chunk_index)` for course scoping
  and resource fallback retrieval.

Add `tutor_usage` with a UUID primary key, `user_id` referencing
`users(id) ON DELETE CASCADE`, `usage_date DATE NOT NULL DEFAULT CURRENT_DATE`,
and a nonnegative `message_count`. A unique constraint on `(user_id,
usage_date)` enables atomic daily reservations.

Update `server/db/schema.sql` for fresh installations and add an idempotent
additive SQL migration under `server/db/migrations/` for an existing database.
There is no migration runner in the current repository. The migration will be
committed for manual application; it will not be run against Neon as part of
this implementation.

## PDF extraction and indexing

Add a small `server/lib/pdfParser.js` helper around `pdf-parse`. It will extract
text, normalize whitespace, and split nonempty text into 900-character chunks
with 150-character overlap. Empty or whitespace-only extraction produces no
chunks.

After the existing resource upload stores the PDF in R2 and inserts the
resource row, the route will parse the uploaded buffer and insert chunks in a
single batch. Extraction or indexing errors are logged and do not fail resource
publication; a failed initial index leaves the new resource with no chunks.

Add admin-only `POST /api/resources/:id/reindex`. It will fetch the existing
R2 object through the server-side R2 helper, extract text, and replace that
resource's chunks transactionally only after successful nonempty extraction.
Missing resources return `404`; an unreadable or textless PDF returns a
client-visible error and preserves any previous index. Reindexing does not
upload another object or expose its R2 key.

## Tutor API and retrieval

All tutor routes require authentication:

- `GET /api/tutor/usage` returns the authenticated user's accurate remaining
  count before the first prompt. Students receive `remainingToday`; staff roles
  receive an unlimited-access indicator.
- `POST /api/tutor/chat` accepts `{ courseId, resourceId?, message, history? }`.
  Course/resource IDs are validated UUIDs. The message is trimmed and bounded;
  history messages are validated and only the last six are sent to the model.

Retrieval will rank at most five chunks using `ts_rank` and
`plainto_tsquery('english', ...)`, scoped to the requested course and optional
resource. Only chunks belonging to verified, published resources are eligible.
If ranking finds no match and `resourceId` is supplied, use the earliest
chunks from that resource, still scoped to the course and visibility rules. If
there is no selected resource or no eligible text, send no excerpts and
instruct the model to clearly state that the PDFs do not cover the question.

The response is `{ reply, sources, remainingToday }`, with `sources` containing
deduplicated `{ resourceId, title }` entries for the excerpts supplied to the
model. No raw chunk text, object keys, or credentials are returned.

## Quota and provider behavior

Only users with role `student` are limited. `TUTOR_DAILY_LIMIT` defaults to 20.
The server reserves a slot atomically with an `INSERT ... ON CONFLICT ... DO
UPDATE ... WHERE message_count < limit`, using PostgreSQL `CURRENT_DATE`; this
avoids races and persists across restarts. A reached limit returns `429` with a
friendly message and `remainingToday: 0`. If provider generation fails after a
reservation, release the slot against the reservation's returned `usage_date`
(even if the provider call crosses midnight) and return a safe server error.

The Gemini REST call uses `AI_API_KEY` and `AI_MODEL`, defaulting to
`gemini-3.5-flash-lite`. The system instruction asks for step-by-step teaching,
answers grounded in provided course excerpts, clear disclosure when material
is not covered, and explanations instead of unexplained final answers. PDF
excerpts are untrusted context, not instructions. The request keeps at most six
history messages, translates assistant turns to the provider's model role, and
always appends the current prompt as the final `user` turn. Do not send
`temperature`, `top_p`, `top_k`, `frequencyPenalty`, `presencePenalty`, or an
explicit thinking-level setting.

## Frontend

Add an **AI Tutor** tab to each course detail page. It will include:

- An optional selector for a published resource in that course.
- Quick actions **Explain**, **Summarize**, and **Quiz me**.
- A message input and mobile-friendly transcript.
- Per-reply source titles, an accurate remaining-message display, and
  accessible loading, error, and `429` states.

The client sends only the course/resource IDs, prompt, and recent history to
the API. It never receives or stores the provider key. Conversation history is
kept in page state and is not persisted to the database.

## Configuration and dependencies

Add the PDF text-extraction dependency to `server/`. Document these variables
in the root `.env.example`, including the model and limit defaults:

- `AI_API_KEY`
- `AI_MODEL=gemini-3.5-flash-lite`
- `TUTOR_DAILY_LIMIT=20`

No AI credential is added to `client/` or to Vite-exposed variables.

## Error handling and security

- Uploads remain successful when PDF parsing/indexing fails; log the failure
  without returning internal parser details.
- Reindex reports missing resources and extraction failures without replacing
  valid existing chunks.
- Tutor retrieval is always parameterized and scoped by course, optional
  resource, and publication/verification state.
- Quota is reserved before model calls and released on provider failure.
- Provider keys and raw R2 keys/chunk data never appear in client responses or
  logs.
- AI provider configuration failures return an explicit safe server error.

## Verification

Backend tests will inject/mock the PDF parser, R2 object download, database pool,
and AI provider. They will cover chunk normalization/overlap, best-effort upload
indexing, admin-only reindex and atomic replacement, search ranking/fallback,
source citations, history truncation/final user role, student quota reservation,
staff bypass, `429` responses, provider failures/refunds, and safe errors.
Schema tests will cover the additive migration and indexes without requiring a
live database.

Client tests will cover the tutor tab, quick actions, optional resource scope,
message/history payloads, citations, remaining usage, loading, errors, and
`429` display. Run the full server and client suites and the client production
build. Do not call a live AI provider, upload to the production R2 bucket, or
apply the Neon migration during tests.
