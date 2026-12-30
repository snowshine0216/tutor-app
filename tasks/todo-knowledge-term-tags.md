# Tasks: Knowledge Points Grade & Semester Tags (T173)

Source spec: [SPEC-knowledge-term-tags.md](../docs/SPEC-knowledge-term-tags.md)
Plan: [plan-knowledge-term-tags.md](plan-knowledge-term-tags.md)

- [x] **T173 Knowledge points grade and semester tags**
  - Accept: BACKFILL pre-T173 DB rows backfill to `'一年级 上半学期'`, trigger inserts default to `'一年级 上半学期'`, and custom terms survive rollback + re-migration (unit); SAVE `POST /api/knowledge` saves valid whole-grade/semester terms, defaults omitted on create, preserves on edit/`suggested: true` when omitted, and rejects invalid values with `400 bad_request` (unit); FILTER `GET /api/knowledge?term=...` filters exact semester tags, matches whole grade + both semesters for grades, combines with other filters and pagination, and rejects invalid values with `400 bad_request` (unit); PAGE 知识库 defaults new entries to `'一年级 上半学期'`, creates/edits tags, shows each row's tag, filters/clears cleanly across reload, and fits 390 px width in J16 (ui); H1 parent approved SPEC-knowledge-term-tags.md and capability map (human).

## Task 1: Shared term vocabulary and filter matcher
- [x] Add `KNOWLEDGE_GRADES`, `KNOWLEDGE_TERMS`, `KnowledgeTerm`, `DEFAULT_KNOWLEDGE_TERM`, `matchingKnowledgeTerms`, and `term` on `Knowledge`/`Entry` in `shared/src/learning.ts` (exported from `shared/src/index.ts`).
  - Acceptance: 18 canonical terms (`一年级`..`六年级` × whole/上半学期/下半学期); default `'一年级 上半学期'`; `matchingKnowledgeTerms` returns 3 tags for whole grade and 1 tag for semester.
  - Verify: `npm test -w @tutor/shared` (failing test first, including property test over all 18 terms).
  - Files: `shared/src/learning.ts`, `shared/src/index.ts`, `shared/src/learning.test.ts` (new).

## Task 2: Rollback-safe DB migration, store & API routes
- [x] Add `term` column (`NOT NULL DEFAULT '一年级 上半学期'`) and index `knowledge_details_term` in `backend/src/store/db.ts` (`ensureColumns`).
- [x] Update `backend/src/memory/knowledge.ts` (`listKnowledge`, `knowledgePage` with `term` filter via `matchingKnowledgeTerms`, `saveKnowledge` preserving `term` when omitted).
- [x] Update `backend/src/routes/knowledge.ts` (`GET`/`POST /api/knowledge` Zod validation for `term`).
  - Acceptance: `BACKFILL`, `SAVE`, `FILTER` criteria pass (including pre-T173 migration backfill, rollback + re-migration idempotency, trigger default, invalid-input 400s, combined filters + pagination).
  - Verify: `npm test -w @tutor/backend -- notebook knowledge-term` (failing tests first).
  - Files: `backend/src/store/db.ts`, `backend/src/memory/knowledge.ts`, `backend/src/routes/knowledge.ts`, `backend/src/routes/knowledge-term.test.ts` (new).

## Checkpoint 1: Shared & Backend
- [x] `npm run typecheck` and `npm test -w @tutor/shared && npm test -w @tutor/backend` pass.

## Task 3: 知识库 UI (EntryForm, TopicRow, Knowledge filter)
- [x] Add `年级学期` `<select>` to `web/src/knowledge/EntryForm.tsx` with `blank()` defaulting to `DEFAULT_KNOWLEDGE_TERM`.
- [x] Display `k.term` on `web/src/knowledge/TopicRow.tsx` (preserving `term` on quick `已学会`).
- [x] Add `term` to `useListQuery` and `筛选年级学期` filter in `web/src/pages/Knowledge.tsx`.
  - Acceptance: New form defaults to `一年级 上半学期`; edit loads saved tag; rows show tag; filter updates query and `清除筛选` resets it; mobile width (390 px) has no overflow.
  - Verify: `npm test -w @tutor/web` (failing UI tests first).
  - Files: `web/src/knowledge/EntryForm.tsx`, `web/src/knowledge/TopicRow.tsx`, `web/src/pages/Knowledge.tsx`, `web/src/knowledge/knowledge-term.test.tsx` (new).

## Task 4: E2E Journey J16, Feature Map & Evidence
- [x] Extend `qa/e2e/journeys/j16-notebook.spec.ts` to verify default `一年级 上半学期`, saving/editing tags (`一年级`, `一年级 下半学期`), filtering by semester and whole grade, `清除筛选`, reload persistence, and 390 px layout.
- [x] Update `.claude/skills/verify-tutor/features/j16-notebook.md` and `README.md`, run `npm run feature-map`.
- [x] Write `qa/evidence/T173.yaml` binding `BACKFILL`, `SAVE`, `FILTER`, `PAGE`, `H1` to exact executed tests and J16.
  - Acceptance: `PAGE` passes at desktop & phone widths; `npm run feature-map` clean; `npm run gate -- T173 --request` reports zero gaps.
  - Verify: `npm run verify:e2e -- --grep 'J16 '` and `npm run gate -- T173 --request`.

## Checkpoint 2: Review & Full Verification
- [ ] Independent Codex `gpt-6.3-astra` (medium) review in separate read-only copy; coordinator judges and fixes accepted findings.
- [ ] Full `npm run verify` + `npm run verify:done -- T173` green on clean committed tree.
- [ ] Independent Codex `gpt-6.3-astra` (medium) grade bound to final verified commit.
