# Implementation Plan: Knowledge Points Grade & Semester Tags (T173)

Source spec: [SPEC-knowledge-term-tags.md](../docs/SPEC-knowledge-term-tags.md)
Task checklist: [todo-knowledge-term-tags.md](todo-knowledge-term-tags.md)

## Overview

Add a single structured grade/semester tag (`term`, e.g. `一年级`, `一年级 上半学期`, `一年级 下半学期`, … through `六年级 下半学期`) to every knowledge point, defaulting existing and newly created points to `一年级 上半学期`, and add tag filtering to 知识库 (`/parent/knowledge`).

## Architecture Decisions

1. **Canonical vocabulary in `shared/src/learning.ts`:** Define `KNOWLEDGE_GRADES`, `KNOWLEDGE_TERMS`, `KnowledgeTerm`, `DEFAULT_KNOWLEDGE_TERM = '一年级 上半学期'`, and a pure `matchingKnowledgeTerms(filter)` helper (whole grade matches whole grade + both semesters; specific semester matches exact).
2. **Rollback-safe schema update in `backend/src/store/db.ts`:** Add `term TEXT NOT NULL DEFAULT '一年级 上半学期'` to `knowledge_details` plus `CREATE INDEX IF NOT EXISTS knowledge_details_term ON knowledge_details (term)` inside `ensureColumns(db)` (same proven pattern as `usage.code`). All existing rows backfill automatically, older servers remain compatible via the existing `knowledge_insert` trigger, and rollback + re-migration is idempotent.
3. **Preserve existing `term` when omitted on update:** `POST /api/knowledge` defaults omitted `term` on create (including `suggested: true`), preserves saved `term` via `coalesce(?, term)` on edit/upsert without `term`, leaves existing rows unchanged on `suggested: true`, and rejects invalid `term` with `400 { code: 'bad_request' }`.
4. **Reuse `ListControls` and `useListQuery` in 知识库:** Add `term` to `Knowledge.tsx`'s query keys and filter fields, `EntryForm.tsx`'s `.lesson-meta` row, and `TopicRow.tsx`'s metadata header line so URL state, pagination, `清除筛选`, quick `已学会`, and cross-page worksheet selection work unchanged.

## Slice Order & Dependencies

1. **Slice 1 — Shared vocabulary & matching helper** (`shared/src/learning.ts` + tests)
2. **Slice 2 — Rollback-safe DB column, store & API** (`backend/src/store/db.ts`, `backend/src/memory/knowledge.ts`, `backend/src/routes/knowledge.ts` + unit/property/contract tests)
3. **Slice 3 — 知识库 UI (form, row display, filter)** (`web/src/knowledge/EntryForm.tsx`, `web/src/knowledge/TopicRow.tsx`, `web/src/pages/Knowledge.tsx` + web tests)
4. **Slice 4 — Playwright E2E J16, feature docs, feature map & T173 evidence** (`qa/e2e/journeys/j16-notebook.spec.ts`, `.claude/skills/verify-tutor/features/j16-notebook.md`, `README.md`, `qa/feature-map.yaml`, `qa/evidence/T173.yaml`)

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Rollback to older release followed by re-upgrade | Medium | Use `hasColumn` guard in `ensureColumns(db)` + explicit rollback & re-migration test |
| `suggested: true` or older client omitting `term` overwrites an existing tag | Medium | Use `coalesce(?, term)` and keep `if (!suggested || !existing)` guard; cover in unit test |
| Existing J16 or web/backend tests break due to extra metadata text or select field | Low | Run full `npm test` + J16 at desktop and phone widths; verify no horizontal overflow at 390 px |
| Module/function line-count or nesting limits violated | Low | Keep helpers small (< 20 lines/fn, < 200 lines/file, nesting ≤ 3); run static checks |

## Workflow & Roles

- **Implementer:** Gemini Helium (High) in `~/Work/agent/t173/wt`
- **Independent Reviewer & Grader:** Codex `gpt-6.3-astra` (Medium) in separate read-only copy `~/Work/agent/t173/review`
- **Coordinator:** Decides which review findings to fix, runs verification gates, and prepares PR (parent merges).
