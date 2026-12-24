# Landing Page and Courses Overview Redesign

## Status

Approved design scope for the first remaining redesign slice. Implementation has not started.

## Goal

Bring the public landing page and authenticated course catalog into the existing `.ed` Dark/Light theme system and Apple-inspired visual language while preserving current navigation, authentication, and API behavior.

## Existing Behavior

- `/` renders `LandingPage`, which already contains the requested hero, available-course preview, feature cards, pricing cards, and footer.
- The searchable course catalog is protected at `/dashboard/courses`.
- `CoursesPage` loads `/api/courses`, which returns course identity/status, enrollment and waitlist state, resource count, and video count.
- Coming-soon waitlist changes use `POST /api/courses/:id/waitlist`.
- Neither the course schema nor the catalog response provides credit values or student-progress values.

## Design Decisions

### Public Landing Page

- Preserve the existing landing-page route, registration/login targets, section links, content, and course-preview structure.
- Polish the existing frosted sticky navbar and retain responsive mobile navigation.
- Add an accessible compact theme toggle in the public navbar, backed by the existing `ThemeContext`; it toggles Dark/Light and persists through the existing preference mechanism.
- Continue using the established dark and light CSS tokens; avoid page-specific hard-coded palette values where theme tokens exist.

### Authenticated Course Catalog

- Preserve `/dashboard/courses` and its authenticated access boundary.
- Add client-side search over course code/title and status filter pills: All Courses, Active, Coming Soon. The existing API does not accept search/status filters, so do not add new query parameters or requests.
- Refine course cards with code/title, active or coming-soon status, resource/video counts, enrollment state, and a clear course-detail link for active courses.
- Keep waitlist controls limited to coming-soon courses and use the existing endpoint. Preserve loading, disabled, and visible error feedback behavior.
- Do not display invented progress bars or credit counts. Add those only after authoritative values are available from the backend.

### Compatibility and Scope

- Do not modify server code, database schema, API contracts, PWA configuration, or authentication behavior in this slice.
- Phase 3 (Notes and Library) and Phase 4 (Course Detail/AI Tutor and global GlassBanner) remain separate follow-up design and implementation cycles.

## Testing and Acceptance

- Verify the public theme toggle changes the effective theme and remains accessible by name/state.
- Verify course search matches code/title and status filters include/exclude the expected courses.
- Verify the coming-soon waitlist control calls the existing endpoint, reflects its returned state, and reports request failures.
- Verify the landing page and catalog remain usable at desktop and mobile widths in Dark and Light modes.
- Run all client tests, lint, production build, and `git diff --check`.
- Confirm server/API files and route access rules remain unchanged.
