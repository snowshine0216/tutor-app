# Todo: Split Knowledge Grade & Semester Selector/Filter (T179)

Spec: [SPEC-knowledge-grade-semester-split.md](../docs/SPEC-knowledge-grade-semester-split.md)
Plan: [plan-knowledge-grade-semester-split.md](plan-knowledge-grade-semester-split.md)

## T179 Split knowledge grade and semester selector/filter

Accept: `BACKFILL` (pre-T179 DB backfill from `term` to `grade`+`semester` + dual-write rollback safety), `SAVE` (save/default/preserve/validate `grade`+`semester`), `FILTER` (filter by `grade` alone, `semester` alone exact, and combined + legacy `term`), `PAGE` (two-part editor selects & two-part filters in 知识库 at 1280 & 390 px), `MAP` (guides & `qa/feature-map.yaml` match J16), `H1` (parent approved spec & split workflow 2026-12-31).

- [ ] **Task 1 (Shared + fixtures):** Add `grade`/`semester` vocabulary, `formatKnowledgeTerm`, `splitKnowledgeTerm`, update `Knowledge`/`Entry` types, `shared/src/learning.test.ts`, and `Entry` fixtures across workspaces.
  - Verify: `npm run typecheck && VITEST_MAX_WORKERS=2 npx vitest run --maxWorkers=2 shared/src/learning.test.ts`
- [ ] **Task 2 (DB backfill):** Add `grade` & `semester` columns, backfill from `term`, and `(grade, semester)` index in `backend/src/store/db.ts`.
  - Verify: `VITEST_MAX_WORKERS=2 npx vitest run --maxWorkers=2 backend/src/routes/knowledge-term.test.ts`
- [ ] **Task 3 (Backend store & routes):** Update `backend/src/memory/knowledge.ts`, `backend/src/routes/knowledge.ts`, and `backend/src/routes/knowledge-term.test.ts` for dual-write, conflict rejection, independent preservation, and `grade`/`semester` filtering.
  - Verify: `npm run typecheck && VITEST_MAX_WORKERS=2 npx vitest run --maxWorkers=2 backend/src/routes/knowledge-term.test.ts`
- [ ] **Task 4 (Web UI):** Split `EntryForm.tsx` into `年级` + `学期` selects (`全部`, `上半学期`, `下半学期`), update `Knowledge.tsx` (`筛选年级` + `筛选学期`, independent untouched-field omission), verify `TopicRow.tsx`, and update `web/src/knowledge/knowledge-term.test.tsx`.
  - Verify: `npm run typecheck && VITEST_MAX_WORKERS=2 npx vitest run --maxWorkers=2 web/src/knowledge/knowledge-term.test.tsx`
- [ ] **Task 5 (J16 E2E, guides, feature map & evidence):** Update `qa/e2e/journeys/j16-terms.ts`, `.claude/skills/verify-tutor/features/j16-notebook.md`, `.claude/skills/verify-tutor/features/README.md`, regenerate `qa/feature-map.yaml`, write `qa/evidence/T179.yaml`, and check `verify:checks` + `feature-map.test.ts`.
  - Verify: `npm run verify:checks && VITEST_MAX_WORKERS=2 npx vitest run --maxWorkers=2 qa/src/feature-map.test.ts`
- [ ] **Checkpoint (Full verify & Codex grade):** Queued solo `full-check.sh` + independent Codex `gpt-6.3-astra` (Medium) grade after T174 → T175 → T176.
