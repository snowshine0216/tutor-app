# 喵老师 — AI homework tutor (family app)

A patient, playful AI tutor for one 7-year-old in Grade 1 (Chinese 人教版), covering Math, English and 语文. It reads her
paper worksheet, checks it, teaches by voice and makes interactive, printable practice. Family use only.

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
Voice (Doubao Seeduplex: reads text aloud and turns her speech into text) · brain (grading Qwen 3.8 Flash, practice DeepSeek
Flash; switchable in 设置) · calculator (`shared/src/verify.ts`) · memory (SQLite in the backend). There is no free voice chat.
In 讲给我听 and 帮我读懂 she speaks or types, the backend's text model answers and the voice reads the answer aloud. The
voice service never sees photos: the page grades them through `/api/grade`. Keep Doubao and Qwen behind one voice interface.
Read provider docs first (`docs/vendor/` for Doubao). Port from `reference/prototype.html` rather than reinventing.

## Where things go
```
shared/src/    calculator, shared types, skills          backend/src/  Fastify + node:sqlite: brain/ voice/ routes/ store/ video/ ...
web/src/       Vite + React pages                        backend/data/ git-ignored DB and photos (never in git)
docs/          specs SPEC-<topic>.md, how-to, vendor docs; docs/qa/ QA guides, release notes
tasks/         plan-<topic>.md and todo-<topic>.md for every spec (never in docs/)
qa/            harness: checks, evals, e2e journeys, fixtures, feature-map.yaml; qa/runs/ git-ignored evidence
.claude/skills/verify-tutor/   how to drive the app; features/README.md is the feature map source
```

## Commands
`npm run dev` (:8787 + :5173) · `npm test` · `npm run typecheck` · `npm run verify` · `npm run feature-map` ·
`npm run eval -- grading|practice` (free replay) · `npm run mutate` · `ALLOW_SPEND=1 …` only with the parent's budget.

For focused iteration use `npm run check:fast`. Full verification proves every correction guard from the test results and each check's own run, and checks offline evidence. [Verification and publication](docs/qa/trust-loop.md) describes the independent grade, proposed hosted policy and worktree hooks. Report unproven stages separately. The shared trust-loop `run`/`verify` gate (and `npm run checks:plan` / `checks:verify`) is report-only for Tutor until `fuzz` has a native command in `.trust-loop/adapter.json`; its FAIL/UNPROVEN result is reported separately and does not block closure, while `npm run verify`, `verify:done` and `merge:safe` remain the blocking gates.

Run `npm run blast` before choosing verification. It reads the reviewed Git base policy and reports Small, Medium or Large.
Every level runs static checks, typechecking, all unit tests, offline replay and build. Small runs the journeys of its one
affected page, when present. Medium and Large run all journeys and, locally, only the mutants of touched files (GitHub still runs touched sets on Medium and all five parts on Large). Missing
policy, paths or reach make the change Large, and a failed classification runs every mutation set locally. Use `npm run verify -- --full` to raise coverage. Main always verifies in full.
Medium and Large need task evidence and independent grading. Small can use `verify:done` without a task after its run passes.

## Which check when (before every commit)
| The change touches | Do this in the same commit |
|---|---|
| Any code | A failing test first (TDD), then `npm test` and `npm run typecheck` |
| A prompt text | A prompt test, then the free replay `npm run eval -- grading` or `-- practice`. If model behaviour is the point, add an eval case; a live run waits for the parent's budget |
| A bug seen on a real photo | Unit test + a synthetic look-alike in `qa/evals/grading/synthetic/` (generator + truth) + the original only in the ignored `qa/evals/private/`. Baselines change only with the parent |
| `shared/src/verify.ts`, `backend/src/brain/parse.ts`, qa gates or guard | `npm run -s mutate:selected -- <file>` locally (GitHub runs every set on Large, or `npm run mutate` for `--full`); every new survivor gets a test or a reason in `docs/qa/verification.md` |
| A page, button, route or setting | A step in a `qa/e2e/journeys/` spec, its `features/` file and README entry, then `npm run feature-map` (C6 and the export test fail otherwise). The feature map describes what the user can do today |
| A parent correction | Fix at the highest level (architecture → types → check → test → docs), add a guard on a test that failed on the old code |
| Claiming done | `npm run verify` green on a committed tree; its `qa/runs/` report is the evidence. A skipped step is not proven |

Merging: only the parent merges, because a merge now goes live. Agents run `npm run merge:safe -- <pr> --dry-run` only. Deploys and family-server restarts wait for the parent.
QA background: `qa/README.md`, `docs/qa/playbook.md`, `docs/SPEC-qa.md`.

## Correction guards

Every parent correction and review finding is a test (or static check) with a guard:
`it('title', { meta: { guards: ['R<n>.<k>'] } }, fn)`. `npm run guards` lists them and `npm run guards -- --next` gives the next
number. C5 compares them with the merge base: removing, moving or renaming a guard needs an entry in `qa/src/guards/changes.ts`,
which the parent commits. [`docs/qa/corrections.md`](docs/qa/corrections.md) holds the history up to R251 and is frozen: read it, add no rows.
