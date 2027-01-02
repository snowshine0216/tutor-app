# Spec Delta: Split Knowledge Grade & Semester Selector/Filter (T179)

Status: approved by the parent on 2026-12-31 (`全部` label in editor, exact-semester filtering, feature map & test updates included; Gemini Helium High implements, Codex gpt-6.3-astra Medium reviews/grades).
Module id: `knowledge-grade-semester-split` (see [SPEC-roadmap-2026-12.md](SPEC-roadmap-2026-12.md)). Plan: [plan-knowledge-grade-semester-split.md](../tasks/plan-knowledge-grade-semester-split.md). Tasks: [todo-knowledge-grade-semester-split.md](../tasks/todo-knowledge-grade-semester-split.md).
Supersedes / evolves: [SPEC-knowledge-term-tags.md](SPEC-knowledge-term-tags.md) (T178, shipped in PR #74).

## 1. Objective

The shipped 19-option single dropdown (`全部`, `一年级`, `一年级 上半学期`, `一年级 下半学期`, …, `六年级 下半学期`) is too tall to scan quickly on iPad and desktop. Split both the knowledge editor selector and the 复习清单 filter into two compact fields — **年级** and **学期** — backed by dedicated `grade` and `semester` columns in SQLite, while keeping legacy `term` synced for rollback safety.

## 2. Current Behavior

See [SPEC-knowledge-term-tags.md §3](SPEC-knowledge-term-tags.md#3-data-api--ui-contract):
- SQLite `knowledge_details` stores a single `term` column (`'一年级 上半学期'`, `'一年级'`, …).
- `GET/POST /api/knowledge` accepts and returns `term`.
- `EntryForm` renders one 18-option `年级学期` `<select>`; `Knowledge` renders one 19-option `筛选年级学期` `<select>`.

## 3. New Behavior

### 3.1 Shared Vocabulary (`shared/src/grades/terms.ts`, `shared/src/learning.ts`)

```ts
export const KNOWLEDGE_GRADES = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'] as const;
export const KNOWLEDGE_SEMESTERS = ['上半学期', '下半学期'] as const;
export const KNOWLEDGE_SEMESTER_VALUES = ['', '上半学期', '下半学期'] as const; // '' = 全部 (whole-grade)
export type KnowledgeGrade = typeof KNOWLEDGE_GRADES[number];
export type KnowledgeSemester = typeof KNOWLEDGE_SEMESTER_VALUES[number]; // '' | '上半学期' | '下半学期'
export type KnowledgeSemesterFilter = typeof KNOWLEDGE_SEMESTERS[number]; // '上半学期' | '下半学期'
export const DEFAULT_KNOWLEDGE_GRADE: KnowledgeGrade = '一年级';
export const DEFAULT_KNOWLEDGE_SEMESTER: KnowledgeSemester = '上半学期';
```

- Pure helpers `formatKnowledgeTerm(grade, semester): KnowledgeTerm` (`semester ? `${grade} ${semester}` : grade`) and `splitKnowledgeTerm(term): { grade, semester }`.
- `Knowledge` accepts optional `grade?: KnowledgeGrade`, `semester?: KnowledgeSemester` (and optional legacy `term?: KnowledgeTerm`).
- `Entry` includes required `grade: KnowledgeGrade`, `semester: KnowledgeSemester`, and `term: KnowledgeTerm` (always equal to `formatKnowledgeTerm(grade, semester)`).

### 3.2 Database Plan & Rollback Safety (`backend/src/store/db.ts`)

- Implemented inside `ensureColumns(db)` (additive `ALTER TABLE`, no new migration index so zero collision with T174's migration 23):
  1. If `!hasColumn(db, 'knowledge_details', 'grade')`:
     - `ALTER TABLE knowledge_details ADD COLUMN grade TEXT NOT NULL DEFAULT '一年级'`
     - Backfill existing rows from `term`: split on first space (e.g. `'二年级 下半学期'` → `'二年级'`; `'三年级'` → `'三年级'`).
  2. If `!hasColumn(db, 'knowledge_details', 'semester')`:
     - `ALTER TABLE knowledge_details ADD COLUMN semester TEXT NOT NULL DEFAULT '上半学期'`
     - Backfill existing rows from `term`: substring after space if present, else `''` (whole-grade `'全部'`).
  3. Always run:
     - `CREATE INDEX IF NOT EXISTS knowledge_details_grade_semester ON knowledge_details (grade, semester)`
- **Dual-write & rollback safety:**
  - Every write updates `grade`, `semester`, **and** `term = formatKnowledgeTerm(grade, semester)` together inside the transaction.
  - Older releases (T178) continue reading/writing `term` cleanly; re-opening on T179 preserves saved `grade`/`semester` (and repairs if a rollback write changed `term` while `grade`/`semester` were untouched, or via existing `term` fallback).
  - Existing `knowledge_insert` trigger continues defaulting new rows to `grade='一年级'`, `semester='上半学期'`, `term='一年级 上半学期'`.

### 3.3 Backend Store & Routes (`backend/src/memory/knowledge.ts`, `backend/src/routes/knowledge.ts`)

- **`GET /api/knowledge`:**
  - Accepts optional `grade` (`z.enum(KNOWLEDGE_GRADES)`) and `semester` (`z.enum(KNOWLEDGE_SEMESTERS)`), plus legacy `term` (`z.enum(KNOWLEDGE_TERMS)`). Invalid values return `400 { code: 'bad_request' }`.
  - Filtering semantics:
    - `grade` set, `semester` unset (`全部`): `d.grade = ?` (matches whole-grade `''` + `'上半学期'` + `'下半学期'`).
    - `semester` set (`上半学期` or `下半学期`), `grade` unset (`全部`): `d.semester = ?` (exact semester only; excludes whole-grade `semester = ''`).
    - Both `grade` and `semester` set: `d.grade = ? AND d.semester = ?`.
    - Combines cleanly with `subject`, `state`, `learnedOn`, `q`, `id`, and pagination.
- **`POST /api/knowledge`:**
  - Accepts optional `grade` (`z.enum(KNOWLEDGE_GRADES)`), `semester` (`z.enum(KNOWLEDGE_SEMESTER_VALUES)`), and optional legacy `term` (`z.enum(KNOWLEDGE_TERMS)`). Rejects invalid values or conflicting `term` vs `grade`/`semester` with `400 bad_request`.
  - On **create**: defaults omitted `grade` to `'一年级'` and omitted `semester` to `'上半学期'` (or derives from `term` if only `term` is passed).
  - On **edit** (`id` present) or non-suggested upsert: updates `grade` and/or `semester` independently when supplied (`coalesce`), preserving untouched fields, and recomputes `term` from the resulting `(grade, semester)`.
  - On **`suggested: true`** when row already exists: leaves `grade`, `semester`, and `term` unchanged.

### 3.4 Frontend UI (`web/src/knowledge/EntryForm.tsx`, `web/src/pages/Knowledge.tsx`, `web/src/knowledge/TopicRow.tsx`)

- **`EntryForm` (新增/编辑学习记录):**
  - Replace the single `年级学期` `<select>` with two compact `<select>` controls inside `.lesson-meta`:
    - `年级`: `一年级` … `六年级` (default `一年级`)
    - `学期`: `全部` (`''`), `上半学期`, `下半学期` (default `上半学期`)
  - Editing an existing row loads its `grade` and `semester`.
  - Submitting an edit omits whichever of `grade` / `semester` was not changed (preserving concurrent edits from another device), and quick `已学会` omits both.
- **`Knowledge` (复习清单 filters):**
  - Replace `term` filter with two selects in `filters` and `useListQuery(['subject', 'state', 'grade', 'semester', 'q', 'learnedOn', 'id'])`:
    - `筛选年级`: `全部` (empty) + `一年级` … `六年级`
    - `筛选学期`: `全部` (empty) + `上半学期`, `下半学期`
  - `清除筛选` resets both `grade` and `semester` to `全部`.
- **`TopicRow`:**
  - Continues displaying the concise formatted badge (`一年级` when `semester === ''`, otherwise `一年级 上半学期` / `一年级 下半学期`).

### 3.5 Feature Map, Guides & Tests

- **Feature guides & generated map:** Update `.claude/skills/verify-tutor/features/j16-notebook.md` and `README.md` to document the two-part `年级` + `学期` selector and `筛选年级` + `筛选学期` filters, and regenerate `qa/feature-map.yaml` so `qa/src/feature-map.test.ts` passes cleanly.
- **Unit & integration tests:**
  - `shared/src/learning.test.ts`: grade/semester constants, `formatKnowledgeTerm`, `splitKnowledgeTerm`, defaults.
  - `backend/src/routes/knowledge-term.test.ts`: pre-T179 backfill from `term` to `(grade, semester)`, dual-write sync & rollback safety, trigger defaults, independent `grade`/`semester` save/edit/conflict validation, and `grade`-only / `semester`-only (exact) / combined / legacy `term` filtering.
  - `web/src/knowledge/knowledge-term.test.tsx`: two selects in `EntryForm` and `Knowledge`, URL query binding (`grade` + `semester`), and independent untouched-field omission in `payloadForSave`.
  - Existing `Entry` fixtures in `backend/`, `qa/src/`, and `web/src/knowledge/` updated with `grade` & `semester`.
- **E2E (`qa/e2e/journeys/j16-terms.ts`):** Update J16 to exercise separate `年级` + `学期` creation/edit (including `全部`, `上半学期`, `下半学期`), quick `已学会`, `筛选年级`-only, `筛选学期`-only (verifying `全部` whole-grade rows excluded), combined filter, `清除筛选`, reload, and 390 px phone layout.

## 4. Schedule & Dependencies

Queued directly after the in-flight **T174 (`diary-media-r2`) → T175 (`teach-phoenix-trace`) → T176 (`talk-push-to-talk`)** verification/PR cycle, ahead of Module 5 (`read-teach-talk`). Zero conflict with T174/T175/T176 (only touches `knowledge_details` columns + 知识库 UI/routes).

## 5. Acceptance Criteria (`tasks/acceptance.yaml` — T179)

- `BACKFILL` (`unit`): Yes if opening a pre-T179 DB backfills `grade` and `semester` accurately from existing `term` values (both whole-grade and semester rows), keeps `term` synced on writes, preserves custom values across rollback/re-migration, and keeps trigger inserts defaulting to `一年级` + `上半学期`.
- `SAVE` (`unit`): Yes if `POST /api/knowledge` saves valid `grade` and `semester` (including `''` for `全部`), defaults omitted values on create to `一年级`/`上半学期`, preserves untouched `grade`/`semester` independently on edit and `suggested: true`, keeps `term` synced, and rejects invalid/conflicting values with `400 bad_request`.
- `FILTER` (`unit`): Yes if `GET /api/knowledge` filters by `grade` alone (matching whole-grade + both semesters), by `semester` alone (exact semester only, excluding whole-grade `''`), and by `grade` + `semester` combined with `subject`/`state`/`learnedOn`/`q`/`id`/pagination (plus legacy `term`), rejecting invalid params with `400 bad_request`.
- `PAGE` (`ui`): Yes if 知识库 (1280 px & 390 px) renders separate `年级` and `学期` selects in the editor (defaulting to `一年级` + `上半学期`, supporting `全部`/`上半学期`/`下半学期`) and separate `筛选年级` and `筛选学期` filters in 复习清单 that filter, clear, and reload cleanly (extended J16 passes).
- `MAP` (`unit`): Yes if the feature guides (`j16-notebook.md`, `README.md`) and generated `qa/feature-map.yaml` match the updated J16 journey (`qa/src/feature-map.test.ts` passes).
- `H1` (`human`): Yes if the parent approved the two-part `年级` + `学期` split workflow and spec (`docs/SPEC-knowledge-grade-semester-split.md`).

## 6. Boundaries

- **Always:** Keep C10 limits (modules < 200 lines, functions < 20 lines, nesting ≤ 3); keep `term` dual-written for rollback safety; run full verification + Codex `gpt-6.3-astra` (Medium) independent grade before PR.
- **Ask first:** Dropping the legacy `term` column (deferred until after T179 has run cleanly in production).
- **Never:** Modify historical migrations in `migrations.ts`, collide with T174's migration 23, weaken existing J16 or correction guards, or merge without parent sign-off.

## 7. Out of Scope (Deferred)

- Dropping the legacy `term` column from `knowledge_details` (kept synced in T179 for rollback safety; remove in a later cleanup once T179 is stable).
- Filtering by grade/semester inside `学习情况` (`TopicTagPicker`) or AI note selection (`chooseForItems`).
