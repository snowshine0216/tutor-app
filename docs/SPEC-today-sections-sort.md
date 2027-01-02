# Spec Delta: Today Tasks — Alphabetical Default, Drag-and-Drop Sort, Done Grouping & Custom Sections (T192)

Status: approved by the parent on 2027-01-02 (approved both `docs/SPEC-today-sections-sort.md` and `tasks/plan-today-sections-sort.md` with `"yes go ahead"`, confirming all 4 behavioural decisions: shared collapsed `已完成` at bottom, marking done keeps `已完成` collapsed, anytime global drag-and-drop within & across active sections, custom section management behind `家长：添加和修改`; Gemini Helium High implements, Codex `gpt-6.3-astra` reviews).
Plan: [plan-today-sections-sort.md](../tasks/plan-today-sections-sort.md). Tasks: [todo-today-sections-sort.md](../tasks/todo-today-sections-sort.md).
Evolves: [SPEC-today-and-worksheets.md](SPEC-today-and-worksheets.md) §D (Today tab tasks).

## 1. Objective

Enhance **今天的任务** on `/today` so the child and parent can organize daily tasks cleanly:
1. Default task order is alphabetical (instead of creation order).
2. Users can drag and drop tasks to set a custom order (works on both iPad touch and desktop mouse, plus keyboard fallback).
3. Completed tasks automatically move into a shared **已完成** section at the bottom, keeping active **待完成** tasks focused.
4. Every section is expandable/collapsible, with **已完成** collapsed by default.
5. Parents can add, rename, and delete custom sections and add tasks directly inside any custom section.

## 2. Current Behavior

See [SPEC-today-and-worksheets.md §D](SPEC-today-and-worksheets.md):
- Tasks render in a single flat list ordered by `task_series.sort, id` (creation order).
- Marking a task done (`✓`) keeps the card in place and auto-expands `记一记`.
- Parents click `家长：添加和修改` → `＋ 添加任务` to add one-off or repeating tasks.

## 3. New Behavior

### 3.1 Pure Ordering & Grouping (`shared/src/task-layout.ts`)

- **Default alphabetical order:** `compareTaskTitle(a, b)` sorts using `Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })`, tie-broken by raw `title` then `id`.
- **Section comparator (`compareTasksInSection`):**
  - Tasks with `manualOrder !== null` sort by `manualOrder ASC` ahead of tasks with `manualOrder === null`.
  - Equal or null `manualOrder` values tie-break via `compareTaskTitle` (strict weak ordering; adding new tasks never scrambles existing manual order).
- **Done section comparator:** Tasks in `已完成` sort via `compareTaskTitle` so tasks from different sections never suffer cross-section `manualOrder` collisions, and each task's original `sectionId` + `manualOrder` remain intact if unchecked.
- **Day grouping (`groupTasksForDay(tasks, sections)`):**
  - `todo`: active (`!done`) tasks with `sectionId === null` (or referencing a missing section), sorted via `compareTasksInSection`.
  - `custom`: every custom section in `sections` (in `sort, id` order), containing its active (`!done`) tasks sorted via `compareTasksInSection` (empty custom sections are preserved so parents can add tasks to them and users can drop tasks into them).
  - `done`: all `done === true` tasks across all sections, sorted via `compareTaskTitle`.
- **Pure reorder calculation (`computeReorder`):** Computes destination `orderedIds` and updated task layout for both intra-section and cross-section drag/keyboard moves.

### 3.2 Additive Rollback-Safe Schema (`backend/src/store/migrations.ts`, Migration 24)

No `ALTER TABLE` on `task_series` or `task_days`. Older builds continue starting cleanly after a rollback:

```sql
CREATE TABLE IF NOT EXISTS task_sections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  sort INTEGER NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS task_sections_sort ON task_sections (sort, id);

CREATE TABLE IF NOT EXISTS task_series_layout (
  series_id TEXT PRIMARY KEY REFERENCES task_series(id) ON DELETE CASCADE,
  section_id TEXT REFERENCES task_sections(id) ON DELETE SET NULL,
  manual_order INTEGER
);
CREATE INDEX IF NOT EXISTS task_series_layout_section ON task_series_layout (section_id, manual_order);
```

### 3.3 Backend Store & REST API (`backend/src/tasks/sections-store.ts`, `backend/src/routes/task-sections.ts`, `backend/src/tasks/store.ts`, `backend/src/routes/tasks.ts`)

- **`GET /api/tasks?from=&to=`:** Returns `{ days, sections }`. Each `Task` includes `sectionId: string | null` and `manualOrder: number | null`.
- **`POST /api/tasks`:** Accepts optional `sectionId?: string | null` (validates existence in `task_sections` if non-null; returns `404 { code: 'not_found' }` if unknown). Writes `task_series_layout` in the same transaction.
- **`PATCH /api/tasks/:id`:** Accepts optional `sectionId?: string | null`.
  - When `sectionId` is omitted, any forked series (`只改这一天` or `这天和以后`) inherits the source series's `sectionId` and `manualOrder`.
  - When `sectionId` changes, the active/new series receives the new `sectionId` and resets `manualOrder` to `null`; past occurrences on a shortened original series keep their prior layout untouched.
- **`PUT /api/tasks/order`:**
  - Body: `{ sectionId: string | null, orderedIds: string[], movedId?: string }` (`orderedIds` 1..500 unique UUIDs).
  - Runs atomically inside `inTaskTx`: validates `sectionId` exists if non-null (`404` otherwise); validates `movedId` exists if provided (`404` otherwise); filters `orderedIds` to surviving `task_series` rows (gracefully ignoring tasks concurrently deleted on another device); writes dense `manual_order = 0, 1, 2, ...` and `section_id = sectionId` into `task_series_layout`.
- **Custom sections CRUD (never logs section names or task titles):**
  - `GET /api/task-sections` → `{ sections }`
  - `POST /api/task-sections` → `{ id?: uuid, name: string }` (trimmed 1..30 chars; rejects reserved names `待完成` and `已完成` with `400 { code: 'bad_request' }`; rejects duplicate name with `409 { code: 'duplicate_name' }`; idempotent by client `id`).
  - `PATCH /api/task-sections/:id` → `{ name: string }` (`404` if missing, `409` on duplicate, `400` on invalid/reserved name).
  - `DELETE /api/task-sections/:id` → inside `inTaskTx`, resets `task_series_layout` rows referencing `:id` to `section_id = NULL, manual_order = NULL` and deletes the section row (`404` if missing). Never deletes tasks or day records.

### 3.4 Frontend UI (`web/src/today/`)

- **Collapsible sections (`SectionGroup.tsx`):**
  - Default **待完成**, each **custom section**, and shared **已完成** at the bottom each render a header toggle (`aria-expanded`) with section name and task count.
  - Default collapse state on load and whenever `day` changes: active sections **expanded**, `已完成` **collapsed**. `已完成` is omitted when 0 tasks are done.
  - Marking done (`✓`) moves the task to `已完成` and keeps `已完成` collapsed (does not auto-expand `已完成` or `记一记`). Unchecking (`取消完成`) returns the task to its original section and ensures that section is expanded.
  - Clicking `去看看` from `UnsavedNotice` expands the target task's section if collapsed.
- **Drag-and-drop (`useTaskDrag.ts`, `TaskCard.tsx`):**
  - Active (non-done) cards show a dedicated drag handle (`⋮⋮`, `aria-label="拖动排序：<title>"`) using Pointer Events (`touch-action: none` on the handle only, 6 px activation threshold) + keyboard `ArrowUp`/`ArrowDown` fallback.
  - Supports reordering within a section and moving across active sections (including dropping into empty custom sections). Disabled while locked or editing (`ParentForm` open). Done cards do not show a drag handle.
  - Optimistically updates all loaded weeks in `TodayStore`, sends `PUT /api/tasks/order`, and rolls back with a visible error status on failure.
- **Custom sections in parent mode (`SectionManager.tsx`, `ParentFields.tsx`, `ParentForm.tsx`):**
  - Inside `家长：添加和修改`: shows `＋ 添加分区` (inline create form) and per-section controls:
    - Default `待完成` keeps `＋ 添加任务` (exact accessible name `'＋ 添加任务'`).
    - Each custom section shows `＋ 添加任务` (`aria-label="在「<分区名>」添加任务"`), `重命名`, and `删除` (with inline confirmation: `"删除分区「X」？里面的任务会回到待完成，记录不会丢失。"`).
  - `ParentForm` includes a `分区` select (`待完成（默认）` + custom sections), pre-bound when opened from a custom section's add button.
- **Week view (`CalendarCard.tsx`):** Uses the same section/title ordering so Day and Week views stay consistent.

## 4. Acceptance Criteria (`tasks/acceptance.yaml` — T192)

- `SORT` (`unit`): Default alphabetical ordering (`zh-CN` natural) within active sections and `已完成`, with strict weak ordering when combined with `manualOrder`.
- `DRAG` (`unit`): Pure reorder computation, `PUT /api/tasks/order` persistence (within and across sections, concurrent-delete safe), and frontend optimistic/rollback handling.
- `GROUP` (`ui`): Marking done moves any task to collapsed `已完成`; sections expand/collapse cleanly; unchecking restores original section; `去看看` expands collapsed section.
- `SECTIONS` (`unit`): Additive Migration 24 rollback safety, section CRUD & validation, deleting a section returns tasks to `待完成` without losing records, and repeat splits preserve section/order.
- `PAGE` (`ui`): Playwright J24 (1280 px & 390 px) proves alphabetical default, drag-and-drop reorder within & across sections across reload & repeating days, done grouping/collapse/undo, and custom section create/rename/delete + section-scoped task creation.
- `MAP` (`unit`): `.claude/skills/verify-tutor/features/j24-today.md`, `README.md`, and generated `qa/feature-map.yaml` match J24 (`feature-map.test.ts` and C6 pass).
- `H1` (`human`): Parent approval of behaviours, spec, plan, and UX.

## 5. Boundaries

- **Always:** TDD red → green → verify; C10 limits (modules < 200 lines, functions < 20 lines, nesting ≤ 3); never remove, move, or rename existing correction guards (`R*`); never log task titles or section names; additive SQLite tables only.
- **Ask first:** Modifying existing `task_series`/`task_days` columns, adding npm dependencies, paid API calls, or merging to `main`.
- **Never:** Commit secrets or `backend/data/`, bypass static checks/guards, or merge without parent sign-off.

## 6. Out of Scope (Deferred)

- Dragging custom section headers themselves to reorder sections.
- Dragging tasks directly into/out of `已完成` to toggle completion status.
- Per-day override of sort order independent of the task series.
