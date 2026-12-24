# Notes and Library Redesign

## Status

Approved design scope for Phase 3. Implementation has not started.

## Goal

Redesign the authenticated Notes and Library screens to match the existing dark/light theme system, while preserving current authentication, resource, and note flows. Add only the small additive backend capabilities needed for the requested resource metadata, download behavior, and full-note AI summaries.

## Existing Behavior

- `/dashboard/notes` uses `GET /api/notes`, `POST /api/notes`, `PATCH /api/notes/:id`, and `DELETE /api/notes/:id`.
- Notes support `title`, plain-text `content`, `course_id`, and `resource_id`. Note content is limited to 20,000 characters.
- `/dashboard/library` uses `GET /api/resources`, signed PDF URLs from `GET /api/resources/:id/file`, and activity events from `POST /api/resources/:id/activity`.
- Resource uploads are PDF-only and are available through the existing Admin Panel to admins and content managers.
- The resource list currently has no file-size or AI-indexing fields. Uploaded resources have `resource_chunks` rows when text indexing succeeds.
- AI Tutor chat accepts a message up to 2,000 characters and persists student usage in `tutor_usage`.

## Design Decisions

### Notes

- Keep `/dashboard/notes` and update the existing `NotesPage` rather than introduce a new route or editor subsystem.
- Desktop uses a split pane: a roughly 320px note list on the left and a spacious editor on the right. The list includes note count, search/course filters, title, course badge, linked resource title when available, and updated time.
- On mobile, show the note list first and open a selected note in a full-screen editor with a clear back-to-list action. Keep the new-note action reachable from the list.
- Keep explicit Save/Save changes behavior and the existing note CRUD requests, error handling, and delete confirmation. Do not introduce autosave.
- Keep note content as plain text in the existing API/database field. Formatting controls insert Markdown markers for bold, italic, underline-style emphasis, lists, code, and links; no rich-text storage or Markdown dependency is added.
- Continue using the existing course and resource IDs. Populate optional resource selection and linked-resource titles from the existing published resources endpoint; do not change note API response shapes.
- Share the current note through the native Web Share API when available, with a clipboard fallback. Surface failures visibly.
- Add an authenticated `POST /api/tutor/summarize-note` endpoint accepting a note title and up to 20,000 characters of note content. It uses the existing configured AI provider and shares the existing student daily quota. It summarizes only the submitted note text; it does not claim PDF citations or course grounding. Return the summary and remaining quota. Show the result separately and require an explicit action to insert it into the editor.
- Refactor quota reservation/release into shared Tutor logic so chat and note summaries enforce the same persisted limit. A failed provider request releases its reservation.
- Keep the requested calm dark-only ambient wallpaper treatment behind the writing pane, using a readability scrim. Light mode remains a clean white editor surface.

### Library

- Keep `/dashboard/library` and the existing resource/file/activity routes.
- Present a `Library` heading and searchable resource list with a prominent search input. `Cmd/Ctrl+K` focuses search without interfering with text inputs or browser shortcuts elsewhere.
- Use type pills `All`, `PDFs`, and `Past Questions`. Normalize `resource_type` by trimming and lowercasing; `Past Questions` matches `past_questions`, `PDFs` includes other resource types, and `All` includes both.
- Provide course, academic-session, and semester selectors whose values are derived from the returned resource collection. Apply search and filters client-side over the existing list response; paginate the visible results client-side in pages of 12 and show the visible/total count.
- Resource cards show title, course, type, session, semester, exact file size when known, and an AI-indexed indicator derived from whether indexed chunks exist.
- `Open` preserves the current signed-URL and `opened` activity behavior. `Download` uses the existing file endpoint with an optional download-disposition query and records the existing `downloaded` activity. The default file endpoint behavior remains inline/open.
- `Ask AI Tutor` links to the resource's course detail with `tab=tutor` and `resourceId` query parameters. The course page selects the Tutor tab and the corresponding PDF without sending a chat request automatically.
- Show `+ Upload PDF` only to `admin` and `content_manager`; it navigates to the already role-protected Admin Panel resource-publishing form rather than duplicating upload behavior.
- Preserve visible loading, empty, API error, file-access error, and activity feedback states.

### Additive Resource Metadata and Migration

- Add nullable `resources.file_size_bytes BIGINT` with a nonnegative check to `schema.sql` and an idempotent migration.
- New uploads persist the exact in-memory PDF buffer length. Existing rows remain `NULL`; the UI displays `Size unavailable` for those rows. No R2-wide backfill is included.
- Include `file_size_bytes` in resource list/create responses as an additive field.
- Add `ai_indexed` to the resource-list response as a boolean computed with `EXISTS` against `resource_chunks`. Do not persist a second indexing flag that could drift from actual chunk state.
- Add an optional download query parameter to the existing signed-file route. When requested, sign an attachment content disposition; leave existing callers and response shape unchanged.

### Compatibility and Scope

- Do not change login, authorization boundaries, existing note CRUD payloads, resource upload payloads, AI Tutor chat payloads, or R2 object storage behavior.
- Add no database pagination or resource taxonomy changes. Filters and pagination remain client-side because the current list endpoint returns the full filtered collection and no page metadata.
- Do not invent file sizes for legacy records, claim indexed status without chunks, or expose AI provider credentials to the client.
- Keep all visual changes compatible with the existing `ThemeContext`, responsive shell, and shared CSS tokens.

## Testing and Acceptance

- Notes: verify create/edit/delete still use the existing endpoints; Markdown toolbar actions insert expected text; course/resource selection is saved; mobile list/detail navigation works; share fallback and summary insertion/error states are usable.
- AI summary route: verify authentication, input validation at the note-content limit, provider invocation, quota exhaustion (`429`), quota reservation release after provider failure, and remaining-quota response.
- Library: verify type/course/session/semester/search filtering, pagination/counts, keyboard shortcut focus, role-based upload CTA visibility, course Tutor deep-link selection, file opening, download disposition, and activity events.
- Resource API: verify new uploads store byte size, existing nullable sizes serialize safely, and `ai_indexed` accurately reflects indexed chunks.
- Verify Dark and Light themes at desktop and mobile widths, including Notes editor readability.
- Run all server/client tests, syntax checks, client lint, production build, and `git diff --check`.
- Confirm existing API callers and default signed-file behavior remain unchanged.
