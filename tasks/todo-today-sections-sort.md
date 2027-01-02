# Todo: Today Tasks — Alphabetical Default, Drag-and-Drop Sort, Done Grouping & Custom Sections (T192)

Spec: [SPEC-today-sections-sort.md](../docs/SPEC-today-sections-sort.md) · Plan: [plan-today-sections-sort.md](plan-today-sections-sort.md)

## Tasks

- [ ] **T192 Today tasks: alphabetical default, drag-and-drop sort, Done grouping & custom sections**
  - Accept: SORT default alphabetical ordering (`zh-CN` natural) within active sections and `已完成`, with strict weak ordering when combined with `manualOrder` (unit); DRAG pure reorder computation, `PUT /api/tasks/order` persistence (within and across sections, concurrent-delete safe), and frontend optimistic/rollback handling (unit); GROUP marking done moves any task to collapsed `已完成`, sections expand/collapse cleanly, unchecking restores original section, and `去看看` expands collapsed section (ui); SECTIONS additive Migration 24 rollback safety, section CRUD & validation, deleting a section returns tasks to `待完成` without losing records, and repeat splits preserve section/order (unit); PAGE Playwright J24 (1280 px & 390 px) proves alphabetical default, drag-and-drop reorder within & across sections across reload & repeating days, done grouping/collapse/undo, and custom section create/rename/delete + section-scoped task creation (ui); MAP `.claude/skills/verify-tutor/features/j24-today.md`, `README.md`, and generated `qa/feature-map.yaml` match J24 (`feature-map.test.ts` and C6 pass) (unit); H1 parent approved SPEC-today-sections-sort.md and all 4 behavioural decisions 2027-01-02 (human).

- [x] **Task 1 — Pure layout core (`shared/src/task-layout.ts`)**
  - Acceptance: `compareTaskTitle`, `compareTasksInSection`, `groupTasksForDay`, `computeReorder` pass unit & property tests (strict weak ordering, `zh-CN` natural collation, Done grouping, uncheck restoration, intra/cross-section reorder).
  - Verify: `npm test -w shared && npm run typecheck -w shared`
  - Files: `shared/src/task-layout.ts`, `shared/src/task-layout.test.ts`, `shared/src/index.ts`

- [x] **Task 2 — Backend Migration 24 & store (`backend/src/tasks/sections-store.ts`)**
  - Acceptance: Additive tables `task_sections` and `task_series_layout` created cleanly; CRUD validates names/duplicates/reserved names; deleting section resets tasks to default without losing records; repeat-split inherits `sectionId` & `manualOrder`; reorder handles concurrent sibling deletion atomically.
  - Verify: `npm test -w backend -- tasks`
  - Files: `backend/src/store/migrations.ts`, `backend/src/tasks/sections-store.ts`, `backend/src/tasks/store.ts`, `backend/src/tasks/store-ops.ts`, `backend/src/tasks/sections-store.test.ts`

- [x] **Task 3 — Backend REST routes (`backend/src/routes/task-sections.ts`, `tasks.ts`)**
  - Acceptance: `GET /api/tasks` returns `{ days, sections }` with `sectionId`/`manualOrder`; `POST`/`PATCH /api/tasks` support `sectionId`; `PUT /api/tasks/order` and `/api/task-sections*` validate inputs & reject invalid/fuzz payloads cleanly.
  - Verify: `npm test -w backend && npm run typecheck && npm run verify:checks`
  - Files: `backend/src/routes/task-sections.ts`, `backend/src/routes/tasks.ts`, `backend/src/routes/task-sections.test.ts`, `backend/src/server.ts`

- [x] **Checkpoint 1:** Shared + Backend tests, typecheck, and static checks green.

- [x] **Task 4 — Frontend store & API (`web/src/today/`)**
  - Acceptance: `TodayStore` holds `sections`, applies optimistic reorder across loaded weeks with rollback on error, exposes section create/rename/delete actions, and `ParentForm` draft supports `sectionId`.
  - Verify: `npm test -w web -- today`
  - Files: `web/src/today/api.ts`, `web/src/today/sections-api.ts`, `web/src/today/store-state.ts`, `web/src/today/store.ts`, `web/src/today/form.ts`, `web/src/today/sections-store.test.ts`

- [x] **Task 5 — Collapsible sections, Done grouping & custom sections UI**
  - Acceptance: Expandable sections (`待完成`, custom sections, bottom `已完成` collapsed by default); ticking `✓` moves to collapsed `已完成`; unchecking restores original section; parent mode manages custom sections & section-scoped `＋ 添加任务`; `去看看` auto-expands collapsed sections; existing guards preserved.
  - Verify: `npm test -w web -- today calendar`
  - Files: `web/src/today/SectionGroup.tsx`, `web/src/today/SectionManager.tsx`, `web/src/pages/Today.tsx`, `web/src/today/TaskSection.tsx`, `web/src/today/render-task.tsx`, `web/src/today/ParentFields.tsx`, `web/src/today/ParentForm.tsx`, `web/src/today/today.css`, `web/src/today/sections-ui.test.tsx`

- [x] **Task 6 — Pointer + keyboard drag-and-drop (`useTaskDrag.ts`)**
  - Acceptance: Dedicated `⋮⋮` drag handle on active cards works with Pointer Events (desktop + iPad touch) and `ArrowUp`/`ArrowDown` keyboard reorder within & across active sections (including empty custom sections); disabled when locked or editing; absent on Done cards.
  - Verify: `npm test -w web && npm run typecheck && npm run build && npm run verify:checks`
  - Files: `web/src/today/useTaskDrag.ts`, `web/src/today/TaskCard.tsx`, `web/src/today/SectionGroup.tsx`, `web/src/today/today.css`, `web/src/today/drag.test.tsx`

- [x] **Checkpoint 2:** All web tests, typecheck, build, and static checks green.

- [x] **Task 7 — E2E journey J24, feature map & evidence**
  - Acceptance: Updated J24 passes at 1280 px & 390 px covering all 5 features; `.claude/skills/verify-tutor/features/j24-today.md`, `README.md`, and regenerated `qa/feature-map.yaml` pass `feature-map.test.ts` and C6; `qa/evidence/T192.yaml` complete.
  - Verify: `npm run feature-map && npm test -w qa -- feature-map && npm run verify:e2e -- --grep J24`
  - Files: `qa/e2e/journeys/j24-today.spec.ts`, `qa/e2e/journeys/j24-child.ts`, `qa/e2e/journeys/j24-sections.ts`, `.claude/skills/verify-tutor/features/j24-today.md`, `.claude/skills/verify-tutor/features/README.md`, `qa/feature-map.yaml`, `qa/evidence/T192.yaml`

- [ ] **Task 8 — Full verification & Codex `gpt-6.3-astra` independent review**
  - Acceptance: `npm run blast`, `npm run verify` green on clean committed tree; Codex `gpt-6.3-astra` read-only review/grade passes with findings addressed; `npm run gate -- T192` passes.
  - Verify: `npm run verify && npm run verify:done -- T192`
