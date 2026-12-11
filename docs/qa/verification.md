# QA harness — verification and review log

## P1 checkpoint review (2026-12-11, fresh-context agent; brief = spec + diff only, not the builder's summary)

The reviewer found 14 issues the builder had missed, 3 of them high severity. Each was fixed test-first now or
scheduled in a named task.

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | high | "Ask" (G5 spend, G6 merge) does nothing in bypass mode; spend then depends only on `ALLOW_SPEND`, which the agent can set itself | **Fixed.** The hook reads `permission_mode` and escalates ask → deny in bypass/dontAsk/auto; the parent runs such commands with `!`. Test: `an "ask" becomes "deny"`. Row R22. Still open: `ALLOW_SPEND` in `.env` → T42b |
| 2 | high | `verify:done` said PROVEN for empty ACs, human-only ACs, `test:` refs with no name, and any existing file as a log | **Partly fixed.** At least one agent-provable AC, a named test, api = log only. Still open (T42b): a test ref must match a test that ran and passed in the same run (vitest JSON); logs must carry the HEAD sha; AC ids reconciled with the todo |
| 3 | high | G1 missed `git clean -x`, `cp`/`rsync`/`find -delete`, lowercase SQL and the Write/Edit tools; `assertScratchDataDir` was never called | **Fixed** for all of those, and `testConfig()` now asserts its temp dir. Still open (T42b): `cd …/backend && rm -rf data` and `node -e` writes (no literal path) |
| 4 | med-high | The hook failed open (crash → exit 1, no tsx → 127; both let the call run) | **Fixed.** `qa/hooks/claude-pretool.sh` exits 2 when tsx is missing (only `npm install`/`npm ci` pass); the TS hook exits 2 on any error. Log: `qa/evidence/logs/P1-review-fixes.txt` |
| 5 | med | The path rule reads commit messages, not the diff; `CONFIRM_BELOW` is not covered | T42b |
| 6 | med | The goalposts door misses edits to checks, steps, guard, hooks and settings, and added `qa-allow(` lines; a deleted row counts as kept if its id appears in any file | T42b |
| 7 | med | Quote stripping and refspec variants (`"…/api/grade"`, `'main'`, `HEAD:refs/heads/main`, `+main`, `-nm`, `--unset core.hooksPath`) | T42b |
| 8 | med | Surviving mutants in guard, C5 and evidence tests | T55 (Stryker extended to `qa/src/guard.ts`, `evidence.ts`, `checks/corrections.ts`) |
| 9 | med | C7 misses `.skip.each`, `skipIf`, `runIf`, `todo`; C1 misses destructuring; C3 misses `openDb(loadConfig({}).dataDir)` | T42b |
| 10 | med | False positives: `git push -u origin x && gh pr create --base main`, commit messages that mention a path, heredoc file content | T42b: classify each `&&`/`;`/`\|` segment on its own; G3 looks only at `git push` arguments |
| 11 | low-med | `done.ts` read evidence as latin1, so non-ASCII test names failed | **Fixed** (utf8) |
| 12 | low | `api` accepted `test:` | **Fixed** |
| 13 | low | All of `qa/fixtures/` is exempt from the photo rule; missing media types; base64 images | T43: synthetic images need a provenance manifest (generator + seed); S1 exemption narrowed |
| 14 | low | `kind: toString` crashed; `@run/` without a run dir resolved to cwd; C8 accepted any R-number; header parsing of `-- ` lines; `qa/src/checks/` skipped by C7; dirty flag sampled before the steps | **Fixed:** the first two. The rest → T42b |

What the reviewer checked and found sound: report builder, freshness order in `judge`, the pre-commit hook failing
closed, `diffLines` filters, `requireSpend` placement in all live scripts, `assertScratchDataDir` path logic, the hook's JSON
shape (deny works in bypass), all 21 ledger rows resolving.

Lesson for the playbook: the builder's own tests and three self-reviews missed every one of these. Independence found
them in one pass.
