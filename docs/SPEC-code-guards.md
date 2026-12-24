# Code guards replace the corrections ledger (guards plan, Order 1)

Task **T109**. Source: [plan-verification-guards.md](../tasks/plan-verification-guards.md), section 1 and delivery Order 1.
Task list: [todo-code-guards.md](../tasks/todo-code-guards.md). Reviewed base: `main` at `4c9fc8e` (PRs #27–29).

The original freeze at R230 now includes the corrections merged through R251. R231 has the same delivery-record test on both branches. T109’s local IDs R232–R245 are now R252–R265 so the merged ledger keeps its numbers.

## 1. Problem

A correction is recorded three times: a Markdown row, a JSON binding of exact test names, and the test itself. The first two
are bookkeeping, and they caused at least four failed full verify runs in T107. They also protect too little: removing a row
together with its binding yields zero problems, and nothing compares the candidate with the reviewed base.

Measured on `7fec21d`: 230 rows, 475 test groups and 6 check citations, 548 memberships over 527 distinct file/title pairs
in 148 test files. R1, R17, R19 and R20 are enforced by static checks only. R2 uses a check and tests. The plan's older
counts (155 IDs, 307 groups) predate T107; parity is computed from the files, never from a number in prose.

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | A guard is declared on the executable test: `it('title', { meta: { guards: ['R111.1'] } }, fn)`. | `meta` is native in vitest 5 and is written to the JSON results, so the same key is read from source and from the run. No dependency or helper |
| D2 | The key is `R<n>.<k>`: correction ID plus a case number that never changes or gets reused. One test may carry several keys. | Titles can then be edited under review without losing identity |
| D3 | A test whose title is not one plain string (`it.each`, a loop, a template) also declares `cases: [...]`, its exact expanded titles. | Dropping one parameter row must fail by name |
| D4 | A static check declares `guards: ['R1.1']` on its `Check` object. | Same key space, same extractor |
| D5 | Journeys declare `annotation: { type: 'guard', description: 'R71.8' }`. The extractor accepts this form now; binding journeys to corrections is Order 3a. | Native in Playwright. Avoids a second syntax later |
| D6 | Declarations are read with the installed Babel parser, never by importing or by regular expression. A comment or a string elsewhere is not a guard. | Plan, "What CI compares" |
| D7 | The mistake narrative is not carried over. Git history keeps it. | Plan: do not recreate it in another file |
| D8 | A rename, move or removal needs an entry in `qa/src/guards/changes.ts` (`from`, `to` or `null`, `reason`, `decision`). Adding an entry is an S4 change. Only a new entry excuses anything. An entry already in the base is spent: it stays as written, and a key it gave up is never declared again. | A PR cannot approve its own exception, and an old one cannot be used twice |

## 3. Rules

**Extract** (`qa/src/guards/`), from file text only. Problem findings: duplicate key, malformed key, non-literal `guards` or
`cases`, empty `cases`, repeated case, missing callback, a callback with no assertion, a dynamic title without `cases`, and
`guards` metadata on anything that is not a recognized test or check.

**Compare** with the merge base of `HEAD` and `origin/main`, read from Git:

- every base key exists in the candidate with the same file, describe path, title and cases, or has a reviewed change entry;
- a surviving key whose test no longer contains **any** of its base assertions fails (the body was replaced);
- a key that lost some base assertions is printed as a note for the reviewer, not a failure;
- any other change to the callback prints the note `body changed`. Layout and comments do not count. A callback passed
  by name is read from the same file;
- `changes.ts` is read from both trees as text. An entry whose content is already in the base excuses nothing;
- a base duplicate counts unless a valid new change entry excuses its key and the candidate has no problem for that key;
- removing or editing an entry that is in the base fails;
- a key that a base entry removed or renamed to another key fails if it is declared again;
- only one new entry may use a key as `from`. Base entries do not count, so a key can be renamed again later;
- a new entry that renames a key to another key fails while the old key is still declared;
- no resolvable base is UNPROVEN and fails, as C10 does today;
- when the base still has the ledger and no guards, the legacy rows and bindings in the base are the obligations.

**Prove** from native results: each key has exactly its declared cases, each reported once, in the declared file, with status
`passed`. Missing, extra, duplicate, skipped and wrong-file results fail by key. Check keys need the check's own recorded
execution, not one shared "checks passed" flag. Output is per key in the run's `corrections.json`.

A guard cannot detect every weakened assertion. R111 therefore gets targeted mutations: disabling the adapter guard and the
reducer guard separately must each be killed by that layer's own R111 test.

## 4. Consumers that change

C5 (`checks/corrections.ts`), C8 (cited IDs must be real guards), S4 in `guard.ts` (removing or editing a guard declaration,
adding a change entry), `verify.ts`, `correction-proof.ts`, `grade-context.ts`, `acceptance.ts`, `review-codex-cli.ts` (keeps
Non-negotiables), `context/world.ts` and `context/resolve.ts` (guards by file), the `check-*.ts` report bridge, `check:fast`,
Stryker's file list and the tests of each. `npm run guards` lists keys and prints the next free correction ID. Signed
verdicts and historical documents are not edited.

## 5. Bash guard gaps (from the T107 handoff)

The Bash guard stops mistakes, not someone deliberately trying to get around it. Known gaps are listed in
`docs/qa/verification.md` (parent decision, 2026-12-23).

Reproduced on `7fec21d` with `classifyCommand`: all of these are allowed today.

- **Variables:** `X=backend/data; rm -rf $X`, `X=backend; rm -rf $X/data`, `export X=…; rm -rf "${X}"`,
  `for d in backend/data; do rm -rf $d; done`.
- **Ancestors:** `rm -rf backend`, `rm -rf .`, `rm -rf *`, `mv backend /tmp/x`, `find . -delete`,
  `rsync -a --delete /tmp/e/ backend/`. The handoff listed only `rm -rf *`; the gap is any recursive destroyer aimed at a
  parent of `backend/data`.

Rules: a literal assignment is carried to later segments of the same command and expanded before classification. An unknown
variable keeps today's result, so `rm -rf "$TMP"` stays allowed. A recursive destroyer is denied when its target, or a match
of its glob, is an ancestor of a protected folder in the working directory's checkout. `rm -rf node_modules`, `rm -rf qa/x`,
`rm *.log`, `rm -f *` (not recursive) and reads stay allowed. Preserve earlier denials of destructive commands.
The parent approved allowing demonstrated harmless false positives on 2026-12-23. For example,
`env -u rm echo backend/data` removes a variable from the child environment and prints a path.
R265.4 pairs this allowance with a required denial of `env -u rm rm -rf backend`.
The parent also authorized on 2026-12-23 deferring pre-existing non-regression shell-parser corner cases
(already allowed on the merge base and not listed above) to follow-up rounds, as documented in `docs/qa/verification.md`.
A leading `~` expands to the home folder. The base treated it as a missing component, refusing
`cd ~/x && cd ../y && npm ci 2>&1` and missing the ancestor in `rm -rf ~/<checkout>`.

A command too large to follow is refused, because a hook that times out does not block. Each call has a work budget
(`bash-memo.ts`), counted in units and never in time: segments per folder and view, nested commands, folder entries and
matches, path length times components, glob backtracking and command length. The budget is 300,000 units, about half a
second of work and three times the most that any of 23,452 real commands used. When it runs out the decision is a G1
deny that asks for the command to be split. Reading a command takes time in proportion to its length, because no count
of units can bound a pattern that is quadratic (`bash-linear.growth.test.ts`).
A command nested in more than four others (`$( )`, backticks, `-c`, `eval`, a heredoc to a shell) is not read, and is
refused the same way.
A command after `&&` or `||` may not run: once its chain ends, the values and folders from before it stay possible.
A wrapper (`sudo`, `env`, `xargs`, `nice`, `exec`, `time`, `stdbuf`, `timeout`) is read past its options and their values.
What earlier commands leave behind (variables, open subshells) is charged each time it is copied.

## 6. Delivery

| Slice | Content | Depends on |
|---|---|---|
| G1 | Extract, compare and prove as pure modules with tests | none |
| G2 | Bash guard gaps | none, parallel with G1 |
| G3 | Migration tool, annotation of all bound tests and checks, one-time parity test | G1 |
| G4 | Switch every consumer; ledger files frozen, read only by parity | G3 |
| G5 | Disposable-repo acceptance test with no ledger, and the R111 mutations | G4 |
| G6 | **Cutover, waits for the parent:** delete both ledger files, the migration tool and parity; update the remaining docs | G1–G5 merged, shared runner |

G1–G5 are one PR and leave both ledger files in place. G6 is a separate PR because deleting ledger rows is an S4 change only
the parent commits, and the plan requires the shared trust-loop runner to accept code guards first. It does not yet:
`bootstrap.mjs` still searches for Markdown ledgers (`~/.agents` at `2b815bf`).

**Not in scope:** the extra journey and replay proofs for R61, R88, R94, R113 and R114 (Orders 2 and 3a, which build that
binding), T108, live spend, new dependencies, baselines and gates.

## 7. Criteria

| Id | Kind | Yes if |
|---|---|---|
| EXTRACT | unit | Every malformed declaration in section 3 is reported by key and file, and a comment or string never counts as a guard |
| BASE | unit | Removing a key, moving it to another test, dropping one case or replacing the body fails by key against the base, and an unchanged control passes |
| PARITY | unit | Every base ledger membership (ID, file and test name) is declared exactly. Extra guards are allowed only on other rows of the same table test, as an added layer of a fully covered correction, or for corrections newer than the highest ledger ID (R251) |
| NOLEDGER | unit | In a disposable repository with no ledger files and hooks off, deleting R111's guard and its test together fails and names R111 |
| PROOF | unit | A missing, skipped, duplicate or wrong-file result fails its own key in verify and in grade preparation |
| MUTANT | unit | Each R111 mutation is killed by its own layer's guarded test, and the clean control passes |
| BASH | unit | Every command listed as a gap in section 5 is denied, every listed control is allowed, and destructive commands denied by the base stay denied. Only demonstrated harmless false positives may become allowed |
| H1 | human | The parent approves decisions D1–D8, the frozen ledger and the C3 exception for exact case names in `meta.cases` |
