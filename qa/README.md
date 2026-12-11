# qa — how agents prove their work in this repo

Spec: `docs/SPEC-qa.md`. Reasoning behind every rule: `docs/qa/concepts.md`.

## The one command

```
npm run verify      # repo checks → typecheck → test → build → journeys; writes qa/runs/<time>-<sha>/report.{json,md}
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
