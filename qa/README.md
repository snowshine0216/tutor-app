# qa — how agents prove their work in this repo

Spec: `docs/SPEC-qa.md`. Reasoning behind every rule: `docs/qa/concepts.md`.

## Setup and safety

Follow the [Mac prerequisites](../README.md#verify-changes). See the [portable playbook](../docs/qa/playbook.md)
for the reasoning and [scorecard](../docs/qa/scorecard.md) for the results.

In a standalone clone, `npm run setup:hooks` enables the local commit guard. Check the effective path with
`git config --get core.hooksPath` and verify that its `pre-commit` is executable. Linked worktrees can share Git
configuration. If the shared path is missing, use `git -c core.hooksPath=.githooks commit` in this checkout.
Keep private worksheets, databases and credentials out of commits. Keep external reviews suspended.

## The one command

```
npm run verify      # repo checks → typecheck → test → mutate → build → journeys; writes qa/runs/<time>-<sha>/report.{json,md}
```

J3 uses Poppler (`pdfinfo` and `pdftotext`, installed with `brew install poppler` on macOS or `apt-get install poppler-utils` on Linux) to verify both A4 pages and their contents.
The journeys (J1–J13) run on the fake-mode server in installed Chrome, keeping each spec file together on one worker
(three workers locally, two when `GITHUB_ACTIONS=true`, one with `QA_REUSE=1`; `QA_WORKERS` may only lower the count).
Each worker gets its own fresh fake server, port and temp `dataDir`, and `global-setup.ts` checks every server before any
journey starts. Their screenshots, videos and traces go into the run's `e2e/` folder, and `report.md` links them per
journey. Full verification reserves one distinct free port per worker (never 8787) and passes them via `QA_PORTS`.
Standalone journeys use `QA_PORT` (8788 by default) and the following ports.
Check C6 fails when a nav tab or an `/api` / `/ws` route is missing from `.claude/skills/verify-tutor/features/README.md`.
Check C11 fails when a test compares elapsed wall-clock time (`Date.now()` / `performance.now()` or a local alias subtracted and compared); use `shared/src/test-growth.ts` (CPU time), fake timers, or the test timeout instead.

The [verification map](../.claude/skills/verify-tutor/features/README.md) is the source for
[feature-map.yaml](feature-map.yaml). Run `npm run feature-map` after changing journey entries, Playwright steps
or journey evidence. The export lists the covering spec, steps, routes and observable result. An empty
`acIds` means no task evidence file currently cites that journey. The test suite rejects stale exports.

Exit 0 means every step passed. A step that was skipped counts as not proven. A report from a tree with uncommitted
changes says so and is not accepted as evidence. Commit first, then run `verify`.

## Proof kinds: what "good" looks like

| Kind | Good looks like |
|---|---|
| `unit` | A named test that fails on the old code and passes now |
| `api` | A recorded request and response from a running server on fake providers, or a command's real output |
| `ui` | `journey: <J-id> :: <step>` (or `:: video`): a step of a journey that passed in the verify run at HEAD, at iPad 820×1180, with zero console errors |
| `eval` | An eval report that meets the gates against the committed baseline |
| `review` | Findings from an independent reviewer (fresh context or Codex), each resolved or rejected with a reason |
| `human` | Owned by the parent and never claimed by an agent |

## Layout

- `src/report.ts`: pure report builder; `src/journeys.ts`: journey rows from Playwright's JSON; `src/verify.ts`: the runner;
  `src/steps.ts`: the gate's steps.
- `runs/`: git-ignored run output. `runs/latest` holds the path of the last run.

## Evals (model quality; docs/SPEC-qa.md Rule 2)

```
npm run eval -- grading                       # free: the committed synthetic replies through today's parse + calculator
npm run eval -- grading --set real --data <dataDir>   # free: her labelled Lab photos' recorded runs (read-only)
npm run eval:compare -- qa/runs/<run>/eval.json       # against qa/evals/baselines/ under qa/src/evals/gates.ts
npm run eval -- practice --data <dataDir>     # free: the app's own practice and explain calls, deterministic checks (T53)
npm run eval -- practice --from qa/runs/<run>/replies.json   # free: a live practice run, re-checked
ALLOW_SPEND=1 npm run eval -- practice --mode live --skills all --sets 3 --budget 2   # costs money: the parent runs it
npm run eval -- retrieval                       # free: does the right knowledge note reach the prompt? (F08; her private cases if present)
npm run eval -- retrieval --from qa/runs/<run>/replies.json   # free: a live note-pick run, replayed
ALLOW_SPEND=1 npm run eval -- retrieval --mode live --repeats 3 --budget 4   # costs money: the parent runs it ([--cases f] [--private-cases f])
npm run eval -- worksheets                      # free: the committed 知识库/学习情况 worksheet replies (qa/evals/worksheet/), re-checked (T69)
npm run eval -- worksheets --from qa/runs/<run>/replies.json   # free: a live worksheet run, re-checked
ALLOW_SPEND=1 npm run eval -- worksheets --mode live --budget 1.5   # costs money: several topics, count, difficulty, requirements, sections, selected mistakes
npm run eval -- explain                         # free: replay the committed 20-question explanation recording (T148)
npm run eval -- explain --mode estimate         # free: print expected cost of the live explain eval run
ALLOW_SPEND=1 npm run eval -- explain --mode live --budget 2   # costs money: the parent runs it once
npm run eval -- understand --mode estimate      # free: print expected cost of the live understand eval run (T151)
ALLOW_SPEND=1 npm run eval -- understand --mode live --budget 2   # costs money: the parent runs it once
npm run eval -- understand --from qa/runs/<run>/replies.json   # free: a live understand run, re-checked
npm run eval -- long-page --mode estimate       # free: print expected cost of the live long-page eval run (T159)
ALLOW_SPEND=1 npm run eval -- long-page --mode live --budget 1    # costs money: the parent runs it once
npm run eval -- long-page --mode replay         # free: replay qa/evals/long-page/replies.json (or --from <file>)
npm run eval:labels                           # the parent's yes/no sheet qa/evals/practice/labels.yaml (T53b, H2)
ALLOW_SPEND=1 npm run eval:judge -- --mode live --budget 1   # the other family judges the sheet; agreement with the parent
npm run eval:judge -- --from qa/runs/<judge run>/replies.json   # free: re-read a judge run
# The judge gates only with ≥ 20 labelled cells, ≥ 80 % agreement, kappa ≥ 0.4 and half the parent's noes caught (R31).
```

Retrieval: the offline run prints the keyword search (the fallback) as information and replays the note picks in
`qa/evals/retrieval/replies.json`, a live run's committed `replies.json` (made-up cases only). Only a `--cases` run, a set
without a recording, is information alone.
The offline retrieval gate fails when the committed recording is absent or has no made-up records; it lacks one of the 3 repeats, or in a repeat a record or a case that has a recorded prompt; a case with a recorded prompt is no longer asked; it holds a record no case uses (labelled other than made-up, of a removed case or one not asked, a second one for the same case and repeat, or a repeat other than 1 to 3) or a record without exactly one call; it misses the bar; a made-up case did not use its recorded pick (fallback or not asked) or did not get the notes its reply names; today's pick prompt differs from the recorded one; or a scripted pick of none, or of two notes in a given order, does not give exactly those notes. It does not check the app's time limits (only a recorded reply slower than the 10 s call limit fails it) or that the app's routes use the picker: unit tests, route tests and J1 do. It does not check a used record's model name or extra fields, or further JSON after the first answer of its reply. It compares the committed files with each other, so a deliberate edit that keeps them consistent still passes and shows only in the diff, for example a case removed with its records and hash, a repeat copied over another, a reply changed to a right answer, or a case listed twice.
`private-replies.json` stays in `qa/runs/`. A changed case question, note title or note body needs a new recording.
A live run writes `prompts.json` (the sha256 of each pick prompt) beside `replies.json`; commit both. The first one was
made from the code of the recording's commit (9af2635): each case of its `cases.json` through its `chooseForItems` and
`notePicker` with a fake provider, hashing the prompt that provider received; HEAD gave the same 30. The `long-note` entry
is made the same way from one synthetic note longer than the prompt offers (`longNotePrompt` in `retrieval-jobs.ts`),
because no made-up note is long enough to show what is cut. The scripted picks are in `retrieval-probes.ts`.
The bar: per 10 cases at most one missed right note and one unrelated note, and no note where nothing fits. Nothing fits
only when a case has neither `right` nor `alsoFine` notes; a case with only `alsoFine` notes passes with none or one of them.
A case's `oneOf` (two or more notes) counts as one right note, found by any of them; none of them is unrelated.

Practice checks (report only, no gate yet): six questions, levels never go down, every answer equals the calculator's,
numbers within the skill's range, the skill's operation, no duplicates, a printable tip with true examples, three
choices for English and 语文, and a hint that does not give the answer. Explanation checks: 3–6 short sentences (● dots
not counted), every calculation true, the answer not in the first sentence but at the end, a hint without the answer.
Reports of the real set quote her homework: they stay in `qa/runs/` (git-ignored); evidence logs keep the table only.

## Independent review (docs/SPEC-qa.md Rule 3)

The parent suspended external reviews on 2026-12-12 (T57 C4-7). Keep prompts local. The read-only sandbox
can read files outside the prompt, including family data. Resume only after verifying stronger filesystem isolation.

```
npm run review:codex -- --prompt-only > qa/runs/prompt.md
```

The brief `prompts/review.md` is written once and used verbatim by both reviewers. The prompt is the brief plus the
range's task entries from `tasks/`, their `qa/evidence/*.yaml`, the latest verify report, the CLAUDE.md
non-negotiables and the diff; never the builder's summary. Recorded model replies, captured logs and lockfiles are
named, not sent. The script refuses the whole range, sending nothing, if it changes a photo, recording or PDF outside
the synthetic folders, the DB, `backend/data`, `.env`, binary bytes, a pasted image or a key-like line.

## Mutation testing (docs/SPEC-qa.md Rule 3.3)

```
npm run mutate        # shared/src/verify.ts (fails below 85 %), reading mutants, parse.ts and the gate files
npm run -s mutate:part -- qa-1   # one hosted mutation part; others: rest, qa-2, qa-3, qa-4 (QA_MUTATE_ELSEWHERE=1 skips mutate in verify, leaving ok: false)
```

Configs: `shared/`, `backend/` and `qa/stryker.config.json`. Each runs from the repo root, because TypeScript 7 has no
JS API for Stryker's tsconfig rewrite and a workspace sandbox would lose `../tsconfig.base.json`. Each copies an
allow-list into `.stryker-tmp/` and never copies `.env`, the child's data folder or `qa/runs`. Survivors are in
`qa/runs/mutation/*.json` (git-ignored). A survivor is either a missing test (add one) or an equivalent mutant (list
it in `docs/qa/verification.md`). A static mutant (a value built when the module loads) can survive a test that
does catch it, because vitest keeps the module cached. Check it by applying the mutant by hand.

## Verifying the verifier (docs/SPEC-qa.md Rule 3.6)

```
npm run verify:selftest                         # ≈ 15 min: every seeded bug must make verify fail at the right step
npm run verify:selftest -- --only compare-flip  # one seed (≈ 2.5 min)
```

Each `selftest/<name>.patch` seeds one known bug. Its header gives the bug (`# bug:`), the verify step that must
fail (`# step:`) and the text that step's output must contain (`# expect:`, one or more). For each seed the script
makes a throwaway git worktree at HEAD, clones `node_modules` into it, applies the patch and runs the whole
`npm run verify` there. The seed counts as caught only if that step failed and named every expected text. A failure
somewhere else counts as escaped. The seeded runs never see `.env` or `ALLOW_SPEND`. Their reports are kept in
`runs/selftest/<run>/`. A seed that no longer applies fails `src/selftest-files.test.ts` in normal verify, so it
gets refreshed before it silently stops testing anything.

## Agent scorecard

[The scorecard](../docs/qa/scorecard.md) covers each task with a `qa/evidence/T*.yaml` file. It measures
the coding workflow and has no effect on task verdicts, merge eligibility or tutor quality gates.

- Run `npm run scorecard` to regenerate from the recorded evidence and Git history.
- Run `npm run scorecard -- --check` for a read-only comparison with the committed Markdown.
- After running `npm run verify` on a new task, use `npm run scorecard -- --collect`. Commit the resulting
  `qa/evidence/scorecard/first-runs.json` and Markdown together. The archive contains only the revision,
  timestamp and result. Step output and screenshots stay local.

Collection uses each task's commits and unnamed follow-ups (QD13 and QD15). Only normal, clean verify reports
in `qa/runs/<timestamp>-<sha>/` qualify. The earliest available attempt wins, even if a retry passed at the same
revision. Missing local history cannot establish the first-ever attempt. A documented earlier failure can be
recorded under `earlyFailures` in [history.yaml](evidence/scorecard/history.yaml) with its source and timestamp.

Link a standalone report from a review AC as `review: qa/reviews/<name>.md`. Number its findings consecutively
under `## Findings`, or write `None.` there. Multiple references to the same file count once. A single-task
review defaults to the citing task. For a multi-task report, list the primary task for each finding in order
under `owners` in history.yaml. P1–P3 predate these files and use the numbered checkpoint records there.
A count measures observations, including duplicates across reviewers and findings rejected with reasons.

For a bug discovered after a task was done, add a line such as `escape: T45` to the repair commit body.
Use the original task ID even if the repair has its own ticket. Each commit counts once per tagged task.
An ordinary fix without this tag adds nothing to the count.
