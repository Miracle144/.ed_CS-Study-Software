# .ed UI Redesign: Theme and App Shell Foundation

## Status

Design approved. This document defines the first independently verifiable phase
of the broader .ed visual redesign. It does not authorize applying a database
migration or changing existing API contracts.

## Context

The client currently has a dark-only dashboard shell with a desktop sidebar and
a mobile bottom navigation. Home is a placeholder, and the authenticated routes
include Courses, Course Detail, Library, Notes, Updates, and Admin. There is no
Settings page yet. The broader redesign reference calls for dark and light
themes, a responsive shell, a Settings entry, and the supplied starfield as an
occasional study-surface background.

The full redesign spans several distinct screens. This phase establishes the
shared visual and navigation foundation without replacing screen-specific
content or disturbing authentication and API flows.

## Goals

- Provide a persisted `dark`, `light`, or `system` theme.
- Keep dark mode as the first-visit default; `system` follows
  `prefers-color-scheme`.
- Define shared palette, typography, geometry, and motion tokens for both
  themes.
- Preserve the desktop sidebar while adapting the dashboard shell to a compact
  header and five-tab bottom navigation below 1024px.
- Add an appearance control reachable in Settings and a compact dark/light
  switch in the desktop profile area.
- Preserve existing dashboard routes, Admin access rules, and all existing
  API/auth behavior.
- Keep the provided starfield asset available for later use on immersive Notes
  and Tutor study surfaces, not as the global app background.

## Non-goals

- Reworking the landing page, dashboard content, Courses overview, Course
  Detail layout, Library, or Notes editor in this phase.
- Moving the Updates feed into a complete Settings-and-Updates screen. Keep
  `/dashboard/updates` working and provide a route from Settings to Updates
  until that screen is implemented in a later phase.
- Adding notification infrastructure, account/plan management, push settings,
  new backend endpoints, or changes to API contracts.
- Applying the AI Tutor database migration.

## Design and Architecture

### Theme state

Add a small ThemeProvider and hook that expose the selected preference and a
setter for `dark`, `light`, and `system`. Persist the preference in
`localStorage` under a versioned `.ed` theme key. A missing or unreadable
preference resolves to `dark`. When `system` is selected, resolve the effective
palette from `window.matchMedia('(prefers-color-scheme: dark)')` and subscribe
to preference changes; explicit `dark` and `light` choices do not follow OS
changes.

Set `data-theme` on the document root and update `color-scheme` so native
controls match. Apply the saved theme before the first visible paint with a
small, guarded bootstrap in `index.html`; React remains the source of truth
after mounting. Storage failures must not break app rendering: use the default
dark preference for that page load and surface no false success state.

The desktop sidebar switch explicitly toggles dark/light. The Settings
appearance control offers all three preferences and identifies the selected
choice accessibly. The mobile bottom navigation exposes Settings, where the
full appearance control remains available.

### Tokens and visual language

Use CSS custom properties as the single source for app canvas, primary and
elevated surfaces, borders, text, muted text, accent, status colors, shadows,
and focus rings. Match the user-provided dark and light palette values. Use the
Apple system font stack, 16–20px card corners, 10–12px input/control corners,
and restrained transitions. Dark surfaces rely on contrast and hairline
borders; light cards may use the specified soft shadow.

Migrate global and shell rules to tokens in this phase. Existing screen styles
can be migrated alongside their redesign phases; until then, avoid claiming
complete light-mode parity for unconverted screen-specific styles.

Copy the supplied starfield to `client/public/study-wallpaper.jpg` and define a
reusable asset reference/token for later study surfaces. Do not apply it to the
body, shell, or unrelated cards.

### Responsive shell

At widths of 1024px and above, retain a fixed 240px left sidebar with `.ed`
branding, primary navigation, account/tier summary, theme toggle, and role-based
Admin access. The main view remains fluid with a comfortable content max-width.

Below 1024px, replace the sidebar with a compact `.ed` header and a fixed
five-item bottom navigation for Home, Courses, Library, Notes, and Settings.
Respect safe-area insets, maintain keyboard focus visibility, and prevent
horizontal overflow. Admin functionality remains available through its
protected route and an appropriate role-aware entry; it must not become
accessible to students.

Add a Settings route with the three appearance choices and a link to the
existing Updates screen. Keep `/dashboard/updates` functional. This Settings
surface is intentionally limited to appearance and navigation in this phase;
account, plans, notification preferences, and the integrated release feed are
later work.

## Files and Boundaries

- `client/src/context/ThemeContext.jsx` (or equivalent): theme preference and
  effective-theme behavior.
- `client/src/App.jsx`: wrap routes with the theme provider and add the
  protected Settings route.
- `client/src/layouts/DashboardLayout.jsx`: responsive nav, Settings link, and
  desktop theme control.
- `client/src/pages/SettingsPage.jsx`: appearance choices and link to Updates.
- `client/src/styles.css`: palette tokens, global theme application, and shell
  responsive styles.
- `client/index.html`: pre-paint theme bootstrap and theme-aware base canvas.
- `client/public/study-wallpaper.jpg`: supplied background image for later
  study surfaces.
- Focused context, Settings, and layout tests; update existing client tests
  where navigation labels or responsive shell semantics change.

No server files, schema, endpoints, authentication contracts, or PWA
configuration should change in this phase.

## Failure Handling and Accessibility

- Theme selection is a preference, not an authorization boundary.
- Invalid stored values resolve to dark; storage access errors do not prevent
  rendering.
- System preference listeners are removed on unmount.
- Theme controls expose labels and selected state to assistive technology.
- Navigation uses links with visible current-page semantics and visible
  keyboard focus.
- Maintain readable contrast for primary/muted text, borders, and focus states
  in both palettes.
- Respect reduced-motion preferences.
- Keep the mobile bottom navigation clear of content and device safe areas.

## Validation

- Unit tests cover initial dark preference, persisted dark/light, system
  preference changes, and invalid/unavailable storage.
- Component tests cover the Settings theme selector and its Updates link,
  sidebar theme control, mobile navigation labels, and role-aware Admin entry.
- Existing authentication, course, library, notes, and Updates behavior remains
  covered by the client suite.
- Run the full client test suite, client lint, and production build.
- Inspect the resulting diff and check for mobile overflow and both theme
  states in browser/device emulation when available.

## Rollout

This is the foundation phase of the approved redesign. Follow-up phases can
redesign the landing page, course overview/detail, Notes, Library, dashboard
content, and the complete Settings/Updates experience without changing the
theme contract established here.
