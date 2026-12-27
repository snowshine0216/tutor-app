# Plan: notes-only worksheet page (T143)

1. Stage policy: `quick` required, `full` required (clean committed tree owned by reviewer), `deep` targeted mutants in `qa/reading-mutants.mjs`, `replay` required (`reading` + `grading` free offline replays), `live` excluded (no spend), `hosted` excluded, `release` pending-authority (H1 parent sign-off open).
2. Add failing-first tests with guards `R358.1`–`R358.9` in `backend/src/brain/notes-page.test.ts`, `backend/src/routes/notes-page.test.ts`, and `web/src/reading/NotesOnly.test.tsx`.
3. Update `shared/src/learning.ts` (`StudyPoint`), `shared/src/problems.ts`, `backend/src/brain/reading-fields.ts`, `reading-parse.ts`, `reading-prompt.ts`, `reading-turn-rules.ts`, `reading.ts`, `routes/reading.ts`, `memory/reading.ts`, `voice/tools/reading-method.ts`, `voice/tools/reading.ts`, `prompts.ts`, `parse.ts`, `grade.ts`, `voice/tools/sheet.ts`, and `voice/tools/runner.ts`.
4. Add `web/src/reading/NotesOnly.tsx` and `web/src/check/NotesResult.tsx`, wire `ReadAlong.tsx`, `ReadParts.tsx`, `steps.ts`, `useReadAlong.ts`, `api.ts`, `pages/Check.tsx`, `talk/tools.ts`, and `talk/ToolPanels.tsx`.
5. Add synthetic sideways fixture `qa/fixtures/images/notes-page.png` (drawn by `qa/fixtures/make-images.py`), reply fixture `qa/fixtures/replies/read-notes-page.json`, and offline reading/grading checks in `qa/src/evals/reading-jobs.ts`.
6. Add notes-only journeys to J11 and J4, update `features/` docs and `features/README.md`, and run `npm run feature-map`.
7. Add permanent T143 mutants to `qa/reading-mutants.mjs` and prove each kills its guard witness.
8. Write spec, tasks, acceptance entry, evidence YAML (H1 open), and changelog entry.
9. Run `npm run typecheck`, backend/web/shared/qa test suites, and free replays.
