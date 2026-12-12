# qa — how agents prove their work in this repo

Spec: `docs/SPEC-qa.md`. Reasoning behind every rule: `docs/qa/concepts.md`.

## The one command

```
npm run verify      # repo checks → typecheck → test → mutate → build → journeys; writes qa/runs/<time>-<sha>/report.{json,md}
```

The journeys (J1–J9, about 30 s) run on the fake-mode server in installed Chrome. Their screenshots, videos and traces go
into the run's `e2e/` folder, and `report.md` links them per journey. Port 8788 must be free (stop a `launch.sh` instance first).
Check C6 fails when a nav tab or an `/api` / `/ws` route is missing from `.claude/skills/verify-tutor/features/README.md`.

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
npm run eval:labels                           # the parent's yes/no sheet qa/evals/practice/labels.yaml (T53b, H2)
ALLOW_SPEND=1 npm run eval:judge -- --mode live --budget 1   # the other family judges the sheet; agreement with the parent
npm run eval:judge -- --from qa/runs/<judge run>/replies.json   # free: re-read a judge run
# The judge gates only with ≥ 20 labelled cells, ≥ 80 % agreement, kappa ≥ 0.4 and half the parent's noes caught (R31).
```

Practice checks (report only, no gate yet): six questions, levels never go down, every answer equals the calculator's,
numbers within the skill's range, the skill's operation, no duplicates, a printable tip with true examples, three
choices for English and 语文, and a hint that does not give the answer. Explanation checks: 3–6 short sentences (● dots
not counted), every calculation true, the answer not in the first sentence but at the end, a hint without the answer.
Reports of the real set quote her homework: they stay in `qa/runs/` (git-ignored); evidence logs keep the table only.

## Independent review (docs/SPEC-qa.md Rule 3)

```
npm run review:codex                          # Codex reviews origin/main...HEAD → qa/reviews/<branch>-codex.md
npm run review:codex -- <base> --out qa/reviews/T54-codex.md   # a narrower range (a task's commits)
npm run review:codex -- --prompt-only > prompt.md   # the same prompt, for a fresh-context Claude reviewer
```

The brief `prompts/review.md` is written once and used verbatim by both reviewers. The prompt is the brief plus the
range's task entries from `tasks/`, their `qa/evidence/*.yaml`, the latest verify report, the CLAUDE.md
non-negotiables and the diff; never the builder's summary. Recorded model replies, captured logs and lockfiles are
named, not sent. The script refuses the whole range, sending nothing, if it changes a photo, recording or PDF outside
the synthetic folders, the DB, `backend/data`, `.env`, binary bytes, a pasted image or a key-like line. Codex runs in
an empty temp folder with a read-only sandbox and is told to use the prompt alone; its sandbox can still read the
disk, so the brief is what keeps it off the repository.

## Mutation testing (docs/SPEC-qa.md Rule 3.3)

```
npm run mutate        # ≈ 30 s: shared/src/verify.ts (fails below 85 %), then parse.ts and the gate files (reported)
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
