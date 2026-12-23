# `.ed` Client Frontend Design

## Goal

Initialize a responsive React + Vite + Tailwind CSS client in `/client` for
`.ed` CS Study Software v1. The client presents a standalone public landing
page and auth pages, plus a protected placeholder dashboard shell.

## App structure

- Use one React SPA with `react-router-dom`, `lucide-react`, and a shared
  `AuthContext`.
- Keep `/`, `/login`, and `/register` on a public layout with no dashboard
  sidebar, search, avatar stack, or user profile.
- Protect `/dashboard` behind restored or newly authenticated user state.
- Give the dashboard a desktop sidebar and five-item mobile bottom navigation:
  Home, Courses, Library, Notes, and Updates.
- Display the user's full name and tier badge (Founder, Standard, or Free) in
  the dashboard shell. Show the Admin Panel link and its placeholder route only
  for `user.role === 'admin'`.

## API and authentication

- `src/lib/api.js` uses `VITE_API_URL`, defaulting to
  `http://localhost:5000`, and attaches a bearer token from local storage.
- `AuthContext` restores a stored session with `GET /api/auth/me`, exposes
  `user`, `login`, `register`, and `logout`, and provides a retry path for
  transient restoration errors. An invalid (`401`) stored token is removed.
- Login posts `{ identifier, password }` to `/api/auth/login` and navigates to
  `/dashboard` on success.
- Registration posts `full_name`, `email`, `username`, and `password` to
  `/api/auth/register`; confirm-password validation stays client-side. A
  successful response stores the token/user and navigates to `/dashboard`.

## Visual system and pages

The client uses a deep navy canvas (`#0b0d17`), elevated surfaces (`#111524`),
subtle borders (`#1e2438`), crisp white headings, muted slate secondary text,
and electric blue/indigo accents (`#3b5bff`, `#4f46e5`). Space Grotesk provides
display headings; DM Sans is used for body text and controls.

The landing page has a compact top navbar with `.ed`, Courses, Library, Pricing,
Sign In, and Create Account. Its left-aligned hero uses the exact heading
“The Academic Companion for Computer Science Students” with Get Started and
Sign In actions. A 2x3 course catalog preview lists COS 101, COS 103, STA 111,
MTH 101, and PHY 101 as active, with PHY 107 marked Coming Soon. It is a
curriculum catalog, not a logged-in dashboard preview and contains no progress
metrics, profile chrome, AI Study feature, or upsell.

Below the hero are the Learning Library, My Notes, and Announcements & Progress
feature cards and Standard Pass (₦3,000) and Founder Pass (₦5,000) pricing
sections. Public pages use full-screen responsive layouts; auth pages center a
single card with labeled inputs, a password visibility toggle, and visible
validation/API errors. The protected dashboard alone uses the sidebar and
mobile bottom navigation.

The attached desktop image informs the dark palette, restrained glow, and
course-catalog treatment. The written course list takes precedence over the
image's differing course code.

## Validation

- Keep public routes structurally separate from the protected dashboard shell.
- Add focused tests for API token attachment, auth session behavior, and route
  separation where practical.
- Run the client production build with `npm run build`.
- Check responsive layouts, keyboard focus, form labels, and reduced-motion
  behavior during visual review.
