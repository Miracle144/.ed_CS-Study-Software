# `.ed` Authenticated Frontend Pages Design

## Goal

Replace the authenticated dashboard placeholders with working Courses, Library,
Notes, Updates, and Admin Panel pages backed by the existing `/api` endpoints.
Keep the existing `.ed` dark visual system and responsive dashboard shell.

## Routing and access

- Keep all authenticated pages nested under the existing protected
  `/dashboard` route:
  - `/dashboard/courses`
  - `/dashboard/courses/:code`
  - `/dashboard/library`
  - `/dashboard/notes`
  - `/dashboard/updates`
  - `/dashboard/admin`
- Create one page component per view under `client/src/pages/`:
  `CoursesPage.jsx`, `CourseDetailPage.jsx`, `LibraryPage.jsx`,
  `NotesPage.jsx`, `UpdatesPage.jsx`, and `AdminPage.jsx`.
- Retain the five-item mobile navigation: Home, Courses, Library, Notes, and
  Updates. Show the Admin Panel link for admins and content managers.
- Allow `admin` and `content_manager` roles into the Admin Panel. Only admins
  see Founder Verification; both roles may use Publish Resource and Post
  Announcement. All other roles are redirected to `/dashboard`.

## Page behavior

### Courses and course details

- Fetch `/api/courses` and display all returned courses, status, resource/video
  counts, and enrollment state.
- On the coming-soon course, Notify Me calls
  `POST /api/courses/:id/waitlist` and reflects the returned `on_waitlist`
  value.
- Fetch `/api/courses/:code` on the detail route. Provide Resources and Videos
  tabs. Opening a resource records `opened` and shows its metadata preview;
  video links open the curated `video_url` in a new tab.

### Library

- Fetch courses for the course filter and fetch `/api/resources` with the
  selected course, type, semester, academic-session, and search filters.
- Resource cards show safe metadata and support Open and Mark completed
  actions. Both post the corresponding activity; completed state is local to
  the current page session because the API does not expose activity history.
- Open shows a metadata preview rather than a file: the resource API does not
  provide a file URL, and this work does not add signed R2 URL delivery.

### Notes

- Fetch and filter `/api/notes` by text and optional course.
- Support create, edit, and delete with the existing Notes API. Include a
  course selector for note associations, a clear create/edit form, and a
  browser confirmation before deletion.
- Show mutation results and errors without discarding the user’s input.

### Updates

- Fetch `/api/announcements`, visually distinguish unread items, and call
  `/api/announcements/:id/read` when marking an item read.
- Update the item’s read state only after the request succeeds.

### Admin Panel

- Founder Verification provides user search, selected-user confirmation via
  `/api/admin/founders/confirm`, and recent audit history via
  `/api/admin/founders/audit`.
- Publish Resource submits the required course, title, type, session,
  semester, and R2 object key metadata to `/api/resources`.
- Post Announcement submits title/body and optional course scope to
  `/api/announcements`.
- Content managers do not render or call Founder Verification endpoints.

## Data flow and UI states

- Use the existing `apiRequest` helper for every API call so the saved bearer
  token is attached consistently.
- Keep page data and mutation state local to each routed page. Reuse only small
  shared presentation helpers where they reduce repeated loading, empty, or
  error-state markup.
- Every page has loading, empty, and error states. Errors are visible with a
  retry path for reads; mutation errors stay with the relevant form/action.
- Disable duplicate submissions while a mutation is in progress.
- Resource previews and API responses never display R2 credentials or object
  keys.

## Visual system

Extend the dashboard styles using the established canvas `#0b0d17`, card
surface `#111524`, border `#1e2438`, and blue/indigo accents `#3b5bff` and
`#4f46e5`. Keep page headings and content left-aligned, use responsive card
layouts on desktop and compact stacked layouts on mobile, and preserve visible
keyboard focus styles.

## Tests and verification

Add focused frontend tests for nested route access, course loading and waitlist
updates, resource filter/activity calls and preview behavior, Notes CRUD and
validation, announcement read updates, and role-specific Admin Panel sections.
Run `npm test` and `npm run build` in `client`.
