# Implementation Plan: Diary Photos & Videos via Cloudflare R2 (T174)

Source spec: [SPEC-diary-media-r2.md](../docs/SPEC-diary-media-r2.md)
Task checklist: [todo-diary-media-r2.md](todo-diary-media-r2.md)

## Overview

Add photo and video attachments to the `今天` tab's Diary section backed by a separate private Cloudflare R2 bucket (direct browser → R2 presigned `PUT`, client-side photo compression + browser video poster, lazy thumbnail gallery, native HTTP `Range` 206 video playback, single & multi-select bulk deletion, and parent-adjustable limits in `设置`).

## Architecture Decisions

1. **Zero new npm dependencies:** Implement pure AWS SigV4 presigning & request signing in `backend/src/diary/r2-sign.ts` using `node:crypto`, and `HEAD`/`DELETE` calls in `backend/src/diary/r2-client.ts` via Node 24's built-in `fetch`.
2. **Separate private R2 config & Phoenix redaction:** Parse `DIARY_MEDIA_ENDPOINT`, `DIARY_MEDIA_BUCKET`, `DIARY_MEDIA_KEY_ID`, `DIARY_MEDIA_KEY_SECRET` in `backend/src/diary/media-config.ts` (wired into `config.ts`). All unset = disabled; partial set = fail startup naming missing var; secret added to `collectSecrets` in `backend/src/tracing/redact.ts`.
3. **Rollback-safe SQLite metadata (`diary_media`):** New `CREATE TABLE IF NOT EXISTS diary_media` migration (`status: pending | ready | deleting`) tracks opaque UUID object keys, sizes, and video durations. Deleting immediately transitions to `deleting` (freeing UI and quota slots at once), with background/on-request sweep cleaning up R2 objects and expired `pending` slots (>30 min).
4. **Parent-adjustable settings (`settings` JSON):** Add `diaryMaxPhotos` (0–50, default 10), `diaryMaxVideos` (0–20, default 5), and `diaryMaxVideoMb` (10–500, default 150) to `backend/src/settings/schema.ts` and `web/src/pages/Settings.tsx`. Lowering limits never deletes existing media; `0` disables new uploads cleanly.
5. **Offline fake R2 server:** Build a lightweight local HTTP fake R2 (`backend/src/diary/fake-r2.ts`) verifying SigV4 signatures, supporting `PUT`, `HEAD`, `GET` with `Range` (`206 Partial Content`), `DELETE`, and CORS headers, and wire it into `qa/e2e/server.ts` so all tests run 100% offline.

## Slice Order & Dependencies

1. **Slice 1 — Shared constants/types & parent settings schema** (`shared/src/diary-media.ts`, `backend/src/settings/schema.ts` + tests)
2. **Slice 2 — Config, SigV4 signer, R2 client & local fake R2** (`backend/src/diary/{media-config,r2-sign,r2-client,fake-r2}.ts`, `backend/src/config.ts`, `backend/src/tracing/redact.ts` + unit/vector/secret-leak tests)
3. **Slice 3 — DB migration, media store, sweeper & REST routes** (`backend/src/store/migrations.ts`, `backend/src/diary/{media-store,media-sweep}.ts`, `backend/src/routes/diary-media.ts`, `backend/src/server.ts` + quota/rollback/property/fuzz tests)
4. **Slice 4 — Settings UI & Diary media frontend** (`web/src/settings/DiaryMediaSection.tsx`, `web/src/pages/Settings.tsx`, `web/src/diary/{media-api,media-prepare,useDiaryMedia,DiaryMedia,DiaryMediaViewer}.tsx`, `web/src/diary/DiarySection.tsx`, `web/src/diary/diary.css` + web tests)
5. **Slice 5 — Offline E2E Playwright journey, SOP docs, feature map & T174 evidence** (`qa/e2e/server.ts`, `qa/e2e/journeys/j29-diary-media.spec.ts`, `.claude/skills/verify-tutor/features/j29-diary-media.md`, `README.md`, `docs/SOP-deploy.md`, `.env.example`, `qa/feature-map.yaml`, `qa/evidence/T174.yaml`)

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Browser CORS failure on direct R2 presigned `PUT` | High | Test CORS preflight + `PUT` against fake R2 in Playwright E2E; document exact R2 CORS JSON in `docs/SOP-deploy.md` |
| Orphaned R2 objects from aborted uploads or failed deletes | Medium | `pending` TTL (30 min) + `deleting` status with idempotent sweeper retrying `DELETE` until `204`/`404` |
| Concurrent presigns bypassing daily cap (10/5) | Medium | Enforce `ready + non-expired pending` count inside SQLite `BEGIN IMMEDIATE` transaction; prove with property test |
| Safari iPad `<video>` refusing playback or downloading eagerly | High | Use `preload="metadata"` only inside opened viewer modal (gallery uses JPEG poster `<img>` only) and verify HTTP `Range` 206 in fake R2 + Playwright |
| Secret or presigned URL leaked to logs, DB, or Phoenix | High | Never log signed URLs or `DIARY_MEDIA_KEY_SECRET`; add secret to `collectSecrets`; verify in dedicated secret-leak test |

## Workflow & Roles

- **Implementer:** Gemini Helium (High) in `~/Work/agent/t174/wt`
- **Independent Reviewer & Grader:** Codex `gpt-6.3-astra` (Medium) in separate read-only copy `~/Work/agent/t174/review`
- **Coordinator:** Judges findings, runs `full-check.sh T174` (serially, one full check at a time), and prepares PR (parent merges).
