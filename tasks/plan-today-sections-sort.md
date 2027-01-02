# Implementation Plan: Today Tasks — Alphabetical Default, Drag-and-Drop Sort, Done Grouping & Custom Sections (T192)

Status: approved by the parent on 2027-01-02 (`"yes go ahead"` after reviewing `docs/SPEC-today-sections-sort.md` and this plan).
Source spec: [SPEC-today-sections-sort.md](../docs/SPEC-today-sections-sort.md) (approved 2027-01-02).
Tasks: [todo-today-sections-sort.md](todo-today-sections-sort.md).

## Overview

Enhance `/today` **今天的任务** with default `zh-CN` alphabetical sorting, Pointer-Event + keyboard drag-and-drop sorting (within & across active sections, globally persisted for repeating tasks), automatic grouping of completed tasks into a shared bottom `已完成` section (collapsed by default), expandable section headers, and parent-managed custom sections with section-scoped task creation.

## Architecture Decisions

- **Additive rollback-safe DB schema (Migration 24):** Introduce `task_sections` and `task_series_layout` via `CREATE TABLE IF NOT EXISTS` only; zero schema changes to `task_series` or `task_days`.
- **Separate `manual_order` from legacy `task_series.sort`:** `manual_order IS NULL` unambiguously signals default alphabetical ordering; dragging persists dense `0..N-1` integers in `task_series_layout`.
- **Shared pure layout core (`shared/src/task-layout.ts`):** All collation, section grouping, and reorder math is pure and shared across unit/property tests and UI.
- **Single-round-trip read (`GET /api/tasks`):** Return `{ days, sections }` together with `sectionId` and `manualOrder` on each task so tasks and sections are always consistent.
- **iPad-safe Pointer Events drag handle:** Use Pointer Events on a dedicated `⋮⋮` handle (`touch-action: none` on the handle only) plus `ArrowUp`/`ArrowDown` keyboard reorder—no new npm dependencies, no iOS Safari HTML5 drag failure, no scroll hijacking.
- **Guard preservation:** Preserve all existing correction guards (`R*`) in unit tests; adapt existing J24 steps where ticking `✓` now moves tasks into collapsed `已完成`.

## Task List

### Phase 1: Pure Core & Backend
- [ ] Task 1: Implement `shared/src/task-layout.ts` with unit & property tests (`shared/src/task-layout.test.ts`).
- [ ] Task 2: Add Migration 24 (`backend/src/store/migrations.ts`), `backend/src/tasks/sections-store.ts`, and integrate `sectionId`/`manualOrder` into `backend/src/tasks/store.ts` (including repeat-split inheritance) with DB/property tests.
- [ ] Task 3: Add `backend/src/routes/task-sections.ts` and extend `backend/src/routes/tasks.ts` (`PUT /api/tasks/order`, `sectionId` on POST/PATCH, `sections` on GET) with route + fuzz tests.

### Checkpoint 1: Shared & Backend
- [ ] `npm test -w shared && npm test -w backend && npm run typecheck && npm run verify:checks` pass.

### Phase 2: Frontend Store, Sections & Drag-and-Drop
- [ ] Task 4: Extend `web/src/today/api.ts`, add `web/src/today/sections-api.ts`, and update `store-state.ts`, `store.ts`, `form.ts` for sections, optimistic reorder + rollback, and section CRUD, with unit tests.
- [ ] Task 5: Add `SectionGroup.tsx` & `SectionManager.tsx`, update `Today.tsx`, `TaskSection.tsx`, `render-task.tsx`, `ParentFields.tsx`, `ParentForm.tsx`, `CalendarCard.tsx`, and `today.css` for collapsible sections, collapsed `已完成`, custom sections, and `去看看` auto-expand; update existing `web/src/today/*.test.*` cleanly while keeping all guards.
- [ ] Task 6: Add `useTaskDrag.ts` and drag handle (`⋮⋮`) + keyboard reorder to `TaskCard.tsx` & `SectionGroup.tsx` with component tests.

### Checkpoint 2: Frontend
- [ ] `npm test -w web && npm run typecheck && npm run build && npm run verify:checks` pass.

### Phase 3: E2E, Feature Map, Verification & Independent Review
- [ ] Task 7: Update existing J24 tests for collapsed `已完成`, add new J24 test cases at 1280 px & 390 px covering all 5 features, update `.claude/skills/verify-tutor/features/j24-today.md` & `README.md`, regenerate `qa/feature-map.yaml`, and add `qa/evidence/T192.yaml`.
- [ ] Task 8: Run `npm run blast`, `npm run verify` on clean committed tree, inspect Playwright outputs, and dispatch read-only Codex `gpt-6.3-astra` independent review/grade.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Existing J24 & unit tests expect ticking `✓` to keep the card visible with `记一记` open | High | Update test flows cleanly to open `记一记` before ticking or expand `已完成`, while preserving every `meta.guards` assertion unchanged |
| Existing `button(page, '＋ 添加任务')` selector becomes ambiguous with multiple sections | Med | Keep exact label `'＋ 添加任务'` on default `待完成` and use `aria-label="在「<name>」添加任务"` on custom section add buttons |
| C10 code-size limits exceeded in `Today.tsx`, `store.ts`, `tasks.ts`, or `TaskCard.tsx` | Med | Extract dedicated modules (`task-layout.ts`, `sections-store.ts`, `task-sections.ts`, `sections-api.ts`, `SectionGroup.tsx`, `SectionManager.tsx`, `useTaskDrag.ts`) |
| Concurrent deletion on another device breaks `PUT /api/tasks/order` | Med | Filter `orderedIds` against existing `task_series` inside `inTaskTx`; only fail 404 if destination section or `movedId` is missing |
