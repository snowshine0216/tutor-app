# T57 fresh-context review: P4 (ae3e3ef..6ddd45f)

Reviewer: a fresh-context Claude subagent given only `npm run review:codex -- ae3e3ef --prompt-only` (244 KB),
2026-12-12. Reply verbatim below.

---

## Findings

| # | Severity | Where | Finding | Failure scenario | Test that would catch it |
|---|---|---|---|---|---|
| 1 | P1 | qa/src/commands.ts:33 (`blank`) | The R37 fix keeps a quoted string only when it directly follows `>` + spaces. Every other quoted write target of a message program (git log/show, echo, printf, gh) is still blanked — the same bug class as R37. | `git log -1 --output="backend/data/tutor.sqlite"`: the quote follows `=`, gets blanked to `""`, nothing left in the view names the data path → guard allows a command that truncates her DB. `echo x >\| "backend/data/tutor.sqlite"` (noclobber override): `\|` sits between `>` and the quote, so `(>\s*)?` does not match and the target is blanked (whether the redirect detector still sees `>\|""` depends on code not in the diff). | Add to `commands.test.ts :: denies a redirect into the data`: `git log --output="backend/data/x"`, `git show --output='backend/data/x'`, `echo x >\| "backend/data/a"` → deny G1. |
| 2 | P2 | qa/src/checks/pages.ts:6 (`CALLED_NAME`) | The widened C4 still misses common TypeScript spellings of the R1 bug: `!` between `]` and `(` breaks the match, the `(?<![\w.$])` lookbehind skips member calls, and a parenthesised call is not matched. | `return Page ? PAGES[path]!() : <Placeholder …/>` (non-null assertion on a `Record` lookup), `Pages.Check()` (namespace import), `(PAGES[path])()` all pass C4 — only J3's 60 s timeout catches them, the very blind spot T56b was meant to close. | ledger.test case: `PAGES[path]!()`, `Page!()`, `Pages.Check()` are flagged. |
| 3 | P2 | qa/src/checks/pages.ts:6 | False positives: any no-argument call of a capitalised global anywhere in `web/src/*.tsx` is now a C4 failure. | `const id = Symbol();`, `const s = Date();` or `throw Error();` in a component fails verify at checks; a false block is how guards get switched off (R24). | `T56b: allows …` with `Symbol()`, `Date()`, `Error()` (the current case only has `String(n)`, which has an argument). |
| 4 | P2 | qa/src/guard.ts:63 (`BARE_KEY`, now also used by pre-commit S3 via `looksLikeKey`) | The "identifiers are not keys" rule only holds for identifiers without digits: an unquoted 20+ char identifier mixing letters and digits after `token`/`secret`/`api_key` counts as a key. | `const secret = hmacSha256OfPayloadBody;` or `token: TOKEN_REFRESH_INTERVAL_MS_30` → pre-commit refuses the commit (S3) and review:codex refuses the whole range. | `review-codex.test.ts :: r3 #1` should-pass cases with digit-bearing identifiers. |
| 5 | P2 | tasks/todo-qa.md:265 | T55b was inserted above T55's existing line "Done as T55a (QD12). Freshness tax… Proposal: … the parent decides", so that line now sits inside T55b's block. | `taskBlock` hands T55a's open proposal to reviewers as part of T55b's acceptance criteria (it appears so in this prompt), and it is lost from T55's entry; a pending parent decision is easy to lose. | none — move the line back under T55. |
| 6 | P2 | HANDOFF.md:4 | The handoff (the state ledger) contradicts the tasks/evidence. | It says "T56 done (H1 open for the parent)" but T56.yaml has H1 signed; "T56b proposed, needs the parent" but todo-qa.md says the parent said yes and it is done; "Next: T57 …, T55b" but T55b is ticked. The next session resumes from the wrong state. | none (docs). |
| 7 | P2 | qa/src/review-codex-cli.ts:108 | `codex exec -s read-only` can still read the whole disk, including `.env` and `backend/data`; the privacy screen only covers what is put into the prompt. Recorded in qa/README.md, but the T54 H1 sign-off text does not name it. | Codex disobeys the brief and `cat`s a file outside its empty folder; its bytes go to the provider with no screen in the way. | none (design) — ask the parent to sign off on this specific risk, or run Codex in a sandbox that blocks those reads. |

## Tests that would pass with a wrong implementation

- `qa/src/steps.test.ts :: T55c: mutation testing runs inside verify` — passes if `mutate` runs after `build` or `e2e`; AC1 says "before the build", but the test only asserts "after test".
- `qa/src/evidence.test.ts :: a task with no todo entry is a problem` — passes if `task-verdict.ts` hard-codes `todo: { found: true, kinds: [] }`; the test hands `judge` its `todo` directly, and the I/O that computes it (readdir of `tasks/`, `taskBlock`, `acceptKinds`) is untested.
- `qa/src/evidence.test.ts :: acceptKinds reads the proof kinds in parentheses` — passes if an Accept line wrapped onto an indented second line loses its kinds: only lines starting `- Accept:` are read, so a wrapped `(api)` is never reconciled.
- `qa/src/selftest-files.test.ts :: … the pageFor variant C4 used to miss` (cited for T56b AC1) — passes if C4 never flags `pagefor-inline`; it only checks the list of file names.
- `qa/src/checks/ledger.test.ts :: T56b: flags optional calls of a page` — passes if `PAGES[path]!()` and `Pages.Check()` are missed (finding 2).
- `qa/src/checks/ledger.test.ts :: T56b: allows hooks, methods, constructors and calls with arguments` — passes if C4 flags `Symbol()`/`Date()` (finding 3).
- `qa/src/commands.test.ts :: denies a redirect into the data` — passes with the current `blank`, which keeps a quoted target only after a bare `>`; `>|` and `--output=` targets are still blanked (finding 1).
- `qa/src/commands.test.ts :: commands nested four deep are still read` — passes with the cap failing open; a fifth `$(…)` around `rm -rf backend/data` is allowed (the gap is recorded, but no test pins the current behaviour for the parent to see).
- `shared/src/verify.test.ts :: a blank answer is not verified as wrong` — passes if `verifyItem`'s early blank return does not trim; only `''`/`undefined` are tested, so a whitespace-only `' '` would reach the new `wrongType` and be marked `careless` instead of `blank`.
- `qa/src/review-codex.test.ts :: r3 #1: … identifiers are not` — passes if `BARE_KEY` flags digit-bearing identifiers (finding 4).

## ACs not shown by the evidence

- T55c AC2: `log: @run/report.md` must be a verify run at HEAD; the only report is PASS at ee8889a, not the reviewed head 6ddd45f. The same holds for every `test:` reference — none is shown against a run at the reviewed head (and the head commit itself changes a review-codex test).
- T56b AC2: cites `qa/evidence/logs/T56-selftest.txt` (withheld). The T56 table in docs/qa/verification.md says "5 of 5 caught" and HANDOFF says T56b is still "proposed", so nothing shows a run including the sixth seed `pagefor-inline`; if the log predates the `pages.ts` change it is also stale for T56b.
- T56b AC1 ("no new finding on the current tree"): no evidence cites this directly; it only follows from the verify PASS at ee8889a.
- T55b H1 and T56b H1: no evidence (both left for the parent), yet T55b is ticked as done.
- T57: no `qa/evidence/T57.yaml` and no review table yet (task still open).
- T41, T42c, T42d, T48: only their logs were re-captured in this range, all withheld; cannot confirm.

## Questions

- `shared/src/verify.ts:93`: does `verifyItem`'s early return for blank answers use `String(student_answer ?? '').trim()`? If not, removing the `'blank'` fallback changes what she sees for a whitespace-only answer. I need to see `verifyItem`.
- `qa/src/commands.ts:24`: is `INTERPRETERS` used anywhere other than the heredoc body-kind check (e.g. piping into `source /dev/stdin`/`. /dev/stdin`, xargs, or `-c` bodies)? If so, dropping shells/`source`/`.` from it is not dead-code removal; a test like `ls backend/data | source /dev/stdin` → deny would settle it.
- Is a heredoc body (`git commit -F - <<'EOF' … > "backend/data/x" … EOF`) part of the `raw` that `blank` sees? If yes, a commit message quoting the R37 bug is now denied — an R24 false block.
- How are unquoted `git log/show/diff --output=backend/data/x` handled by G1 (code not in diff)?
- `selftest-cli.ts`: does verify continue after `checks` fails? If so, the `test-live-data` seed's `loadConfig({})` test really runs with all of `process.env` except `ALLOW_SPEND`/`QA_REUSE` — can any variable in that environment point the config at her live data folder?
- What does the withheld `T56-selftest.txt` contain (six seeds, at which commit)?

Verdict: FIX FIRST — the R37 fix still lets a quoted write target past the guard when it isn't immediately after `>` (`--output=`, `>|`), so writing her data remains an open one-way door; the rest are P2 gaps.
