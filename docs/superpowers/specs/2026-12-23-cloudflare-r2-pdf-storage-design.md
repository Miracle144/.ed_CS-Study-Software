# Cloudflare R2 PDF Upload and Viewing

## Goal

Let authorized content publishers upload PDF resources from the Admin Panel and
let authenticated users open published PDFs through short-lived Cloudflare R2
presigned URLs. Keep R2 credentials and object keys server-side.

## Chosen approach

The Express API will proxy PDF uploads to R2. The resource creation endpoint
will accept a `multipart/form-data` request with one `file` field and the
existing resource metadata. Multer will use memory storage with a 25 MiB limit.
This keeps the user flow to one request and follows the requested implementation.
It also means concurrent uploads consume server memory up to the per-request
limit; direct browser-to-R2 uploads are a possible future optimization, not part
of this change.

The server will use a small R2 service module around `S3Client`, configured with
the Cloudflare account endpoint, region `auto`, access key, secret key, and
bucket. Route tests will inject a fake R2 service so they do not depend on
Render credentials or access a real bucket.

## Upload flow

1. The admin/content-manager form collects metadata and a PDF file.
2. The authenticated `POST /api/resources` route applies role authorization,
   parses a single `file` field, enforces the 25 MiB limit, requires the
   `application/pdf` MIME type, and checks for the `%PDF-` file signature.
3. The route validates the metadata, looks up the course code from `course_id`,
   and creates a safe unique object key of the form
   `<sanitized-course-code>/<timestamp>-<sanitized-filename>.pdf`. User input
   must not control path separators or the course prefix.
4. The server uploads the buffer to the configured R2 bucket with content type
   `application/pdf`, then inserts the metadata and generated object key into
   `resources`. The response contains only the existing safe resource fields.
5. If the database insert fails after upload, the route attempts to delete the
   uploaded object. If cleanup also fails, that failure is logged and surfaced
   rather than silently ignored. Duplicate resource metadata continues to
   return `409`.

Validation failures return an explicit client error (`400` for invalid or
missing PDF/metadata and `413` for a file over the limit). Missing storage
configuration and R2 failures return explicit server errors without returning
credentials or object keys.

## Viewing flow

Add authenticated `GET /api/resources/:id/file`. It will query only resources
that are both verified and published, return `404` otherwise, and use the
stored object key only on the server to create a presigned `GetObjectCommand`
URL with a 15-minute expiration. The response is `{ url }`; public resource
list/detail responses continue to omit `r2_object_key`.

The Library and course-detail resource Open actions will reserve a new browser
tab synchronously to avoid popup blocking, request the signed URL, log the
`opened` activity, and then navigate the tab to the PDF. If the new tab is
blocked, the UI will offer a direct link after the URL is returned. Loading and
request errors will be shown in the page; a failed request will close any
reserved blank tab.

## Admin form

Replace the manual R2 object-key text input with a required PDF file picker
(`accept="application/pdf,.pdf"`). Display the selected filename and size. Send
metadata and the selected file as `FormData`; do not set `Content-Type`
manually, so Fetch can add the multipart boundary. Show uploading, success, and
validation/error feedback.

## Configuration and dependencies

Add `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, and `multer` to the
server dependencies. Document these environment variable names in the root
`.env.example`:

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME`

No R2 credentials are added to the client or committed to the repository.

## Compatibility and scope

- No database schema change is required: `resources.r2_object_key` already
  stores the object key.
- Existing list and course-detail responses remain safe and metadata-only.
- Existing activity logging and duplicate-resource behavior are preserved.
- Uploads are server-proxied; browser-to-R2 uploads, public bucket URLs, and
  non-PDF resource uploads are out of scope.

## Verification

Server tests will cover authorization, successful multipart upload and safe
resource responses, MIME/signature rejection, missing file, oversized files,
duplicate metadata cleanup, R2 failures, and authenticated signed-URL creation
for visible resources only. Tests will use an injected fake R2 service.

Client tests will cover selected file name/size, multipart submission without a
manually set content type, loading and error feedback, and opening the returned
PDF URL from both Library and course details. Run the full server and client
test suites and the client production build.
