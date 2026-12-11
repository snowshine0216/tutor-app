# qa — how agents prove their work in this repo

Spec: `docs/SPEC-qa.md`. Reasoning behind every rule: `docs/qa/concepts.md`.

## The one command

```
npm run verify      # typecheck → test → build → repo checks → journeys; writes qa/runs/<time>-<sha>/report.{json,md}
```

Exit 0 means every step passed. A step that was skipped counts as not proven. A report from a tree with uncommitted
changes says so and is not accepted as evidence. Commit first, then run `verify`.

## Proof kinds: what "good" looks like

| Kind | Good looks like |
|---|---|
| `unit` | A named test that fails on the old code and passes now |
| `api` | A recorded request and response from a running server on fake providers, or a command's real output |
| `ui` | Journey screenshots at iPad 820×1180 for each state the AC names, plus zero console errors; video for flows |
| `eval` | An eval report that meets the gates against the committed baseline |
| `review` | Findings from an independent reviewer (fresh context or Codex), each resolved or rejected with a reason |
| `human` | Owned by the parent and never claimed by an agent |

## Layout

- `src/report.ts`: pure report builder; `src/verify.ts`: the runner; `src/steps.ts`: the gate's steps.
- `runs/`: git-ignored run output. `runs/latest` holds the path of the last run.
