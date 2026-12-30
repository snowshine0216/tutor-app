# SPEC: Diary Photos & Videos via Cloudflare R2 (T174) — V1

Status: approved by the parent on 2026-12-30 (150 MB default adjustable in 设置; max photos default 10 min 0 adjustable in 设置; max videos default 5 min 0 adjustable in 设置; refuse over-limit batches with clear message; Gemini Helium High implements, Codex gpt-6.3-astra Medium reviews, coordinator judges findings).
Module id: `diary-media-r2` (see `docs/SPEC-roadmap-2026-12.md`). Plan: [plan-diary-media-r2.md](../tasks/plan-diary-media-r2.md). Tasks: [todo-diary-media-r2.md](../tasks/todo-diary-media-r2.md).

## 1. Objective

In the `今天` tab's Diary section, let the child or parent attach up to **10 photos** and **5 videos** (each up to **2 minutes**) per day, with support to add, view/play, single-remove, and multi-select/unselect for bulk removal—without slowing down the site or bloating the VPS disk and 4.5 GB weekly offsite backup tar.

## 2. Assumptions Surfaced

1. **Separate private R2 bucket (no 30-day object lock):** Diary media uses a dedicated private Cloudflare R2 bucket configured via `.env` (`DIARY_MEDIA_*`), separate from the T130 backup bucket (`OFFSITE_*`) because backup objects are locked for 30 days whereas diary items must be immediately deletable.
2. **Direct browser → R2 upload with client photo compression & video poster:** Photos are compressed in the browser (≤1600 px JPEG + ≤400 px thumbnail). Videos (≤2 min, ≤150 MB) upload directly to R2 via short-lived presigned `PUT` URLs with a browser-extracted JPEG poster frame—zero VPS `ffmpeg` CPU/disk overhead and zero 15 MB Fastify JSON body bottleneck.
3. **Zero new npm dependencies:** AWS SigV4 presigning (`PUT`/`GET`/`HEAD`/`DELETE`, `region = 'auto'`, `service = 's3'`) is implemented with pure Node `node:crypto` (~70 lines) and Node 24's built-in `fetch`, avoiding `@aws-sdk/client-s3`.
4. **R2 CORS rule required once by parent:** Because the browser uploads directly via presigned `PUT` to R2, the parent adds one bucket CORS rule allowing `PUT`/`GET`/`HEAD` from `https://<TUTOR_PUBLIC_HOST>` (and local dev origin if needed); exact JSON is documented in `docs/SOP-deploy.md`.
5. **Graceful disabled state:** When `DIARY_MEDIA_*` env vars are unset (e.g. local dev or before VPS setup), text and voice diary continue working identically and the diary media UI stays hidden or shows a quiet setup note—never an error.
6. **D17 privacy amendment:** Like T130 (offsite backups) and T124 (self-hosted Phoenix), diary media is stored only in the parent's own private R2 bucket, never public-read, accessed only via short-lived presigned URLs (10–15 min TTL), and never logged.

## 3. Configuration (`backend/src/config.ts`, `.env.example`, `docs/SOP-deploy.md`)

- `DIARY_MEDIA_ENDPOINT`, `DIARY_MEDIA_BUCKET`, `DIARY_MEDIA_KEY_ID`, `DIARY_MEDIA_KEY_SECRET`:
  - All unset: diary media is disabled (`config.diaryMedia = undefined`).
  - Partially set: startup fails with an error naming the missing variable (never printing values).
  - `DIARY_MEDIA_ENDPOINT`: must be `https://` (or `http://127.0.0.1` / `http://localhost` for local/test servers only); no path/query/userinfo.
  - `DIARY_MEDIA_BUCKET`: lowercase letters, digits, `-` (3–63 chars).
  - `DIARY_MEDIA_KEY_SECRET`: never logged, returned by any API, or stored in SQLite; included in Phoenix secret redaction (`collectSecrets`).
- `testConfig()` ignores real `DIARY_MEDIA_*` env vars.
- `GET /api/settings` exposes `diaryMedia: { enabled: boolean }` (keeping `features: { figures, followup }` unchanged).

## 4. Database & Rollback Safety (`backend/src/store/migrations.ts`)

Add a new rollback-safe table (`CREATE TABLE IF NOT EXISTS`):

```sql
CREATE TABLE IF NOT EXISTS diary_media (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('photo', 'video')),
  status TEXT NOT NULL CHECK(status IN ('pending', 'ready', 'deleting')),
  mime TEXT NOT NULL,
  object_key TEXT NOT NULL,
  thumb_key TEXT,
  bytes INTEGER NOT NULL CHECK(bytes >= 1),
  duration_sec REAL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS diary_media_day ON diary_media (day, status, created);
```

- **Key format:** Opaque UUID keys under the day prefix: `diary/{day}/{id}.{ext}` and optional `diary/{day}/{id}-thumb.jpg`. Never includes user-supplied filenames.
- **Orphan & delete safety:**
  - `pending` slots expire after 30 minutes; a lightweight background/on-request sweep deletes expired `pending` and queued `deleting` objects from R2 (best-effort, retries on next tick if R2 is transiently unreachable) and deletes the row once R2 returns `204`/`404`.
  - Deleting an item sets `status = 'deleting'` immediately in SQLite so the UI removes it and frees its 10/5 quota slot at once, without blocking on R2 network retries.

## 5. Limits, Parent Settings & Media Rules (`shared/src/diary-media.ts`, `backend/src/settings/schema.ts`)

| Limit | Photo | Video |
|---|---|---|
| Max per day | Default **10**, adjustable in `设置` (**0–50**; `0` disables new uploads) | Default **5**, adjustable in `设置` (**0–20**; `0` disables new uploads) |
| Allowed MIME types | `image/jpeg`, `image/webp`, `image/png` (client encodes to `image/jpeg`) | `video/mp4`, `video/quicktime`, `video/webm` |
| Max main upload size | **4 MB** (client compresses to ≤1600 px JPEG, target ~200–400 KB) | Default **150 MB**, adjustable in `设置` (**10–500 MB**) |
| Max duration | — | **120 seconds (2 min)** (`0 < durationSec <= 120`) |
| Thumbnail / poster | ≤400 px JPEG, max **120 KB** | Browser-extracted first-frame JPEG (≤480 px, max **120 KB**; optional fallback if codec decode fails) |

- **Parent settings (`settings` table JSON, rollback-safe):**
  - `diaryMaxPhotos`: integer `0..50`, default `10`.
  - `diaryMaxVideos`: integer `0..20`, default `5`.
  - `diaryMaxVideoMb`: integer `10..500`, default `150`.
  - Shown in a dedicated `日记照片与视频` section in `设置` (`web/src/pages/Settings.tsx`).
  - Lowering any limit below already-uploaded media **never deletes existing items**; existing items remain viewable and deletable, while new uploads above the active limit are blocked cleanly.
  - Setting `diaryMaxPhotos = 0` or `diaryMaxVideos = 0` blocks new uploads of that kind cleanly (both UI and server `409 limit_reached`) while keeping existing items viewable and deletable.

## 6. Backend API (`backend/src/routes/diary-media.ts`)

All routes return `503 { code: 'diary_media_disabled' }` when `config.diaryMedia` is unset, and `400 { code: 'bad_request' }` on invalid `day` or payload.

1. **`GET /api/diary/:day/media`**
   - Loaded only for the currently viewed day (never across 62-day calendar ranges).
   - Reads the live parent settings (`diaryMaxPhotos`, `diaryMaxVideos`, `diaryMaxVideoMb`) and returns `{ enabled: true, limits: { photos, videos, maxVideoSec: 120, maxVideoBytes }, items: [...] }` where each `ready` item has `{ id, day, kind, mime, bytes, durationSec, created, thumbUrl, url }` (presigned `GET` URLs, 15 min TTL).
2. **`POST /api/diary/:day/media/presign`**
   - Body: `{ kind, mime, bytes, durationSec?, thumbBytes? }` (`.strict()`).
   - Reads the live parent settings (`diaryMaxPhotos`, `diaryMaxVideos`, `diaryMaxVideoMb`) and enforces them inside `BEGIN IMMEDIATE`: counts `ready` + non-expired `pending` rows of `kind` for `day`; returns `409 { code: 'limit_reached', kind, max }` if `max === 0` or count ≥ `max`, and `400 { code: 'file_too_large', maxBytes }` if `bytes > maxBytes`.
   - Inserts `pending` row and returns `{ id, uploadUrl, uploadHeaders: { 'content-type': mime }, thumbUploadUrl?, thumbUploadHeaders?, expiresInSec: 600 }` (presigned `PUT` URLs signed with exact `content-type` and `content-length`).
3. **`POST /api/diary/:day/media/:id/commit`**
   - Verifies row exists for `day` and is `pending`.
   - Calls R2 `HEAD` on `object_key` (and `thumb_key` if present): confirms object exists and actual `Content-Length` is within limit and matches declared `bytes`. If missing/mismatched, returns `409 { code: 'upload_incomplete' }` (never marks `ready`).
   - Marks `status = 'ready'` and returns the committed item with signed `GET` URLs (`thumbUrl`, `url`).
4. **`DELETE /api/diary/:day/media/:id`** (also used to cancel an aborted `pending` upload) and **`POST /api/diary/:day/media/delete`** (`{ ids: string[] }`, max 15 ids)
   - Marks matching rows for `day` as `status = 'deleting'` atomically, attempts immediate R2 `DELETE` for main + thumb objects, removes DB rows on `204`/`404`, and leaves any transiently failed R2 delete in `'deleting'` for background retry.
   - Returns `{ deleted: string[] }`.

## 7. Frontend UX & Performance (`web/src/diary/`)

- **Zero impact on page load:**
  - Media is fetched lazily for the active day only.
  - Gallery cards render **thumbnails/posters only** (`<img loading="lazy" decoding="async">`) with video duration badge (e.g. `1:25`) and play icon overlay. **Zero video bytes or full-resolution photos download until the user taps an item.**
  - Opening a photo shows lightbox zoom (`url`); opening a video shows a modal `<video controls playsInline preload="metadata" poster={thumbUrl} src={url} />` streaming via R2's native HTTP `Range` (`206`).
- **Adding media (`添加照片` / `添加视频`):**
  - Multi-file pickers (`multiple`) showing live counters (e.g. `照片 3/10 · 视频 1/5` using the live configured caps). When a cap is `0`, that add button is disabled/hidden with a clear hint (`照片上传已在设置中关闭` / `视频上传已在设置中关闭`).
  - Client validates batch count against remaining slots before uploading: if the selected batch exceeds remaining slots, **refuse the whole batch** with a clear message (`这天最多放 ${max} 张照片，还能再加 ${left} 张` / `这天最多放 ${max} 个视频，还能再加 ${left} 个`) without uploading partial items.
  - Client validates video duration (`≤ 2 分钟`) and file size (`≤ ${maxVideoMb} MB` from live settings) before requesting a presigned slot, showing clear Chinese errors on oversize/over-duration files.
  - Shows per-item upload progress (using `XMLHttpRequest` upload progress events or sequential/bounded concurrency of 2 uploads at a time to protect home Wi-Fi and iPad memory) + a cancel button for in-flight uploads.
- **Select / unselect & remove:**
  - Gallery header shows `选择` toggle when ≥1 item exists.
  - In selection mode: tapping any item (or its checkbox) toggles selected state; bar shows `已选 N 项`, `全选` / `取消全选`, `取消`, and `删除所选 (N)`.
  - Clicking `删除所选 (N)` (or single-item `删除`) requires an inline confirmation (`确认删掉这 N 项吗？` → `删掉` / `不删了`) before calling delete.
  - Mobile-friendly responsive grid (no horizontal overflow at 390 px).

## 8. Tech Stack, Commands & Project Structure

- **Files expected to change/add:**
  - `shared/src/diary-media.ts` (shared constants, types, validation helpers) + unit tests
  - `backend/src/diary/r2-sign.ts` (pure SigV4 presigner & request signer) + `r2-client.ts` (HEAD/DELETE via `fetch`) + `fake-r2.ts` (local HTTP test server with Range 206 + CORS)
  - `backend/src/diary/media-store.ts` + `backend/src/diary/media-sweep.ts`
  - `backend/src/routes/diary-media.ts` + `backend/src/config.ts` + `backend/src/store/migrations.ts` + `backend/src/tracing/redact.ts`
  - `web/src/diary/media-api.ts`, `media-prepare.ts` (photo compression + video metadata/poster extraction), `DiaryMedia.tsx`, `DiaryMediaViewer.tsx`, `useDiaryMedia.ts`, `DiarySection.tsx`, `diary.css`
  - `docs/SOP-deploy.md` (R2 bucket + CORS setup section), `.env.example`
  - `qa/e2e/server.ts` (wire local fake R2 for offline E2E), new/extended Playwright journey in `qa/e2e/journeys/j26-diary.spec.ts` (or dedicated `j29-diary-media.spec.ts`), feature docs + `npm run feature-map`, `tasks/acceptance.yaml`, `qa/evidence/T174.yaml`.
- **Commands:** `npm run check:fast`, `npm test`, `npm run typecheck`, `npm run feature-map`, `npm run verify:e2e -- --grep 'J26 '`, `npm run blast`, `npm run verify`.
- **Code style:** Pure functions with I/O at edges; modules < 200 lines, functions < 20 lines, nesting ≤ 3.

## 9. Testing Strategy & Seven-Stage Verification Policy

- **TDD:** Red → green → verify for each slice (SigV4 signer, migration & store quota/sweep, routes & fake R2, client compression/poster, UI multi-select/upload/delete, Playwright E2E).
- **Stage policy (`docs/closure.md`):**
  - `quick`: **required** — `npm run check:fast`, targeted unit tests during iteration.
  - `full`: **required** — `npm run verify` on clean committed tree (static checks, typecheck, all unit/API/web tests, offline replay, build, Playwright journeys at 1280 px & 390 px, feature-map parity).
  - `deep`: **required (targeted)** — SigV4 known-vector contract tests; property test for concurrent presign/commit/delete quota invariants (`≤10` photos, `≤5` videos, never negative, rollback-safe); fuzz/invalid-input tests for untrusted MIME/day/size/duration/IDs; secret-leak tests ensuring `DIARY_MEDIA_KEY_SECRET` and presigned URLs never appear in logs, DB, or Phoenix spans.
  - `replay`: **required (included in `npm run verify`)** — offline fake R2 replays all `PUT`/`HEAD`/`GET Range 206`/`DELETE` paths with zero network calls.
  - `live`: **optional / parent-approved** — one manual upload/play/delete smoke check against the parent's real private R2 bucket after parent adds `.env` and CORS rule (zero paid LLM spend; R2 free tier).
  - `hosted`: **optional / report-only** — GitHub CI runs on PR.
  - `release`: **pending-authority** — parent sets up R2 bucket/CORS/env, merges PR, and deploys.

## 10. Boundaries

- **Always:** TDD, keep modules < 200 lines / functions < 20 lines / nesting ≤ 3, zero new npm dependencies, offline fake R2 in all automated tests, secret redaction in logs and Phoenix, update feature docs + `npm run feature-map`.
- **Ask first:** Adding any npm dependency, changing T130 backup bucket rules, or running live R2 smoke tests.
- **Never:** Commit credentials/keys/private media, touch the locked T130 backup bucket, store raw videos on VPS disk, log presigned URLs or secrets, or break older release DB compatibility.

## 11. Acceptance Criteria (Binary)

| ID | Yes if | Proof |
|---|---|---|
| `SIGN` | Pure SigV4 signer produces valid `PUT`/`GET`/`HEAD`/`DELETE` signatures and presigned URLs verified against test vectors and the local fake R2 server, with exact `content-type`/`content-length` enforcement and zero secret leaks in logs, DB, or Phoenix | unit |
| `QUOTA` | Server atomically enforces live configured photo/video daily caps (default 10/5, min 0, including pending slots), max 120 s video duration, max 4 MB photo / configured video MB cap, rejects invalid MIME/day/ids with `400`, verifies R2 `HEAD` on commit, and sweeps expired `pending` and queued `deleting` R2 objects | unit |
| `SETTINGS` | `设置` validates and persists `diaryMaxPhotos` (0–50, default 10), `diaryMaxVideos` (0–20, default 5), and `diaryMaxVideoMb` (10–500, default 150); lowering a limit preserves existing media and blocks only new uploads above the cap | unit |
| `STORE` | `diary_media` migration survives rollback and re-migration without data loss, and leaving `DIARY_MEDIA_*` unset disables media cleanly without breaking text/voice diary (partial config fails startup naming the missing variable) | unit |
| `PAGE` | In `今天` Diary and `设置` (desktop 1280 px & phone 390 px, backed by offline fake R2), parent can adjust limits (including setting photo max to 0), user can upload compressed photos and a short video with poster thumbnail, preview photo zoom and stream video via HTTP `Range` 206, see over-limit batch refusal message, toggle multi-select/unselect to bulk-remove items, single-remove an item, and persist across reload with zero console errors | ui |
| `H1` | Parent approves this spec and confirms the R2 bucket/CORS setup and delivered Diary media UX | human |

## 12. Out of Scope (Deferred)

- **Server-side `ffmpeg` video transcoding:** Deferred per parent choice (direct-to-R2 + 150 MB / 2 min cap chosen for zero VPS CPU/disk load; can be added later as an optional async worker if needed).
- **Reordering photos/videos or per-photo captions:** Deferred to V2.
- **Exporting diary media into PDF / printed worksheets or AI grading:** Deferred to V2.
- **Video editing/trimming in browser:** Deferred to V2.

## 13. Decisions Confirmed (2026-12-30)

1. Per-video size cap defaults to **150 MB** and is adjustable in `设置` (`diaryMaxVideoMb`: 10–500 MB).
2. Max photos per day defaults to **10** (min **0**, adjustable 0–50 in `设置`); max videos per day defaults to **5** (min **0**, adjustable 0–20 in `设置`).
3. Over-limit multi-pick refuses the batch with a clear message showing remaining slots rather than partially uploading.
