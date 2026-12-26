# Call attempts tasks (T142)

- [x] Write failing unit, route, and web tests with `R356.*` guards and confirm red output.
- [x] Add `backend/src/brain/providers/call-attempts.ts` with pure helpers (`safeHost`, `classifyAttemptError`, `createAttemptTracker`, `wrapFetchWithAttempts`, `sanitizeAttempts`, `sanitizeHost`).
- [x] Wire `AttemptTracker` through `backend/src/brain/types.ts`, `backend/src/brain/providers/openai-compatible.ts`, `backend/src/brain/call.ts`, and `backend/src/trace/repo.ts`.
- [x] Add `attemptsText` formatting and render in `web/src/trace/Detail.tsx` and `web/src/api.ts`.
- [x] Add J9 browser journey step in `qa/e2e/journeys/j9-parent-lists.spec.ts` (+ `trace-export-server.ts` / `trace-export-steps.ts`), update `.claude/skills/verify-tutor/features/j9-parent-lists.md`, and run `npm run feature-map`.
- [x] Add `T142` to `tasks/acceptance.yaml`, create `qa/evidence/T142.yaml`, add a `CHANGELOG.md` entry.
- [x] Run `npm run typecheck`, backend suite, and web suite once at the end.
- [ ] Reviewer commits, runs clean-tree `npm run verify` and `verify:e2e`, and performs independent grading.
