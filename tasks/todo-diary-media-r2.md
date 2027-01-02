# Tasks: Diary Photos & Videos via Cloudflare R2 (T174)

Source spec: [SPEC-diary-media-r2.md](../docs/SPEC-diary-media-r2.md)
Plan: [plan-diary-media-r2.md](plan-diary-media-r2.md)

- [x] **T174 Diary photos and videos via private Cloudflare R2**: pure `node:crypto` AWS SigV4 presigner & client, offline fake R2 with HTTP Range 206 & CORS, rollback-safe `diary_media` table, atomic quota checks & background sweeper, parent-adjustable limits in `设置` (0–50 photos, 0–20 videos, 10–500 MB), lazy thumbnail gallery, lightbox & video streaming, batch refusal, single & multi-select bulk remove, and offline Playwright journey J29.
  - Accept: SIGN SigV4 signer & fake R2 with zero secret leaks (unit); QUOTA atomic daily photo/video caps, duration/size caps, HEAD commit & orphan sweep (unit); SETTINGS parent-adjustable limits in 设置 with min 0 preserving existing media (unit); STORE rollback-safe diary_media table & graceful disabled mode (unit); PAGE Diary photo/video upload, Range 206 playback, batch refusal, multi-select bulk remove, settings limits & reload at 1280 and 390 px (ui); H1 parent approval (human)

## Task 1: Shared diary media types/limits & Settings schema
- [x] Add `shared/src/diary-media.ts` (exported via `shared/src/index.ts`) with defaults, bounds (`diaryMaxPhotos` 0–50 default 10, `diaryMaxVideos` 0–20 default 5, `diaryMaxVideoMb` 10–500 default 150, `MAX_VIDEO_SEC = 120`, `MAX_PHOTO_BYTES = 4MB`, `MAX_THUMB_BYTES = 120KB`, allowed MIME types, pure batch-check helper).
- [x] Extend `backend/src/settings/schema.ts` with `diaryMaxPhotos`, `diaryMaxVideos`, `diaryMaxVideoMb` defaults + patch validation.
  - Acceptance: `SETTINGS` schema bounds and defaults pass; invalid/negative/non-integer/out-of-range values rejected with 400.
  - Verify: `npm test -w @tutor/shared && npm test -w @tutor/backend -- settings`.

## Task 2: Config, pure SigV4 signer, R2 client & offline fake R2
- [x] Add `backend/src/diary/media-config.ts` and wire into `backend/src/config.ts`, `backend/src/test-config.ts`, `backend/src/routes/settings.ts` (`features.diaryMedia`), and `backend/src/tracing/redact.ts` (`collectSecrets`).
- [x] Add `backend/src/diary/r2-sign.ts`, `backend/src/diary/r2-client.ts`, and `backend/src/diary/fake-r2.ts` (with SigV4 check, `PUT`/`HEAD`/`GET Range 206`/`DELETE`, CORS headers).
  - Acceptance: `SIGN` test vectors + fake R2 round-trip + Range 206 + partial-config startup failure + zero secret leaks.
  - Verify: `npm test -w @tutor/backend -- diary-media-sign`.

## Task 3: Rollback-safe migration, media store, sweeper & REST routes
- [x] Add rollback-safe `diary_media` table migration in `backend/src/store/migrations.ts`.
- [x] Add `backend/src/diary/media-store.ts`, `backend/src/diary/media-sweep.ts`, and `backend/src/routes/diary-media.ts`; register in `backend/src/server.ts`.
  - Acceptance: `QUOTA` and `STORE` pass (atomic caps, live settings enforcement including 0, HEAD commit check, single + batch delete, expired pending & failed delete sweep, rollback + re-migration, property & fuzz tests).
  - Verify: `npm test -w @tutor/backend -- diary-media`.

## Checkpoint 1: Shared & Backend
- [x] `npm run typecheck` and `npm test -w @tutor/shared && npm test -w @tutor/backend` pass.

## Task 4: Settings UI & Diary Media UI
- [x] Add `日记照片与视频` controls in `web/src/settings/DiaryMediaSection.tsx` and wire into `web/src/pages/Settings.tsx` / `web/src/tutor.tsx` (`features.diaryMedia`).
- [x] Add `web/src/diary/media-api.ts`, `web/src/diary/media-prepare.ts` (photo ≤1600 px + ≤400 px thumb; video ≤2 min duration check + poster frame), `web/src/diary/useDiaryMedia.ts`, `web/src/diary/DiaryMedia.tsx`, `web/src/diary/DiaryMediaViewer.tsx`, integrate into `web/src/diary/DiarySection.tsx` and `web/src/diary/diary.css`.
  - Acceptance: Photo compression + video poster + direct presigned upload with progress/cancel; batch over-limit refusal message; lazy thumbnail grid; photo zoom & video player; single remove & multi-select/unselect bulk remove with confirmation; cap=0 disabled UX; no horizontal overflow at 390 px.
  - Verify: `npm test -w @tutor/web -- diary-media`.

## Task 5: Offline E2E Journey, SOP Docs, Feature Map & Evidence
- [x] Wire `fake-r2` into `qa/e2e/server.ts` so Playwright runs fully offline.
- [x] Add `qa/e2e/journeys/j29-diary-media.spec.ts`, `.claude/skills/verify-tutor/features/j29-diary-media.md`, update `README.md`, run `npm run feature-map`.
- [x] Update `.env.example` and `docs/SOP-deploy.md` with private R2 bucket + CORS rule instructions.
- [x] Create `qa/evidence/T174.yaml` binding `SIGN`, `QUOTA`, `SETTINGS`, `STORE`, `PAGE`, `H1`.
  - Acceptance: `PAGE` passes at 1280 and 390 px with zero console errors; `npm run feature-map` clean; `npm run gate -- T174 --request` reports zero gaps.
  - Verify: `npm run verify:e2e -- --grep 'J29 '` and `npm run gate -- T174 --request`.

## Checkpoint 2: Independent Review & Full Verification
- [ ] Independent Codex `gpt-6.3-astra` (medium) review in `~/Work/agent/t174/review`; coordinator judges findings.
- [ ] Full `npm run verify` + `npm run verify:done -- T174` green on clean committed tree.
- [ ] Independent Codex `gpt-6.3-astra` (medium) grade bound to final verified commit.
