# 喵老师 — AI homework tutor (family app)

A patient, playful AI tutor for one 7-year-old in Grade 1 (Chinese 人教版), covering Math, English and 语文. It reads her
paper worksheet, checks it, teaches by voice and makes interactive, printable practice. Family use only, never published.

## Non-negotiables
- Default language is Simplified Chinese; Math is taught in Chinese. English is taught in English: read English questions
  and options aloud in English first, and switch to Chinese only when she says she doesn't understand, asks, or misses the same question twice.
- Never mark an answer wrong without first confirming the reading ("我看到你写的是 7，对吗？").
- Arithmetic and >/</= answers are always re-checked by `shared/src/verify.ts`. The model's verdict never overrides the calculator.
- API keys live only in the backend's `.env`: never in the app, git or logs. A missing key fails with a message naming the variable.
- Tone: warm, short sentences, never scold. Guide step by step; one step, then a question, never a silent stop.
- Paid calls (models, video) need an explicit choice: a parent setting or a tap. Agents ask the parent before any live spend.
- The cat tutor is an original character (orange kitten with a pencil). No existing cartoon characters.

## Architecture
Voice (Doubao Seeduplex realtime, tools) · brain (grading Qwen 3.8 Flash, practice DeepSeek Flash; switchable in 设置) ·
calculator (`shared/src/verify.ts`) · memory (SQLite in the backend). The voice model never sees photos: the page grades
them through `/api/grade` and the tool result is all the voice model knows. Keep Doubao and Qwen behind one voice interface.
Read provider docs first (`docs/vendor/` for Doubao). Port from `reference/prototype.html` rather than reinventing.

## Where things go
```
shared/src/    calculator, shared types, skills          backend/src/  Fastify + node:sqlite: brain/ voice/ routes/ store/ video/ ...
web/src/       Vite + React pages                        backend/data/ git-ignored DB and photos (never in git)
docs/          specs SPEC-<topic>.md, how-to, vendor docs; docs/qa/ QA guides, release notes, corrections.md (the ledger)
tasks/         plan-<topic>.md and todo-<topic>.md for every spec (never in docs/)
qa/            harness: checks, evals, e2e journeys, fixtures, feature-map.yaml; qa/runs/ git-ignored evidence
.claude/skills/verify-tutor/   how to drive the app; features/README.md is the feature map source
```

## Commands
`npm run dev` (:8787 + :5173) · `npm test` · `npm run typecheck` · `npm run verify` · `npm run feature-map` ·
`npm run eval -- grading|practice` (free replay) · `npm run mutate` · `ALLOW_SPEND=1 …` only with the parent's budget.

## Which check when (before every commit)
| The change touches | Do this in the same commit |
|---|---|
| Any code | A failing test first (TDD), then `npm test` and `npm run typecheck` |
| A prompt, persona or voice-tool text | A prompt test, then the free replay `npm run eval -- grading` or `-- practice`. If model behaviour is the point, add an eval case; a live run waits for the parent's budget |
| A bug seen on a real photo | Unit test + a synthetic look-alike in `qa/evals/grading/synthetic/` (generator + truth) + the original only in the ignored `qa/evals/private/`. Baselines change only with the parent |
| `shared/src/verify.ts`, `backend/src/brain/parse.ts`, qa gates or guard | `npm run mutate`; every new survivor gets a test or a reason in `docs/qa/verification.md` |
| A page, button, route, setting or voice tool | A step in a `qa/e2e/journeys/` spec, its `features/` file and README entry, then `npm run feature-map` (C6 and the export test fail otherwise). The feature map describes what the user can do today |
| A parent correction | Fix at the highest level (architecture → types → check → test → docs), add a ledger row with a test that failed on the old code |
| Claiming done | `npm run verify` green on a committed tree; its `qa/runs/` report is the evidence. A skipped step is not proven |

Merging: `npm run merge:safe -- <pr>` for low-risk PRs (`qa/src/merge.ts`); anything else, deploys and family-server restarts wait for the parent.
QA background: `qa/README.md`, `docs/qa/playbook.md`, `docs/SPEC-qa.md`.

## Rules and enforcers

Enforcer syntax: `C<n>` (repo check in `qa/src/checks/`), `test: <file> :: <test name fragment>`, `planned: T<n>` (open task in `tasks/todo-qa.md`). Several are separated by `;`.

| Id | Since | Mistake that happened | Level | Enforcer |
|---|---|---|---|---|
| R1 | D13 2026-12-10 | Pages were called as functions, so every page's hooks ran inside App | check | C4 |
| R2 | D17 2026-12-10 | Route tests built servers from loadConfig({}) and wrote into backend/data | check | C3; test: backend/src/safety.test.ts :: refuses backend/data; test: backend/src/safety.test.ts :: refuses a TMPDIR inside the live data folder |
| R3 | T18 2026-12-10 | Child speech deltas were appended, but Seeduplex sends them cumulative | test | test: web/src/talk/captions.test.ts :: child ASR deltas are cumulative |
| R4 | D12 2026-12-10 | An impossible formula was marked instead of flagged as suspect | test | test: web/src/check/view.test.ts :: calculator-suspect item is unsure, not wrong |
| R5 | D14 2026-12-10 | Practice kept questions whose AI answer key disagreed with the calculator | test | test: backend/src/brain/practice.test.ts :: drops questions whose answer key disagrees with the calculator |
| R6 | D15 2026-12-10 | Cut-off questions were guessed instead of skipped | test, eval | test: backend/src/brain/grade.test.ts :: passes the skipped notes through; test: qa/src/evals/synthetic-set.test.ts :: two-step word problems, a cut-off question; test: qa/src/evals/compare.test.ts :: R6: a guessed cut-off question fails; test: backend/src/brain/prompts.test.ts :: T52b (R6): a question cut by the photo edge; test: qa/src/evals/baseline.test.ts :: T52 (R6): a guessed cut-off question fails whatever the noise band |
| R7 | smoke 2026-12-10 | DeepSeek read ">" as "<" with confidence 0.85 (a silent misread) | eval | test: qa/src/evals/synthetic-set.test.ts :: includes the ">" read as "<" case; test: qa/src/evals/compare.test.ts :: R7: a doctored replay with one extra silent misread; test: qa/src/evals/baseline.test.ts :: fails a run with one more silent misread (R7) |
| R8 | v0.2 review #1 | isHelpQuestion was too wide ("How are you?" counted as a help question) | test | test: backend/src/voice/tools/runner.test.ts :: review: "How are you?" |
| R9 | v0.2 review #2 | 怎么拼 accepted English words as pinyin | test | test: shared/src/pinyin.test.ts :: English words are not pinyin |
| R10 | v0.2 review #5 | A 1-based explain reply shifted every explanation | test | test: backend/src/brain/explain.test.ts :: numbered from 1 instead of 0 |
| R11 | v0.2 review #6 | Confirming a reading started a second paid explain call (n was in the key) | test | test: web/src/check/view.test.ts :: exKey ignores n |
| R12 | v0.2 review #8 | A cached re-check counted as an extra worksheet in the cost per sheet | test | test: backend/src/usage/summary.test.ts :: cached re-check) is not counted as a worksheet |
| R13 | v0.2 review #4 | Voice explained a reading she had already corrected | test | test: backend/src/voice/tools/sheet.test.ts :: a reading she has since corrected is not used |
| R14 | v0.2 review #7 | jv / jü did not equal ju | test | test: shared/src/pinyin.test.ts :: ['jú', 'jv2'] |
| R15 | T18 2026-12-10 | Closing voice right after a reply lost the last turn's bill (response.done arrives late) | test | test: backend/src/voice/seeduplex/provider.test.ts :: until the late response.done |
| R16 | D25 2026-12-10 | Any web page could call the paid APIs (no request guard) | test | test: backend/src/guard.test.ts :: rejects cross-site requests |
| R17 | CLAUDE.md | API keys must never leave backend config | check | C1; C2 |
| R18 | QA 2026-12-11 | Child photos, the DB or keys must never be committed | hook | test: qa/src/guard.test.ts :: refuses photos, audio and PDFs; test: qa/src/guard.test.ts :: refuses the DB |
| R19 | QA 2026-12-11 | A focused or skipped test silently shrinks the suite | check | C7 |
| R20 | QA 2026-12-11 | Comments used to explain a workaround away | check | C8 |
| R21 | T41 2026-12-11 | The guard blocked reading `git config core.hooksPath` as if it changed it (a false block gets guards disabled) | test | test: qa/src/guard.test.ts :: git config core.hooksPath && git status |
| R22 | P1 review #1 | A hook "ask" passed silently in bypass mode, so spend and merge were unguarded | test | test: qa/src/guard.test.ts :: an "ask" becomes "deny" when the session cannot ask |
| R23 | P1 review #2 | verify:done said PROVEN for empty, unnamed or wrong-kind evidence | test | test: qa/src/evidence.test.ts :: review #2: rejects a task with no ACs or only human ACs |
| R24 | P1 review #10 | Guards blocked harmless commands that only mentioned a danger (commit messages, heredocs, a quoted loop list); a false block gets guards switched off | test | test: qa/src/guard.test.ts :: review #10: allows %s |
| R25 | P1 review #7 | Quoted and refspec variants slipped past the push, hooks and spend rules ("main", HEAD:refs/heads/main, +main, -nm) | test | test: qa/src/guard.test.ts :: review #3 #7: denies the variant |
| R26 | P1 review #2 | verify:done accepted a cited test that only existed in the file, not one that ran and passed | test | test: qa/src/evidence.test.ts :: review #2: a test ref must match a test that passed in the same verify run |
| R27 | P1 review #6 | Harness changes (checks, guard, hooks, settings) could land without the parent seeing them | test | test: qa/src/evidence.test.ts :: review #6: a task that changed the harness |
| R28 | P1 review #13 | Any file under qa/fixtures/ counted as synthetic, so a real photo saved there could be committed | test | test: qa/src/guard.test.ts :: review #13: a fixture image is synthetic only if |
| R29 | T51 2026-12-11 | The two steps of a word problem (算式 / 答) share a question number, and the Lab keyed items by number alone: editing one step's label overwrote the other, and scoring compared 算式 with the 答 reading | test | test: shared/src/items.test.ts :: numbers the steps of a word problem; test: web/src/lab/view.test.ts :: T51b: editing one step of a word problem leaves the other step alone; test: backend/src/lab/score.test.ts :: T51b: the two steps of a word problem are scored apart |
| R30 | T53a 2026-12-12 | Practice hints gave the answer away after one wrong try (48 of 72 in her app, e.g. "8-4=4，4 分成 2 和 2，给 2 个") | test | test: shared/src/verify.test.ts :: T53c: a hint that gives the answer is removed; test: shared/src/hint.test.ts :: removes each hint that gives the answer; test: backend/src/brain/prompts.test.ts :: T53c: a practice hint points to the next step |
| R31 | T53b 2026-12-12 | The rubric judge passed the ≥ 80 % agreement gate (84 %) while catching none of the parent's 5 noes: she said yes to 83 of 88, so always-yes would score 94 % | test | test: qa/src/evals/judge.test.ts :: T53b (R31): a judge that says yes to everything is not a gate |
| R32 | T53b labels 2026-12-12 | Explanations crossed ten by counting one by one or reverse thinking (16 − 8: "数一数") instead of 凑十法 / 破十法 | test, eval | test: backend/src/brain/prompts.test.ts :: T53d: an explanation that crosses ten teaches; test: qa/src/evals/explain.test.ts :: T53d: a calculation that crosses ten is explained through 10 |
| R33 | P3 review #1 | `eval:` evidence passed for any file that existed (eval: README.md proved an eval AC) | test | test: qa/src/evidence.test.ts :: P3 review #1: eval evidence is a fresh eval log or eval.json |
| R34 | P3 review #2 | A replay was compared with the live noise band, so a replay with twice the silent misreads passed | test | test: qa/src/evals/baseline.test.ts :: P3 review #2: a replay is not widened at all |
| R35 | P3 review #3 | The judge gate could be passed by skipping the parent's hard noes (skipped cells were dropped) | test | test: qa/src/evals/judge.test.ts :: P3 review #3: a judge that skips the parent |
| R36 | P3 review #5 | The grading eval scored readings only; a right answer shown ✗ (wrong check or misread) was invisible to it | test | test: qa/src/evals/metrics.test.ts :: a right answer marked wrong is a wrong mark; test: qa/src/evals/compare.test.ts :: T52d: silent wrong marks may not rise |
| R37 | T55b 2026-12-12 | The guard blanked every quoted string of echo, printf and git log, including a quoted redirect target, so `echo x > "<live data>/tutor.sqlite"` was allowed (found by mutation testing) | test | test: qa/src/commands.test.ts :: denies a redirect into the data |
| R38 | T57 Codex 2026-12-12 | The pre-commit hook read git's quoted path names, so a photo with a Chinese file name passed the photo door | test | test: qa/src/hooks/pre-commit.test.ts :: refuses a photo whose name is not ASCII |
| R39 | T57 review 2026-12-12 | With QA_REUSE=1 the journeys drove any healthy server, so they could grade through paid models and write into her history | test | test: qa/e2e/identity.test.ts :: refuses a server whose child is not the synthetic seed |
| R40 | 2026-12-12 | A requested expression was reduced to its first operand, and correct representations were marked wrong | test, eval | test: shared/src/representation.test.ts :: accepts an addition expression; test: qa/src/evals/worksheet.test.ts :: flags the screenshot verdict |
| R41 | 2026-12-12 | Checking skipped the matching section and chat lost the original right-hand options | test, eval | test: backend/src/brain/matching.test.ts :: preserves the exact right column; test: backend/src/voice/tools/runner.test.ts :: recalls exact right-side options |
| R42 | 2026-12-12 | Worksheets repeated one template six times | test, eval | test: shared/src/practice-diversity.test.ts :: requires different 移多补少 unknowns; test: backend/src/brain/practice.test.ts :: retries a worksheet that only swaps numbers |
| R43 | 2026-12-12 | A spoken explanation continued without giving the child a turn | test | test: web/src/check/steps.test.ts :: waits for the child; test: backend/src/routes/learning.test.ts :: retries an unfinished answer |
| R44 | 2026-12-13 | Long lessons were clipped and the displayed date changed on every edit | test | test: backend/src/routes/notebook.test.ts :: round trips long lessons; test: backend/src/routes/notebook.test.ts :: filters all 45 records |
| R45 | 2026-12-13 | Asking about unanswered matching questions added incorrect attempts | test | test: shared/src/problems.test.ts :: an unanswered photo question; test: shared/src/problems.test.ts :: questions asked as text |
| R46 | 2026-12-13 | A worksheet was limited to one knowledge entry and six questions | test | test: backend/src/brain/worksheet.test.ts :: covers every selected topic; test: backend/src/brain/worksheet.test.ts :: supports fifty questions |
| R47 | 2026-12-13 | Parents could neither correct history nor relate a past mistake to a backfilled topic | test | test: backend/src/routes/attempt-management.test.ts :: edits one answer; test: backend/src/routes/notebook.test.ts :: links backfilled topics |
| R48 | B1 2026-12-13 | 大小 was marked wrong because the key was "size", although the instruction listed both languages | types, test, eval | test: shared/src/verify.test.ts :: B1 (R48): verifyItem keeps an accepted equivalent; test: web/src/check/view.test.ts :: B1 (R48): an edit to the other-language form; test: backend/src/voice/tools/sheet.test.ts :: B1 (R48): a corrected reading; test: backend/src/brain/prompts.test.ts :: B1 (R48): regrade sees the key; test: qa/src/evals/synthetic-set.test.ts :: T64 (R48) |
| R49 | B3 2026-12-13 | 聊一聊 ignored a photo's knowledge boxes and printed options and said it could not see them: grading had no place for them | types, test | test: backend/src/brain/parse.test.ts :: B3 (R49): keeps each question; test: backend/src/brain/grade.test.ts :: B3 (R49): passes the sheet notes; test: backend/src/voice/tools/sheet.test.ts :: B3 (R49): the voice tutor gets each question; test: backend/src/voice/tools/runner.test.ts :: B3 (R49): read_sheet_text returns; test: qa/src/evals/synthetic-set.test.ts :: T64 (R49) |
| R50 | B4 2026-12-13 | The voice tutor translated English questions into Chinese before reading them | test | test: backend/src/voice/persona.test.ts :: B4 (R50): English questions and options; test: backend/src/voice/tools/sheet.test.ts :: B4 B5b (R50, R52) |
| R51 | B5a 2026-12-13 | Reading questions one by one, the tutor stopped silently after each and had to be told to continue | test | test: backend/src/voice/persona.test.ts :: B5a (R51); test: backend/src/voice/tools/sheet.test.ts :: B5a (R51): every homework verdict; test: backend/src/voice/tools/practice.test.ts :: B5a (R51) |
| R52 | B5b 2026-12-13 | After a wrong answer the tutor re-read the question instead of saying why it was wrong and what to watch, in English first | test | test: backend/src/voice/persona.test.ts :: B5b (R52); test: backend/src/voice/tools/practice.test.ts :: B5b (R52); test: backend/src/voice/tools/sheet.test.ts :: B4 B5b (R50, R52); test: backend/src/brain/prompts.test.ts :: B5b (R52): an explanation of a wrong answer |
| R53 | B2 2026-12-13 | Video was asked for wherever the tutor teaches, but only 拍照读题 had it (behind a step she rarely reached) | test, journey | test: backend/src/routes/video.test.ts :: B2 (R53): with 视频小演示 off; test: backend/src/voice/tools/runner.test.ts :: B2 (R53): make_video starts; test: web/src/reading/VideoHelp.test.tsx :: B2 (R53): shows nothing until; test: backend/src/voice/tools/specs.test.ts :: B2 (R53): make_video is declared only |
| R54 | T69 2026-12-13 | A printed worksheet example could solve a question on the same sheet, and "familiar methods" defaulted on in the introduction but off in the prompt | test | test: backend/src/brain/worksheet.test.ts :: T69 (R54): a printed example; test: backend/src/brain/worksheet.test.ts :: T69 (R54): familiar methods are used by default |
| R55 | v0.6 review #1 | 聊一聊 kept making paid clips after 视频小演示 was turned off (the toggle was read once per conversation) | test | test: backend/src/routes/voice.test.ts :: re-reads 视频小演示 on every request; test: backend/src/voice/tools/runner.test.ts :: review #1: a clip refused |
| R56 | v0.6 review #2 | The model's accepted_answers could turn a wrong answer right (another printed choice, a case-only match, a toneless pinyin) | test | test: shared/src/verify.test.ts :: accepted list cannot turn a wrong answer right |
