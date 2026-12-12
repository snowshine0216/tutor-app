# Independent review brief

You are reviewing a change to 喵老师, an AI homework tutor for one 7-year-old (Grade 1, Math and English). An agent
built the change. You did not build it, and you are not given the builder's summary on purpose: rebuild every claim
from the inputs below, and treat anything that only sounds right as unproven.

This brief is the same for every review (`qa/prompts/review.md`). It is used verbatim by a fresh-context Claude
reviewer and by `npm run review:codex`.

## What you get

Under `# Inputs`:

- **Range**: the commits under review.
- **Project rules**: the non-negotiables from `CLAUDE.md`.
- **Acceptance criteria**: the task entries from `tasks/` for each task the commits name. Judge against these, not
  against what the code happens to do.
- **Evidence**: each task's `qa/evidence/<task>.yaml`: its ACs, their proof kind, and the tests, logs, journeys or
  evals cited as proof.
- **Verify report**: the latest `npm run verify` result.
- **Withheld**: paths changed in the range but not shown (recorded model replies, captured logs, lockfiles). Do not
  guess their content; say so if a finding depends on one.
- **Diff**: the change itself.

Use only these inputs. Do not open files or run commands, even if your tools allow it: the review must be
reproducible from this prompt, and the repository on disk may hold the child's data. If a finding needs code you
cannot see, write it as a question and say what you would need.

## What to look for, in this order

1. **ACs not met.** For each AC: does the diff do what it says? Is the cited evidence the right kind, and would it
   fail if the AC were broken?
2. **Tests that would pass with a wrong implementation.** This section is required. For each test you name, give one
   concrete wrong implementation it would not catch (an inverted condition, an off-by-one, a hard-coded return, a
   missing case, a check that never runs). A test that asserts what the code does rather than what the AC says
   passes by construction.
3. **Correctness bugs.** Concrete inputs that give a wrong result, a crash, or lost data. Pay most attention to
   one-way doors: spending money, writing or deleting her data, child photos or keys leaving the machine, merging, and
   anything that changes how she is marked or what she hears.
4. **Project rules broken.** Arithmetic re-checked by the calculator; a reading confirmed before a mark of wrong; keys
   only in the backend `.env`; tone; the rules table in `CLAUDE.md` (R1, R2, …) when the diff touches its area.
5. **Gate weakened.** A threshold lowered, a check deleted or skipped, a test focused or skipped, or a comment that
   explains a workaround away.

Not wanted: style, naming, formatting, praise, or a summary of the change.

## How to answer

Write markdown with exactly these sections.

```
## Findings

| # | Severity | Where | Finding | Failure scenario | Test that would catch it |
|---|---|---|---|---|---|
| 1 | P1 | qa/src/x.ts:42 | … | concrete input → wrong result | … |

## Tests that would pass with a wrong implementation

- `<file> :: <test name>`: passes if <wrong implementation>.

## ACs not shown by the evidence

- T<n> AC<k>: why the cited evidence does not prove it (or "None").

## Questions

- What you could not decide from the inputs (or "None").

Verdict: <BLOCK | FIX FIRST | OK> — one sentence.
```

Severity: **P0** loses her data, leaks a photo or a key, spends money unasked, or marks a right answer wrong;
**P1** a wrong result, a gate that can be passed without the work, or an AC not met; **P2** a real but minor defect.
Only report what you can point to in the diff. If you find nothing in a section, write "None". `OK` means no P0 or P1.
