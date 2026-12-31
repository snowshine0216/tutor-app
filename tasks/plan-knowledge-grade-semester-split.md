# Implementation Plan: Split Knowledge Grade & Semester Selector/Filter (T179)

Source spec: [SPEC-knowledge-grade-semester-split.md](../docs/SPEC-knowledge-grade-semester-split.md) (approved 2026-12-31).

## Overview

Split T178's 19-option single `term` dropdown in 知识库 into two compact fields (`年级`: 一年级–六年级; `学期`: 全部 / 上半学期 / 下半学期) backed by dedicated `grade` and `semester` columns on `knowledge_details` (dual-writing legacy `term` for rollback safety), updating shared types, DB backfill, API routes, 知识库 UI, feature guides/map, and all unit + E2E tests.

## Architecture Decisions

- **Additive `ensureColumns(db)` migration:** Add `grade` and `semester` on `knowledge_details` inside `ensureColumns(db)` (no new index in `MIGRATIONS`, avoiding any collision with T174's migration 23), backfilling from `term` and indexing `(grade, semester)`.
- **Dual-write rollback compatibility:** Every `saveKnowledge` write computes and stores `term = formatKnowledgeTerm(grade, semester)` alongside `grade` and `semester` inside the transaction. Legacy `?term=...` queries and `term`-only writes remain supported.
- **Exact semester filter vs. whole-grade filter:** `grade` alone matches all rows for that grade (`''`, `'上半学期'`, `'下半学期'`); `semester` alone matches exact semester (`'上半学期'` or `'下半学期'`, excluding whole-grade `''`); both combined match exact `(grade, semester)`.
- **Untouched-field edit safety:** `payloadForSave` omits untouched `grade` and `semester` independently on full edits, and quick `已学会` omits both, preserving concurrent edits from another device.

## Task List

### Phase 1: Shared Vocabulary & Fixture Types
- [ ] Task 1: Add `KNOWLEDGE_SEMESTERS`, `KNOWLEDGE_SEMESTER_VALUES`, `DEFAULT_KNOWLEDGE_GRADE`, `DEFAULT_KNOWLEDGE_SEMESTER`, `formatKnowledgeTerm`, `splitKnowledgeTerm` in `shared/src/grades/terms.ts` & `shared/src/learning.ts`; update `Entry` & `Knowledge` types and unit tests in `shared/src/learning.test.ts` plus existing `Entry` fixtures across `backend/`, `qa/src/`, `web/src/knowledge/`.

### Phase 2: Database Backfill & Backend Routes
- [ ] Task 2: Add idempotent `grade` + `semester` columns, backfill from `term`, and `(grade, semester)` index in `backend/src/store/db.ts`.
- [ ] Task 3: Update `backend/src/memory/knowledge.ts` and `backend/src/routes/knowledge.ts` for dual-write `(grade, semester, term)`, independent edit preservation, conflict validation, and `grade`/`semester` (plus legacy `term`) filtering; expand `backend/src/routes/knowledge-term.test.ts`.

### Checkpoint: Backend & Shared
- [ ] `npm run typecheck`, `npm run verify:checks`, and targeted shared + backend tests pass.

### Phase 3: Web UI, E2E & Feature Map
- [ ] Task 4: Split `EntryForm.tsx` into `年级` + `学期` selects (`全部`, `上半学期`, `下半学期`), update `Knowledge.tsx` filters to `筛选年级` + `筛选学期` and independent untouched-field omission in `payloadForSave`, verify `TopicRow.tsx` display, and update `web/src/knowledge/knowledge-term.test.tsx`.
- [ ] Task 5: Update `qa/e2e/journeys/j16-terms.ts`, `.claude/skills/verify-tutor/features/j16-notebook.md`, `.claude/skills/verify-tutor/features/README.md`, regenerate `qa/feature-map.yaml`, and write `qa/evidence/T179.yaml`.

### Checkpoint: Complete
- [ ] `typecheck`, `verify:checks`, `feature-map.test.ts`, targeted unit tests, and J16 Playwright test pass.
- [ ] Queued solo `full-check.sh` + independent Codex `gpt-6.3-astra` (Medium) grade pass cleanly after T174 → T175 → T176.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| C10 line limits exceeded in `Knowledge.tsx` (baselined 64 lines) or `db.ts` | Med | Extract small pure helpers (`payloadForSave`, `backfillGradeSemester`, `resolveTermFields`), keep all new functions < 20 lines and modules < 200 lines. |
| Rollback to T178 leaves `term` out of sync | High | Dual-write `term = formatKnowledgeTerm(grade, semester)` inside the `saveKnowledge` transaction and test rollback/re-migration round-trips. |
| `Entry` type expansion breaks existing test fixtures | Med | Update all `Entry` literals across workspaces and verify with `npm run typecheck`. |
