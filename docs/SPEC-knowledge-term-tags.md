# SPEC: Knowledge Points Grade & Semester Tags (T173) — V1

Status: approved by the parent on 2026-12-30 (whole-grade filter matches whole grade + both semesters; Grades 1–6; Gemini Helium High implements, Codex gpt-6.3-astra Medium reviews, coordinator judges findings).
Module id: `knowledge-term-tags` (see [SPEC-roadmap-2026-12.md](SPEC-roadmap-2026-12.md)). Plan: [plan-knowledge-term-tags.md](../tasks/plan-knowledge-term-tags.md). Tasks: [todo-knowledge-term-tags.md](../tasks/todo-knowledge-term-tags.md).

## 1. Objective

As the child moves across semesters and grades, 知识库 accumulates knowledge points from different terms. Parents need a structured grade/semester tag on every knowledge point (e.g. `一年级` or `一年级 上半学期`, `一年级 下半学期`, …) and a filter in 知识库 so they can organize and review by term. All existing and newly created points default to `一年级 上半学期`.

## 2. Assumptions Surfaced

1. **Tag range:** Primary school Grades 1–6 (`一年级` through `六年级`), with three options per grade: whole grade (`一年级`), first semester (`一年级 上半学期`), and second semester (`一年级 下半学期`) — 18 canonical values total.
2. **Whole-grade filter behavior:** Filtering by a specific semester (`一年级 上半学期`) matches only that exact tag; filtering by a whole grade (`一年级`) matches `一年级`, `一年级 上半学期`, and `一年级 下半学期` together so a parent can review an entire grade at once. *(Confirm or change to exact-match-only before planning.)*
3. **Caller compatibility:** Existing callers that save a knowledge point without a `term` field (e.g. `suggested: true` from 拍照读题 or voice tools) receive the default `一年级 上半学期` on insert and preserve the existing `term` on update.
4. **Scope boundary:** `知识库` (`/parent/knowledge`) is the primary UI surface; `学习情况` (`TopicTagPicker`) and AI note-picking (`chooseForItems`) continue working unchanged without term-filtering changes in V1.

## 3. Data, API & UI Contract

### 3.1 Shared Vocabulary (`shared/src/learning.ts`)

```ts
export const KNOWLEDGE_GRADES = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'] as const;
export const KNOWLEDGE_TERMS = KNOWLEDGE_GRADES.flatMap((g) => [g, `${g} 上半学期`, `${g} 下半学期`] as const);
export type KnowledgeTerm = typeof KNOWLEDGE_TERMS[number];
export const DEFAULT_KNOWLEDGE_TERM: KnowledgeTerm = '一年级 上半学期';
```

- `Knowledge` gains optional `term?: KnowledgeTerm`.
- `Entry` gains required `term: KnowledgeTerm`.
- Pure helper `matchingKnowledgeTerms(filter: KnowledgeTerm): readonly KnowledgeTerm[]` returns `[filter, `${filter} 上半学期`, `${filter} 下半学期`]` when `filter` is a whole grade, or `[filter]` when it specifies a semester.

### 3.2 Database & Rollback Safety (`backend/src/store/db.ts`)

- In `ensureColumns(db)` (same idempotent pattern as `usage.code`):
  - If `!hasColumn(db, 'knowledge_details', 'term')`:
    `ALTER TABLE knowledge_details ADD COLUMN term TEXT NOT NULL DEFAULT '一年级 上半学期'`
  - Always run:
    `CREATE INDEX IF NOT EXISTS knowledge_details_term ON knowledge_details (term)`
- **Backfill:** SQLite populates all existing `knowledge_details` rows with `'一年级 上半学期'` immediately.
- **Rollback safety:** Older releases keep reading/writing `knowledge` and `knowledge_details` without error; the existing `knowledge_insert` trigger automatically gets `'一年级 上半学期'` from the column `DEFAULT`; rolling back `schema_version` and re-running `migrate(db)` is idempotent and preserves every saved `term`.

### 3.3 Backend Store & Routes (`backend/src/memory/knowledge.ts`, `backend/src/routes/knowledge.ts`)

- `listKnowledge(db)` selects `d.term` and returns `term` on every `Entry`.
- `GET /api/knowledge`:
  - Accepts optional query param `term` validated with `z.enum(KNOWLEDGE_TERMS)`. Invalid values return `400 { code: 'bad_request' }`.
  - When `term` is set, filters `d.term IN (...)` using `matchingKnowledgeTerms(term)`. Combines cleanly with `subject`, `state`, `learnedOn`, `q`, `id`, and pagination.
- `POST /api/knowledge`:
  - Accepts optional `term` validated with `z.enum(KNOWLEDGE_TERMS)`. Invalid values return `400 { code: 'bad_request' }`.
  - On **create** (new row): stores `k.term ?? DEFAULT_KNOWLEDGE_TERM`.
  - On **edit** (`id` present) or upsert on existing row (`suggested: false`): updates `term = coalesce(?, term)` so omitted `term` preserves the saved value and provided `term` updates it.
  - On **`suggested: true`** when the row already exists: leaves `term` unchanged (matching `learnedOn` and `pitfalls`).

### 3.4 Frontend UI (`web/src/pages/Knowledge.tsx`, `web/src/knowledge/EntryForm.tsx`, `web/src/knowledge/TopicRow.tsx`)

- **`EntryForm`:** Adds a `年级学期` `<select>` in `.lesson-meta` listing all `KNOWLEDGE_TERMS`. `blank()` initializes `term: DEFAULT_KNOWLEDGE_TERM` (`一年级 上半学期`). Editing an existing row loads its saved `term`.
- **`TopicRow`:** Displays `k.term` on the metadata line alongside subject and learned date (e.g. `数学 · 一年级 上半学期 · 2026-12-30`). Tapping `已学会` sends `{ ...k, state: 'learned' }`, preserving `k.term`.
- **`Knowledge.tsx`:**
  - Adds `term` to `useListQuery(['subject', 'state', 'term', 'q', 'learnedOn', 'id'])`.
  - Adds `{ key: 'term', label: '筛选年级学期', type: 'select', options: KNOWLEDGE_TERMS.map(t => [t, t]) }` to `filters`.
  - `清除筛选` clears `term` along with all other filters.
  - Cross-page worksheet selection (`已选 N 项`, `设置练习单`) keeps working when filtered by `term`.

## 4. Tech Stack & Project Structure

- **Stack:** TypeScript monorepo (`shared/`, `backend/` Fastify + `node:sqlite` + Zod, `web/` React + Vite), Vitest for unit/API tests, Playwright for E2E journeys.
- **Files expected to change:**
  - `shared/src/learning.ts` (and `shared/src/index.ts` export if needed) + unit tests
  - `backend/src/store/db.ts` + migration/rollback test
  - `backend/src/memory/knowledge.ts`, `backend/src/routes/knowledge.ts` + route/property/fuzz tests in `backend/src/routes/notebook.test.ts` (or dedicated `knowledge-term.test.ts`)
  - `web/src/pages/Knowledge.tsx`, `web/src/knowledge/EntryForm.tsx`, `web/src/knowledge/TopicRow.tsx` + UI tests
  - `qa/e2e/journeys/j16-notebook.spec.ts`, `.claude/skills/verify-tutor/features/j16-notebook.md`, `.claude/skills/verify-tutor/features/README.md`, `qa/feature-map.yaml` (via `npm run feature-map`)
  - `tasks/acceptance.yaml` (register T173 criteria)

## 5. Commands & Code Style

```bash
npm run check:fast                 # Fast iteration checks
npm test                           # All unit & integration tests (shared, backend, web, qa)
npm run typecheck                  # Full TypeScript check
npm run feature-map                # Regenerate qa/feature-map.yaml after feature doc edits
npm run verify:e2e -- --grep 'J16 ' # Targeted Playwright journey for 知识库
npm run blast                      # Determine blast radius before final verify
npm run verify                     # Full verification gate on clean committed tree
```

- **Code style:** Pure functions with I/O at the edges; modules < 200 lines, functions < 20 lines, nesting ≤ 3 (hard limits). Keep Zod validation strict at the route edge.

## 6. Testing Strategy & Seven-Stage Verification Policy

- **TDD:** Write failing tests first for each slice (shared term helpers, DB backfill/rollback, API validation & filter, UI form/filter, Playwright J16).
- **Stage policy (`docs/closure.md`):**
  - `quick`: **required** — `npm run check:fast`, targeted unit tests during iteration.
  - `full`: **required** — `npm run verify` on a clean committed tree (static checks, typecheck, all unit/API/web tests, offline replay, build, Playwright journeys including J16 at desktop & mobile widths, feature-map parity).
  - `deep`: **required (targeted)** — property test for `matchingKnowledgeTerms` / filter combinations & rollback idempotency; contract + invalid-input test for `GET/POST /api/knowledge` `term` validation. Mutation testing (`npm run mutate`) only if `blast` includes a mutation target (none of the calculator/parse/gate files are touched).
  - `replay`: **required (included in `npm run verify`)** — free grading/practice replays remain unchanged.
  - `live`: **excluded** — zero LLM/paid provider calls are added or changed.
  - `hosted`: **optional / report-only** — GitHub CI runs on PR; shared trust-loop gate is report-only per `CLAUDE.md`.
  - `release`: **pending-authority** — parent merges PR and deploys to family server.

## 7. Boundaries

- **Always:** TDD (red → green → verify), keep modules < 200 lines / functions < 20 lines / nesting ≤ 3, update J16 + feature docs + `npm run feature-map`, verify rollback safety with an explicit test.
- **Ask first:** Changing `TopicTagPicker` / AI note-picker prompt behavior, adding new npm dependencies, changing `qa/src/guards/changes.ts`, or merging/deploying.
- **Never:** Commit secrets or personal data, break older release DB compatibility, edit locked eval gold, or spend paid API budget.

## 8. Acceptance Criteria (Binary)

| ID | Yes if | Proof |
|---|---|---|
| `BACKFILL` | Opening a pre-T173 database sets `term = '一年级 上半学期'` on all existing knowledge rows, preserves custom `term` values across rollback + re-migration, and keeps inserts via `knowledge` trigger defaulting to `'一年级 上半学期'` | unit |
| `SAVE` | `POST /api/knowledge` saves a valid `term` (whole-grade or grade+semester), defaults omitted `term` on create to `'一年级 上半学期'`, preserves existing `term` on edit/`suggested: true` when omitted, and rejects invalid `term` with `400 bad_request` | unit |
| `FILTER` | `GET /api/knowledge?term=...` filters exact semester tags, matches whole grade + both semesters when given a whole grade (e.g. `一年级`), combines cleanly with `subject`/`state`/`learnedOn`/`q`/pagination, and rejects invalid `term` with `400 bad_request` | unit |
| `PAGE` | In 知识库 (desktop & phone widths), new entries default to `一年级 上半学期`, parent can create and edit entries with `一年级` / `一年级 上半学期` / `一年级 下半学期`, each row displays its tag, and `筛选年级学期` filters and clears cleanly across reload (J16 passes) | ui |
| `H1` | Parent approves this spec and accepts the delivered 知识库 tag & filter UX | human |

## 9. Out of Scope (Deferred)

- **Multiple tags per knowledge point / custom free-text tags:** Deferred per parent decision (V2 if needed).
- **Filtering AI note-picking (`chooseForItems`) by term:** Deferred so Grade 1 notes remain available for review in later grades.
- **Auto-syncing default tag with `LearnerProfile.grade`:** Deferred; default stays `一年级 上半学期` for now.
- **Term display/filter inside `学习情况`'s `TopicTagPicker`:** Deferred to keep V1 tightly scoped to 知识库.

## 10. Open Questions

1. **Whole-grade filter matching:** Should filtering by `一年级` match **all Grade 1 entries** (`一年级` + `一年级 上半学期` + `一年级 下半学期`, recommended) or **only rows tagged exactly `一年级`**?
2. **Grade range:** Are Grades 1–6 (`一年级`–`六年级`, 18 options) the right list?
