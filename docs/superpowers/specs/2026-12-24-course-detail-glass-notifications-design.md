# Course Detail and Glass Notifications

## Status

Design approved in chat; implementation has not started.

## Goal

Complete Phase 4 of the `.ed` interface redesign by refining course details and the AI Tutor, adding a dedicated Past Questions view, and introducing a reusable global glass notification for successful study and publishing actions. Preserve existing authentication, API calls, resource activity, and Tutor request behavior.

## Existing Behavior

- `/dashboard/courses/:code` fetches the course, resources, and curated videos through the existing course API.
- Course detail currently has Resources, Videos, and Tutor tabs. Tutor chat sends to the existing endpoint and renders returned PDF source titles.
- Library links can open Course Detail with `tab=tutor&resourceId=...`; this selects a PDF without sending a message automatically.
- Notes, resource uploads, waitlist toggles, and announcement publishing each have their own request and local success/error feedback.
- `AppRoutes` owns the route tree and theme provider; `App` owns authentication and browser routing.

## Design Decisions

### Course Detail and AI Tutor

- Keep the current course-detail route, data request, and all course, resource, video, and Tutor APIs unchanged.
- Preserve the existing Resources, Videos, and Tutor views. Add a `Past Questions` tab that filters the already-loaded resource collection using the Library's existing normalization rule: trim and lowercase `resource_type`, then match `past_questions`.
- Show a clear empty state when the course has no past-question resources. Do not add a backend query or new taxonomy.
- Refine the Tutor panel with spacious message bubbles, source citation pills, and a quiet prompt composer. Keep the existing selected-resource flow, quick actions, daily quota display, history behavior, and error states intact.
- Use the supplied `client/public/study-wallpaper.jpg` as a subtle Tutor-panel background only in Dark Mode, with a strong dark scrim and readable message/citation surfaces. Light Mode remains a clean white surface.
- Keep keyboard focus visible, preserve semantic tabs/panels, and respect reduced-motion preferences.

### Global Glass Notifications

- Add a `NotificationProvider` and `useNotification` context/hook. Mount the provider around the application route tree inside the existing theme provider so the banner can use current theme tokens and route changes do not discard it.
- Render one `GlassBanner` from the provider. A notification payload contains a short title, optional one-line description, and a semantic kind such as success, update, info, or error.
- When another notification arrives while one is visible, replace it immediately with the newer notification. Do not queue stale success messages.
- Dismiss automatically after approximately four seconds. Reset the timer on replacement. Provide an accessible dismiss button and allow swipe-up dismissal on touch/pointer devices.
- Use `role="status"` and `aria-live="polite"`. Apply the approved dark/light glass colors, blur, border, shadow, rounded shape, safe-area positioning, and restrained entrance/exit motion. Disable nonessential motion under `prefers-reduced-motion`.
- Use a green check badge for saves, an `.ed` square badge for admin updates, and restrained status icons for info/error variants.
- Trigger success banners only after the existing API call succeeds:
  - Note save: `Note saved` with the note title when available.
  - PDF upload: `Resource uploaded` with the published resource title or filename.
  - Waitlist toggle: `Waitlist updated` with the course and joined/removed result.
  - Announcement publish: `Announcement posted` with its title.
- Preserve inline request errors and existing API error handling. Avoid showing duplicate inline success feedback for the same action; keep unrelated delete/share/founder feedback unchanged.
- There is no current course-publishing UI flow. Do not add a course API or invent a publishing trigger; wire the existing announcement publishing flow.

## Alternatives Considered

- A custom DOM event bus would decouple callers from the provider but loses the type-safe, explicit hook API and complicates tests.
- Queueing notifications would show every message but can display stale success feedback after the user has moved on. The approved behavior is to replace the current message with the newest event.

## Compatibility and Scope

- No database, migration, backend endpoint, or third-party dependency changes.
- Keep Tutor API payloads, response/source data, daily usage behavior, and provider credentials unchanged.
- Keep existing course resources and videos available; the Past Questions tab is a view over the same response data.
- Notifications communicate confirmed success only. Failed actions continue to use existing inline error messaging and must not emit success banners.
- Do not add a notification for course publishing until such a flow exists.

## Testing and Acceptance

- Course Detail: verify tab selection, Past Questions filtering and empty state, Tutor resource deep-link selection, and that selecting a resource does not send a chat request.
- GlassBanner/provider: verify accessible status content, replacing a visible message, timeout dismissal, manual dismissal, swipe-up dismissal, and reduced-motion-safe behavior.
- Integrations: verify note save, resource upload, waitlist join/leave, and announcement publish emit only after success; verify failures do not emit success banners.
- Confirm existing API calls, errors, source citations, Tutor quota behavior, and resource activity remain unchanged.
- Visually inspect Tutor and GlassBanner in Dark and Light themes at desktop and mobile widths; check contrast, safe-area spacing, wrapping, and reduced motion.
- Run all client tests, lint, production build, and `git diff --check`.
