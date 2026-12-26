# Call attempts tasks (T142)

- [ ] **T142 The call record shows every request attempt**
  - Accept: ATTEMPTS Each model call records every HTTP attempt in order (total duration in ms through body end, optional headersMs, and HTTP status or fixed category) for success, failure, body failures, and deadline-stopped calls without changing retry count or timeouts (unit); HOST The record holds only the lower-case provider hostname so regions can be compared later (unit); SAFE Keys, headers, full URLs, query strings, request bodies, and raw error text are never recorded or exposed in host or attempts (unit); ISOLATION Concurrent model calls on the same provider instance never mix their attempts (unit); STORE One usage row per model call stores host and attempts inside the existing meta JSON with no database migration (unit); PAGE The call detail view shows retried or failed attempts in short Chinese and hides the extra line for legacy rows and single successful attempts (ui); REPLAY Reading and grading replay checks pass with zero spend (eval); H1 After release, the parent checks a real retried Qwen call in 调用记录 to confirm the attempt breakdown and host (human)
- [ ] After the merge: the parent opens a real call in 调用记录 and sees its host, and its attempts when there was more than one
- [x] Write failing unit, route, and web tests with `R356.*` guards and confirm red output.
- [x] Add `backend/src/brain/providers/call-attempts.ts` with pure helpers (`safeHost`, `classifyAttemptError`, `createAttemptTracker`, `wrapFetchWithAttempts`, `sanitizeAttempts`, `sanitizeHost`).
- [x] Wire `AttemptTracker` through `backend/src/brain/types.ts`, `backend/src/brain/providers/openai-compatible.ts`, `backend/src/brain/call.ts`, and `backend/src/trace/repo.ts`.
- [x] Add `attemptsText` formatting and render in `web/src/trace/Detail.tsx` and `web/src/api.ts`.
- [x] Add J9 browser journey step in `qa/e2e/journeys/j9-parent-lists.spec.ts` (+ `trace-export-server.ts` / `trace-export-steps.ts`), update `.claude/skills/verify-tutor/features/j9-parent-lists.md`, and run `npm run feature-map`.
- [x] Add `T142` to `tasks/acceptance.yaml`, create `qa/evidence/T142.yaml`, add a `CHANGELOG.md` entry.
- [x] Run `npm run typecheck`, backend suite, and web suite once at the end.
- [ ] Reviewer commits, runs clean-tree `npm run verify` and `verify:e2e`, and performs independent grading.
