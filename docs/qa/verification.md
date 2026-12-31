# QA harness — verification and review log

**Corrections (T109):** a correction is now a test with a guard. [corrections.md](corrections.md) is frozen. The dated sections below describe the harness as it was then.

## P1 checkpoint review (2026-12-11, fresh-context agent; brief = spec + diff only, not the builder's summary)

The reviewer found 14 issues the builder had missed, 3 of them high severity. Each was fixed test-first now or
scheduled in a named task.

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | high | "Ask" (G5 spend, G6 merge) does nothing in bypass mode; spend then depends only on `ALLOW_SPEND`, which the agent can set itself | **Fixed.** The hook reads `permission_mode` and escalates ask → deny in bypass/dontAsk/auto; the parent runs such commands with `!`. Test: `an "ask" becomes "deny"`. Row R22. T42b: `requireSpend` refuses `ALLOW_SPEND` from `.env`, and the hook denies Write/Edit to `.env` (G7). |
| 2 | high | `verify:done` said PROVEN for empty ACs, human-only ACs, `test:` refs with no name, and any existing file as a log | **Partly fixed.** At least one agent-provable AC, a named test, api = log only. T42b: a test ref must match a test that ran and passed in the same verify run (`tests.json` from vitest JSON); a log carries its commit (`npm run evidence:log`) and goes stale when a task file changes after it. Open: AC ids reconciled with the todo → T55 |
| 3 | high | G1 missed `git clean -x`, `cp`/`rsync`/`find -delete`, lowercase SQL and the Write/Edit tools; `assertScratchDataDir` was never called | **Fixed** for all of those, and `testConfig()` now asserts its temp dir. T42b: `cd` and the hook's `cwd` are followed; `node -e` / python writes, `| xargs rm`, `| sh` and heredocs fed to an interpreter are read |
| 4 | med-high | The hook failed open (crash → exit 1, no tsx → 127; both let the call run) | **Fixed.** `qa/hooks/claude-pretool.sh` exits 2 when tsx is missing (only `npm install`/`npm ci` pass); the TS hook exits 2 on any error. Log: `qa/evidence/logs/P1-review-fixes.txt` |
| 5 | med | The path rule reads commit messages, not the diff; `CONFIRM_BELOW` is not covered | **Fixed (T42b).** The task diff runs from before its first commit (or `since:`) to HEAD; a `CONFIRM_BELOW =` change in source needs an eval AC |
| 6 | med | The goalposts door misses edits to checks, steps, guard, hooks and settings, and added `qa-allow(` lines; a deleted row counts as kept if its id appears in any file | **Fixed (T42b), QD9.** Added `qa-allow(Cn):` markers need the parent's commit; rows are kept only within the same file; any other harness change needs a `human` AC in `verify:done` (reviewed, not blocked) |
| 7 | med | Quote stripping and refspec variants (`"…/api/grade"`, `'main'`, `HEAD:refs/heads/main`, `+main`, `-nm`, `--unset core.hooksPath`) | **Fixed (T42b).** `qa/src/shell.ts` tokenizes; G3/G4 read git arguments, G5/G6 read program and arguments |
| 8 | med | Surviving mutants in guard, C5 and evidence tests | T55 (Stryker extended to `qa/src/guard.ts`, `evidence.ts`, `checks/corrections.ts`) |
| 9 | med | C7 misses `.skip.each`, `skipIf`, `runIf`, `todo`; C1 misses destructuring; C3 misses `openDb(loadConfig({}).dataDir)` | **Fixed (T42b).** Multi-line destructuring is still not seen by C1 |
| 10 | med | False positives: `git push -u origin x && gh pr create --base main`, commit messages that mention a path, heredoc file content | **Fixed (T42b).** Each segment is classified on its own; message programs (`git commit`, `gh`, `echo`) and heredocs written to files are not commands; a heredoc fed to python or node is read as code |
| 11 | low-med | `done.ts` read evidence as latin1, so non-ASCII test names failed | **Fixed** (utf8) |
| 12 | low | `api` accepted `test:` | **Fixed** |
| 13 | low | All of `qa/fixtures/` is exempt from the photo rule; missing media types; base64 images | **Fixed (T43).** A media file under a synthetic folder must be listed with its sha256 in that folder's `MANIFEST.json` (written by the generator); more media types; base64 images pasted into text |
| 14 | low | `kind: toString` crashed; `@run/` without a run dir resolved to cwd; C8 accepted any R-number; header parsing of `-- ` lines; `qa/src/checks/` skipped by C7; dirty flag sampled before the steps | **Fixed:** the first two in 670ebcd, the rest in T42b (C8 needs an existing row; diff headers only before `@@`; checks scan `qa/src/checks/`, with its tests scanned by C7 and C5; dirty sampled before and after the steps) |

What the reviewer checked and found sound: report builder, freshness order in `judge`, the pre-commit hook failing
closed, `diffLines` filters, `requireSpend` placement in all live scripts, `assertScratchDataDir` path logic, the hook's JSON
shape (deny works in bypass), all 21 ledger rows resolving.

Lesson for the playbook: the builder's own tests and three self-reviews missed every one of these. Independence found
them in one pass.

## T42b (2026-12-11): hardening, and what it showed

- Twelve of the fourteen findings are now closed with a red-first test each (rows R24–R27 in `CLAUDE.md`). #8 (mutants) → T55; #13 (fixture provenance) → T43.
- The new rules caught their builder three more times, all false positives found in real use and fixed at the rule:
  - G6 denied a `for` loop whose quoted list *mentioned* `gh pr merge`. G5/G6 now read the program and its arguments, not text.
  - The new S4 marker rule refused a commit whose *test title* contained the marker's name. It now matches only the form that silences a check, `qa-allow(C<n>):`.
  - G1 read a Python heredoc (a docs edit whose strings quoted a `cd` and `rm`) as shell. Bodies fed to a shell are commands; bodies fed to python, node or sqlite3 are code, checked for a data path plus a write.
- The stricter gate made every P1 task NOT PROVEN until its logs were re-captured with a commit header, and each got a `human` AC for the harness review (QD9). That is the gate working: the old evidence could not show which code it was about.
- Lesson: every guard needs should-pass tests taken from real usage (the agent's own daily commands), not only attack cases. All three false positives came from real commands; none came from the review.

## T42c–T43 (2026-12-11): two more lessons

- **A green-looking chain hid a red gate.** After T43 the agent chained `verify | grep '^# verify'` with `&&`: grep succeeded on the word FAIL, so a log recording the failure was committed. Root cause: T43 was committed without re-running typecheck after the last file was written. Fixes: evidence re-captures now run as a `set -e` script that checks verify's own exit code, and the next commit only lands after `npm run verify` passes. Same lesson as the P1 `| cut` log: read exit codes, not printed words.
- **Freshness was too strict to live with.** A log went stale when any file changed since the task began, so every later task staled every earlier log (a T43-only file staled T41's guard log). It now goes stale only when a file the task itself committed changes again (`ownPaths`). A guard change still stales the guard log, which is the point.

## Parent sign-offs (2026-12-11, T42d)

- **T41 AC4 seen.** In a default-mode Claude session, `ALLOW_SPEND=1 npm run test:live -- qwen` showed the G5 permission prompt and the parent declined it. Run in the parent's own terminal earlier, the hook did not fire at all, because hooks only see Claude's tool calls. That run spent nothing because the worktree has no `.env`.
- **Harness reviewed (option B).** The parent reviewed commands, merge rules, the commit door, the evidence gate and QD9/QD10 locally. The H1 ACs of T38–T43 carry the sign-off.
- **How a sign-off is recorded (QD11).** A `parent: <date> <what was seen>` line goes under the human AC. The agent types it, so merge:safe never counts it, and T42d's own H1 (this rule) waits for the P1 PR.

## T44 (2026-12-11): the first journey

- **J1 was green on its first run, so it was broken on purpose.** `itemClass` was changed to never return `unsure`, the web app was rebuilt, and J1 failed at step 3 ("Expected: 1, Received: 0"). Then the code was restored. This was observed, not captured as a log: the mutation dirties the tree, and the log header would record that.
- **The screenshots were read, not just counted.** `03-readings` shows item 2 (7 + 6, read as 12) in yellow. `05-explanation` shows the scripted explanation and its hint, so the explanation came from `/api/explain`, not from the grade reply.
- **The doctor trusted a stale log.** After cleanup it reported the temp dataDir as "ok" from the old `server.log`. It now also checks that the folder exists.
- **Recording video needs Playwright's ffmpeg** (1.4 MB, `npx playwright install ffmpeg`). Chrome itself is the installed one.

## T45 (2026-12-11): the journeys found a real bug

- **J2 failed 2 of 3 runs with `net::ERR_FILE_NOT_FOUND` in the console.** The journey recorded failed requests and showed a revoked `blob:` URL. When a read-aloud is cut off by the next one ("我先读一遍…" then "全对"), `playBlob` revoked the old clip's URL while the `<audio>` element was still loading it. Sound was unaffected, but the console error was real. Fix: revoke a clip's URL only once the element has moved on to the next clip. J2 then passed 10 of 10 repeats (log). Unit tests could not see this: it lives in the browser's media pipeline.
- **The console bar paid off on its first day.** Without `expect(errors).toEqual([])`, J2 would have been green and flaky only in the console.
- **TDD slip:** the scripted-reply files were written before their server tests. The tests were then shown red by hiding the two files, and green with them.
- **Red checks:** J3 with the answer key's page break removed → 1 page (red). J1's had been done in T44.

## T55a (2026-12-11): two rules about what a task owns

- **QD12 (parent agreed):** dependency manifests no longer stale earlier logs.
- **QD13 (agent decision):** right after QD12, `verify:done T45` said T45 "changed the harness". Its diff ran from its first commit to HEAD, so it included T55a's gate change. Now a task's diff is its own commits plus unnamed follow-ups. Ending at the task's last commit was not enough: re-capture commits mention tasks in passing ("…after T44").
- **The guard blocked an edit script again.** A Python heredoc wrote files and mentioned the main checkout's data folder in a sentence. G1 cannot tell prose from a path inside code, so the sentence was reworded. Kept conservative on purpose, since code bodies are not parsed.

## T46 (2026-12-11): parent pages

- **The commit door caught a key look-alike.** `DEEPSEEK_API_KEY: 'fake-…'` in `qa/e2e/server.ts` was refused by S3. The placeholders are now built from the backend's `KEY_VARS`, so no line pairs a key name with a value. The rule stayed as it is.
- **Shared server, shared state.** J9 passed alone and failed in the full run (58 calls, not 24). The expected counts now come from the API, so the journey compares the screen with the server in any order.
- **Cancelled font loads.** Navigating away cancels Google Fonts requests (`net::ERR_ABORTED`). These are no longer counted, but every other failed request still is. Side note for the parent: the app loads fonts from Google, which may be slow or blocked in China; it falls back to system fonts.
- **Red check:** J7 with grading hard-wired to Qwen fails at step 4 (the ledger shows `fake-qwen`).
- **Seen, not asserted:** in 识别测试, the 逐题对比 header columns do not line up with the body columns.

## T47 (2026-12-11): voice journeys

- **A real mic, end to end.** `getUserMedia` returns a WebAudio stream that plays a synthetic child line, so the page's own capture, resampling and voice WebSocket (`/ws/check-talk`, `/ws/read-understand`) run. Only the voice model is scripted. Headless Chrome needs `--disable-audio-output`, or its audio clock never starts and the mic sends silence.
- **The fake voice listens.** It finds utterances by loudness (ended by 700 ms of quiet) and picks a script from the length of the first line. It answers from the tool results it gets back, so a wrong tool result changes what the tutor says.
- **What is "saved" needed care.** `/api/summary` de-duplicates homework by question, so the total rose by 1, not 5, because the seed has the same questions. The journey now counts `/api/attempts` rows by `ts`. `/api/attempts?result=all` is rejected: leave `result` out.
- **J5's "nothing saved" check is weak on its own.** No sheet was checked in that chat, so nothing could be saved anyway. The real check is the reply: the scripted tutor says `这个字读 tián` only when `record_attempt` returned `not_an_answer`.
- **Red checks:** without the relay's `tools?.flush()`, J4 saw 0 attempts instead of 5. With the help-question check disabled, J5's caption read `我们先把题目读一读。`.
- **Synthetic audio needed a guard change.** S1 only knew `images` in a MANIFEST. It now also reads `files`, and the WAVs went through the real pre-commit hook. This is a harness change, so T47 has a human AC.

## T48 (2026-12-11): the map is checked, and verify drives the app

- **C6 found a mistake on its first run.** The J8 entry named `/api/models`; the route is `/api/brain/models`. C6 checks both ways: every
  tab and route must be in the map, and everything the map names must exist. The first run on the real repo gave 14 findings.
- **Eleven routes are not driven by any journey.** Rather than mention them in passing (which C6 would have counted as covered), they
  now sit under "Not driven yet", each with what a journey would have to do: regrade for 语文/English, deleting a standard answer,
  the grading and read-aloud caches, 测试连接, and the 调用记录 detail, photo, replay and clear. This list is the honest coverage gap.
- **C6 is path-level, not method-level.** `/api/cache` covers both GET and DELETE. Good enough to stop a new route landing unmapped;
  not a claim that every method is driven.
- **The first verify with C6 broke an older test.** A file set with no map made C6 report "map missing" even with nothing to cover.
  It now speaks only when there are tabs or routes.
- **verify now drives the app.** The journeys run after the build (about 30 s; the whole gate about 36 s) and write into the run's
  `e2e/` folder. `report.md` links each journey's video, trace, end screenshot and step screenshots, so one run proves tests and UI.
  Red check: with `itemClass` never returning `unsure`, verify failed at test and e2e, and the report showed J1 and J2 failed.

## T49 (2026-12-11): the synthetic grading set

- **The pictures had to be looked at.** The first render passed every test and was still wrong: the word problems ran off the right edge
  (a model could fairly call them cut off, against the truth file), the signs sat after the ○ instead of inside it, and the tilt moved
  each answer up to 24 px because it was drawn in a corner of the layer that was rotated. Tests check the truth; only looking checks the photo.
- **The calculator checks the truth file.** Marks are written by hand in the generator; `truth.ts` recomputes every math mark. A flipped
  mark fails with the item and both verdicts.
- **Determinism is tested, not assumed.** The set test runs the generator into a temp folder and compares bytes with the committed set.
  It needs python3, Pillow and the macOS Chinese fonts (the family Mac); without them it fails, by design, rather than skipping.

## Checkpoint P2 review (2026-12-11): 12 findings → T48b

A fresh-context reviewer read the P2 diff with no access to my conclusions. It confirmed four findings by running the real
functions on edge inputs.

- **#3 (fixed) I reported something false.** The T47 lessons said the WAVs went through the pre-commit hook. They never did:
  `.gitignore` has `*.wav`, so `git add -A` skipped them silently and J4/J5 would fail on any fresh checkout. A narrow exception now
  admits `qa/fixtures/audio/*.wav` only; S1 still checks each against the MANIFEST (an unlisted WAV was refused when re-tested).
  Lesson: "the hook accepted it" proves nothing about a file that was never staged; check `git ls-files`.
- **#1 (fixed) ui evidence was any existing file.** `screenshot: package.json` passed. A ui AC now names a step of a journey that passed
  in the verify run at HEAD (`journey: J4 :: 4 confirmed-by-voice`), the same rule as tests (R26).
- **#2 (fixed) a focused or skipped journey passed verify.** `forbidOnly`, C7 over `.spec.ts` with `fixme`/`fail`, and verify fails the e2e
  step unless every journey passed and every journey id in the map ran (red: J9 renamed → "J9 is in the verification map but did not run").
- **#5 #11 (fixed) shared state.** `QA_REUSE` leaked into verify; verify now strips it and picks a free port. J7 puts the model back and
  J8 removes its standard answers, so both repeat on one server.
- **#6 (fixed) C6 was easy to satisfy.** Wildcards are refused (J9's `/api/usage/*` was hiding three routes, one of them called by no page);
  routes are found with any receiver and quote style.
- **#7 (fixed) stale logs ignored unnamed follow-ups.** A log is now judged against the task's whole diff. The old test had locked the bug in.
- **#10 (fixed) J5's "nothing saved" could not fail.** It now asks its help question while item 2 of a checked sheet waits for an answer;
  disabling the help check makes a fifth row appear (red), not just a different caption. A side lesson: an unconfirmed reading is never saved.
- **J7** took the newest grade row, which could be J6's; it now looks for a row made after its own action.
- **#12 (fixed)** doctor.sh now requires the dataDir to be under the system temp folder; two docs claimed a grading cache that is off by default.
- **Parent decisions (2026-12-11, "agree"):** QD14 `qa/e2e/`, `qa/fixtures/` and the skill are harness; QD15 a commit names its tasks only
  right after `type(scope): `; QD16 the commit door regenerates staged synthetic media and compares bytes. Live probe: a non-generated image
  plus its own hash in the MANIFEST was refused. Residual: a change to a generator itself is caught only by the parent's review of
  `qa/fixtures/` (QD14); `qa/evals/grading/make-set.py` is outside the harness list.

## T50 (2026-12-11): eval metrics and compare

- **Silent misread is counted per blank:** a wrong reading at confidence ≥ `CONFIRM_BELOW` (0.75). A wrong reading below it is asked
  about ("对吗？"), so it lowers accuracy but is not silent. A reading with no confidence counts as asked (as `needsConfirm` does).
- **A failed run** counts its blanks as missed and its cost, but not its latency (as `lab/score.ts` does).
- **Agreement** is measured only on cases run more than once; otherwise it is `null`, not 100%.
- **The doctored replay** (one ">" read as "<" at 0.85 in one of three repeats) fails twice: silent misreads rise from 0.0% to 6.7%,
  and accuracy falls 6.7 points. The same misread at 0.6 fails on accuracy only.
- **The thresholds are the parent's.** `qa/src/evals/gates.ts` is a gate file (S4), so `compare` takes them as a parameter. Proposed
  content for the parent to commit with `QA_APPROVED_GATE_CHANGE=1` (values from the spec; the accuracy band is revisited with the
  measured noise in T52):

  ```ts
  import type { Gates } from './compare';
  export const GATES: Gates = { accuracyDrop: 0.03, silentMisreadRise: 0, guessedSkipped: 0, confirmRateRise: 0.1 };
  ```

## T51 (2026-12-11): eval runner

- **Replay is the default and is free.** A live run writes every call's raw reply (and each provider error) to
  `replies.json`; replay feeds them back through `gradePhoto`, so today's parse and calculator code is measured over real
  model output with no photo and no network. Replay prices the calls at today's rates.
- **Live is guarded in order:** the estimate is printed from the model names alone (3,000 tokens in, 5,000 out per call,
  a little above the Lab's averages), then `ALLOW_SPEND=1` on the command line and the budget are checked, and only then
  are keys read. The run stops before the next call once the spend reaches `--budget`. The Claude hook already asks
  before `--mode live`.
- **The real set stays where it is (QD4).** The Lab database is opened read-only, and the photos are read only on this
  Mac: to name them (sha256 of the photo, as the trace page does), and by a live run. Lab runs link to a label by that
  name, before or after labelling. The two runs saved with a fixture id predate the kept reply text, so the fixture id
  alone would have found nothing to replay.
- **Lab labels have no parts.** A label is one model's item list in order (`truthFromColumn`), so a two-step question
  is two items with the same n. `metrics` pairs them by n and order when a truth has no parts. Before this, the real
  replay showed 38 % accuracy and 2 silent misreads per model; after, 94–100 % at high effort and none.
- **Pre-existing Lab bugs found, not fixed (product, not harness):** `setAnswer` edits every item with the same n, so
  editing one step of a two-step label overwrites the other; `lab/score.ts` scores by n only. Her labels are intact.

## T51b (2026-12-11): Lab word problems

- **Root cause:** the Lab used the question number as an item's identity in four places (label editor, scoring,
  model comparison, table). A word problem's 算式 and 答 share a number. One rule now lives in `shared/src/items.ts`
  (number plus order, or number plus step name when the label has names), and the eval metrics use it too.
- **Proof:** unit tests per place, and J10 on a new synthetic sheet-5 (two word problems, one 答 misread). On the old code
  J10 fails at its first step (3 rows instead of 5).
- **Ordering trap:** 准确率汇总 averages every re-run on the journey server and cannot be cleared, so J10 is scripted to
  the same 80% as J8. A sheet scored differently would make J8's check depend on which journey ran first.
- **The Lab check in the T51 log** compares the Lab tables and photos, not whole files. During the re-capture she was
  using the app (voice, a grade, 2 attempts at 19:10–19:13), so the WAL grew; a reader also updates `tutor.sqlite-shm`
  (SQLite's read marks). The eval cannot write: it opens the database read-only (`cases.test.ts`).

## Checkpoint P3 review (2026-12-12): 15 findings → T53e (13), T52d (2)

A fresh-context reviewer read the spec, the P3 ACs and evidence, and the P3 diff (c8cd8ce^..01b39b5), with none of my
conclusions. It confirmed 14 findings by running the real functions on edge inputs. I re-read the two high ones in the
code before fixing; each fix has a test that failed first.

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | high | `eval:` evidence passed for any existing file (eval: README.md) and was never stale | **Fixed** (R33): a captured log or a run's eval.json, checked for freshness; recorded data under qa/evals/ only alongside one |
| 2 | high | A replay was widened by the live noise band (DeepSeek: 6.4 / 10.6 points), so doubled silent misreads passed; the band (single repeats) was also applied to a 3-repeat average | **Fixed** (R34, parent 2026-12-12): replay never widened; live widened by band ÷ √repeats. The P3 doctored log still fails both doctored replays and passes the undoctored one |
| 3 | med | The judge gate could be passed by skipping the parent's noes (skipped cells dropped from every statistic) | **Fixed** (R35): a skipped cell is not caught; coverage below 100 % blocks the gate |
| 4 | med | A guessed cut-off question was found by number only; a renumbered guess counted as `extra` (ungated) | **Fixed**: on a sheet with a cut-off question, any reading the truth cannot place is a guess. The stored synthetic replies still replay to 0 guesses |
| 5 | med | Marks are never measured: a wrong `check` marking her right answer wrong is invisible | **T52d** (parent 2026-12-12) |
| 6 | med | T52b AC2 claimed "nothing else got worse"; DeepSeek synthetic silent misreads went 7 → 13 | **Fixed**: AC and baseline report reworded (+4.2 points, inside band ÷ √3 = 6.1) |
| 7 | med | judge-cli: a typo in --mode took the live path; `--budget 1O` (NaN) disabled the budget stop | **Fixed**: `parseJudgeArgs` refuses both; `liveRefusal` refuses a non-positive budget |
| 8 | low | Failed calls lower the silent misread rate and are not gated | **T52d** |
| 9 | low | eval:compare passed vacuously when the run left out a baselined model | **Fixed**: a baseline with no run row fails |
| 10 | low | A drop of exactly 3 points failed (0.9 − 0.87 > 0.03 in floating point) | **Fixed**: compared with a 1e-9 margin |
| 11 | low | Hint rule missed "答案是 4" when 4 is also an operand, full-width ８ / ＋, and flagged 第1步 | **Fixed**: NFKC, explicit answer phrases, 第N步 excluded |
| 12 | low | make-ten did not read `?` as a blank | **Fixed** |
| 13 | low | A practice reply with more than six questions raised no finding | **Fixed** |
| 14 | low | The real-set practice report printed her homework; only a hand-written `sed` kept it out of logs | **Fixed**: the real set's report keeps the table; findings stay in eval.json (git-ignored) |
| 15 | low | Baseline report counted blanks over 3 repeats as one pass | **Fixed**: "47 blanks × 3 repeats" |

Tests the reviewer named as passing with a wrong implementation now have the missing cases: the exact-gate boundary,
null verdicts in agreement, a renumbered cut-off guess, replay vs live widening, a partial run, `eval:` evidence that is
any file, and more than six questions.

## T54 (2026-12-12): the reviewer brief, and three Codex rounds on its own script

`npm run review:codex` sends the brief (`qa/prompts/review.md`) with the range's task entries, evidence, verify report,
CLAUDE.md rules and diff to `codex exec` in an empty temp folder. Its first job was reviewing itself: three rounds on
`ae3e3ef...HEAD`, saved verbatim in `qa/reviews/T54-codex.md`, `-r2.md` and `-r3.md` (each about 35–40 k Codex tokens). Every
fix has a test that failed first. CLI-level tests run the real script on throwaway repos with a stub codex that
records whether it was called and what it was sent.

The lesson of round 1: I screened one diff and then sent different bytes (renames collapsed, context lines unscreened,
whole files added afterwards). The fix that closed the class: screen the final prompt itself (`promptRefusals`), and make
the screened and the sent diff the same command.

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | P0 | A tracked `.env` renamed to `notes.txt` was screened as a rename, sent as an addition | **Fixed**: `--no-renames` everywhere; the `.env` side is refused by path (CLI test with a key-free `.env`, so the path rule alone must catch it) |
| 2 | P0 | A key in an unchanged context line was not screened but was sent | **Fixed**: every diff line is screened |
| 3 | P0 | The brief (working tree), rules and evidence went into the prompt unscreened | **Fixed**: `promptRefusals` over the final prompt; the brief is the one committed at HEAD |
| 4 | P0 | `"OPENAI_API_KEY": "sk-proj-…"` and `data:image/jp2` passed both matchers | **Fixed** in `guard.ts` (pre-commit gets it too) |
| 5 | P1 | Git's quoted display names were read as paths | **Fixed**: `-z`, `core.quotePath=false` |
| 6 | P1 | `Binary files … differ` and NUL bytes in a text-forced hunk passed | **Fixed**: a binary file that is not a listed synthetic fixture, and any NUL, refuses the range |
| 7 | P0 | A cut-off git output (ENOBUFS) would be screened as if whole | **Fixed**: `checked()` throws unless git exited 0 |
| 8 | P1 | A file literally named `*.json` pulled the withheld lockfile in as a pathspec | **Fixed**: `--literal-pathspecs` |
| 9 | P1 | Task entries were looked up in the working tree, not the reviewed head | **Fixed**: `git ls-tree` at head |
| 10 | P0→P2 | `--out` through a symlink would overwrite its target | **Fixed** (refused). Severity overstated: nothing creates such a link |

Round 2 (on the round-1 fixes):

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | P0 | `data:image/png;name=x;base64,` passed | **Fixed**: parameters allowed in the matcher |
| 2 | P0 | Lowercase `"api_key": "<opaque>"` passed | **Fixed**: `QUOTED_KEY` (quoted value, so `token = makeToken()` stays allowed) |
| 3 | P1 | Any media under a synthetic folder was trusted by its folder (R28 again) | **Fixed**: listed with its sha256 in the folder's MANIFEST at the reviewed head |
| 4 | P1 | `diff.noprefix=true` hid a binary notice | **Fixed**: `--src-prefix=a/ --dst-prefix=b/` |
| 5 | P1 | A reply moved out of `qa/evals/` was sent; `npm-shrinkwrap.json` was sent | **Fixed**: `*.replies.json` anywhere and every lockfile withheld (moves: round 3 #5) |
| 6 | P1 | A blank line inside a task entry cut off its Accept line | **Fixed** |
| 7 | P0 | A refusal message could print the key it found (in a file name) | **Fixed**: messages are redacted |
| 8 | P0 | The save wrote through a hard link; a symlink swapped in during the run was followed | **Fixed**: temp file + rename |
| 9 | P1 | `qa/reviews/archive → qa/reviews-copy` passed the prefix check | **Fixed**: `reviews + sep` |

Round 3:

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | P0 | YAML `api_key: <unquoted opaque>` passed | **Fixed**: `BARE_KEY` (letters and digits, ≥ 20, not followed by `(`) |
| 2 | P0 | A percent-encoded data URL (`%69VBOR…`) passed | **Rejected**: deliberate evasion, not an accident. Every committed line already passed the same matchers at pre-commit; this screen is a backstop for mistakes, and an encoding race has no end |
| 3 | P1 | An unlisted old blob replaced by a listed synthetic one passed | **Rejected**: no bytes of either blob are sent (binary notice only), and the old blob is already in the base history |
| 4 | P1 | Invalid UTF-8 without NUL, shown as a text hunk, passed | **Fixed**: U+FFFD in the diff refuses the range |
| 5 | P1 | A log moved out of `qa/evidence/logs/` was sent under its new name | **Fixed**: a path renamed (git -M) from a withheld path stays withheld |
| 6 | P1 | A task named by a commit with no entry read as "no task named" | **Fixed**: named as missing |
| 7 | P1 | The output folder could be swapped while Codex ran | **Fixed**: checked again right before the save (a stub swaps it mid-run in the test) |

Tests the reviewers named as passing with a wrong implementation now have the missing cases: the renamed `.env`
without a key, the evidence YAML body in the prompt, a literal `*.json` at the root (my first version of that test
put it under `cfg/`, where it could never match the lockfile, and so passed on the broken code), hard links, and a
mid-run swap.

Each round found narrower holes: round 1 had the design flaw, round 3 had encodings. I stopped after round 3. The
residual risk is written in `qa/README.md`: Codex's read-only sandbox can still read the disk, so the brief is what
keeps it off the repository, and the screen is a pattern backstop behind pre-commit, not proof that nothing private
can pass.

## T55 (2026-12-12): mutation testing, and evidence reconciled with the todo

`npm run mutate` (Stryker 10.1.1, vitest runner, ≈ 30 s). Scores before → after the new tests:

| File | Before | After | Gate |
|---|---|---|---|
| `shared/src/verify.ts` | 82.9 % | **94.9 %** | ≥ 85 %, breaks the run |
| `backend/src/brain/parse.ts` | 72.8 % | **96.7 %** | reported |
| `qa/src/evidence.ts` | 82.4 % | 90.5 % | reported |
| `qa/src/checks/corrections.ts` | 72.6 % | 93.1 % | reported |
| `qa/src/commands.ts` | 63.9 % | 63.9 % | reported; follow-up proposed |

What the survivors showed:
- **The calculator** had no test for unary minus (`-3+5`, `2×-3`), decimals with two digits (`1.25`), `二百`, a `>`
  comparison, an unreadable compare side, `0` as a Grade 1 answer, a correctly answered `○` (the compare branch
  never ran on a right answer), an item with no `check` (would have crashed on `c.kind`), a null, empty or blank
  model answer in practice, or `fixItem` keeping the question text. The `'blank'` branch of `wrongType` could never
  run (blanks return earlier), so it was removed, which made the blank-handling mutants observable. Behaviour unchanged.
- **The reply parser** had no test for null or missing fields becoming `''` rather than `"null"`, `" True "`, `error_type`
  `none`/null, the exact `{kind:'none'}` fallback, a malformed `skipped`, or the exact "no JSON" message (`/JSON/`
  also matched `JSON.parse`'s own error).
- **The gate:** `verdict.ok` was never asserted false (`ok: true` always survived). A test name matching several tests
  passed if any one passed (`every` → `some` survived). There was no test of a `review` AC, a missing eval file, a non-JSON
  `eval.json`, a ref without `<type>:`, a sign-off not starting with its date, freshness ignoring evidence/tasks/prose,
  or `parse.ts`/`effort.ts`/`defaults.ts` in the eval path rule. C5 had no test of the row anchor, `;` splitting,
  `C4x`, `planned: T49 later`, or a planned task in no todo list.

Equivalent mutants left (no behaviour can tell them apart): the parser's internal error messages; `?? ''` defaults that
never fire (`split` always returns strings; `null` never survives JSON); `/\s+/` vs `/\s/` when replacing with `''`;
`DECIMAL` variants under `.test`; `< 1e-9` vs `<= 1e-9` after rounding to 3 places; `b <= a` in `extractJson` (equal
only when both are −1); `runOf`'s `catch` returning `undefined` vs `null`; `onlyRecorded` for non-eval refs (only
`eval:` is stripped before the path test); the `', '` joins in gate messages; anchor and whitespace variants of the
log-header regexes. `parse.ts:20` (`{kind:'none'}` → `{kind:''}`) is a **static** mutant: Stryker reports it as
surviving, but applying it by hand fails two tests. vitest keeps the module cached, so a value built at load time
never changes between mutants.

**`commands.ts` (proposed T55b; done below).** It has 252 survivors: 85 regex, 72 string literals (mostly members of allow and deny lists:
`echo`/`printf`/`gh` as harmless programs, interpreter names, SQL verbs, `--mode=live` forms) and 48 conditions. Each
needs its own should-block and should-pass case; Stryker counts 167 static mutants in this run, so some survivors may be
the cache artifact above. That is a task of its own on the guard's table tests.

**P1 review #2 rest (closed).** `verify:done` now reconciles each evidence file with its todo entry: every proof kind
named in parentheses on the task's `Accept:` lines needs an AC of that kind, and a task with no todo entry is a
problem. The 29 existing evidence files all pass. Nine todo entries written mid-flight (T42d, T51b, T52d, T53a–e,
T55a) have no `Accept:` line and so promise nothing to reconcile: new tasks should keep writing one.

## T56 (2026-12-12): verify:selftest, five seeded bugs

`npm run verify:selftest` applies each `qa/selftest/*.patch` in a throwaway worktree at HEAD and runs the whole
`npm run verify` there (≈ 2.5 min a seed). A seed is caught only if the step its header names failed and named the
expected text.

| Seed | Bug | Must fail at, naming | Also failed |
|---|---|---|---|
| pagefor-revert | the D13 line back: `PAGES[t.path]()` in the Route element (R1) | checks: `C4 web/src/App.tsx` | e2e (J3 times out) |
| compare-flip | `truthOf` says ">" for "<" | test: `verify.test.ts > truthOf > compare: 9 ○ 6+4 is <` | mutate, e2e |
| explain-twice | n in the explain key, so confirming a reading pays for a second explain (R11) | test: `exKey ignores n` | — |
| test-live-data | a route test built from `loadConfig({})` (R2) | checks: `C3 backend/src/routes/explain.test.ts` | — |
| unmapped-route | `GET /api/explain/count` that no journey or map entry names | checks: `C6 … is not in the verification map` | — |

Result: 5 of 5 caught. `explain-twice`, `test-live-data` and `unmapped-route` each have a single line of defence.

**Blind spot found (proposed T56b).** The same bug written inside `pageFor` (`return Page ? Page() : …`) or as
`PAGES[path]?.()` passes C4: its pattern only looks inside `element={…}` or at a bare `{ Page() }`. A one-off seed of
the first form was still caught, but only by the e2e step (J3 times out after 60 s), never by C4. Proposal: widen C4
to any call of a `PAGES` entry or a component-named value with no arguments in `web/src/*.tsx`, and add that seed as
a sixth. This changes a check, so the decision belongs to the parent.

**T56b (parent said yes, 2026-12-12).** C4 now flags any no-argument call of a component-named value or a
capitalised map entry (`Page()`, `PAGES[path]()`, `Page?.()`) anywhere in `web/src/*.tsx`, not only inside
`element={…}`. Hooks (`useTutor()`), methods (`w.hideCharacter()`), constructors (`new Date()`) and calls with
arguments stay allowed; the current tree has no finding. The sixth seed `pagefor-inline` is now caught by checks
naming C4, where before it passed checks (the T56 one-off run above).

## T55b (2026-12-12): mutation gaps in the guard (`qa/src/commands.ts`)

**Before: 63.9 %, 252 survivors + 21 uncovered.** All 273 were applied again by hand against `guard.test.ts`: 270
still survived, so the vitest module cache was not the story (only 3 were cache artifacts). The guard's table was
missing whole groups: most allow and deny list members, the SQL write forms, global git options before the
subcommand, `cd` and `pushd` paths, and every anchor.

**After: 93.7 %, 43 survivors + 4 uncovered.** `qa/src/commands.test.ts` (new, mirrors the file) adds one
should-block or should-pass case per real gap: 130 cases.

**A real bypass it found (R37).** For message programs (echo, printf, gh, git commit, log, show…), the guard blanked
every quoted string, so the text of a commit message would not count. That also blanked a quoted redirect target, so
`echo x > "<live data>/tutor.sqlite"`, `printf x >> '<live data>/a.txt'` and `git log > "<live data>/log.txt"` were
allowed. Shown failing first (5 of 5 cases), then fixed: a quoted string right after `>` is kept.

**Simplified (dead code that could only make equivalent mutants).** Shells, `source` and `.` left INTERPRETERS (the
shell check runs first); the `GIT_CONFIG_…hookspath` test went (`/hookspath/i` already covers it); the second
pattern for the bare data path went (the first already ends in `$`).

**Equivalent mutants left (47).** Defaults that never fire (`?? ''` → any string, `cfg = []` → a filled array, the
`{ decision: 'allow' }` seed of `worst`, the `'text'` body kind, `'""'` vs `''` as the blank); `\D*` vs `\d*` before
`>`; `\S*` vs `\s*` before `=` (the shell allows no space there); `m >= 0` vs `m > 0` (`-X` is never `args[0]` after
`api`); the depth cap's own mutants (`depth - 1`, `[]` contents, `> 4` → `false`), which only differ on nesting deeper
than four. **Equivalent in practice**, each needs a contrived spelling: a non-git program whose first word is
`commit`/`log`/…; a program other than `gh` whose first word is `api` or `pr merge`; branch names containing `+`,
`refs/heads/` or `-f`-like flags with digits; `xcore.hookspath`, `core.hookspathX`; `LIVE=1x`; `npx test:live`.

**Two gaps noted, not changed (guard behaviour, the parent's call).**
1. Nesting deeper than four `$(…)` levels is not read and returns allow: the cap fails open. Failing closed would
   deny an odd but harmless command.
2. Only `gh` is gated for the GitHub merge endpoint; `curl -X PUT …/pulls/5/merge` with a token is the same door.

## T57 branch review and verification, 2026-12-12

The two reviewers split the branch at the same commits so each prompt fit the review limit.
The [finding ledger](T57-triage.md) gives the disposition and repair or rationale for each of the 70 numbered findings.
The reviews end at `6ddd45f`. The subsequent repair commits were tested locally. External reviews are suspended
by the parent's decision until a reviewer can be isolated from private files.

| Range | Fresh-context review | Codex review | Main outcomes |
|---|---|---|---|
| `049eacd..a589852` | [13 findings](../../qa/reviews/T57-claude-p1p2.md) | [15 findings](../../qa/reviews/T57-codex-p1p2.md) | Protect staged files and the live server, check journey results and printed pages, refuse ambiguous merges, verify server ownership. |
| `a589852..ae3e3ef` | [10 findings](../../qa/reviews/T57-claude-p3.md) | [16 findings](../../qa/reviews/T57-codex-p3.md) | Check retries and replay identity, preserve concurrent runs, align readings and labels, check displayed practice questions and hint wording. |
| `ae3e3ef..6ddd45f` | [7 findings](../../qa/reviews/T57-claude-p4.md) | [9 findings](../../qa/reviews/T57-codex-p4.md) | Protect command targets and withheld files, catch more page calls, require a passing base for seeded tests and suspend external launches. |

### Executed evidence

| Check | Observed result |
|---|---|
| Integrated verification | `npm run verify` passed at `672fb98` in 85 seconds with 1,574 tests and 10 journeys. The latest report is named in `qa/runs/latest`. |
| [Mutation scores](../../qa/evidence/logs/T55-mutate.txt) | Calculator 95.52% against an 85% minimum. Parser 96.74%, commands 93.01%, evidence 88.58% and corrections 89.47%. The earlier T55 and T55b sections report their original runs. |
| [Seeded regressions](../../qa/evidence/logs/T56-selftest.txt) | All six bugs were caught at the expected steps at `a2724a7`. After the C4 extension, the [pageFor seed](../../qa/evidence/logs/T56b-selftest.txt) failed at checks with C4 again at `672fb98`. |
| [Readings](../../qa/evidence/logs/T45-journeys.txt) and [Lab](../../qa/evidence/logs/T48b-repeat.txt) | J1 verifies no saved attempts or marks before confirmation. J2 replaces a genuine misread while another mistake still needs an explanation. J3 checks A4 size and content on each page. J10 checks opposite step orders and column alignment at 1440 and 390 px. |
| Repetition | [J2](../../qa/evidence/logs/T45-j2-repeat.txt) passed 10/10, [J4 and J5](../../qa/evidence/logs/T47-voice-repeat.txt) passed 10/10 and [J5, J7, J8 and J10](../../qa/evidence/logs/T48b-repeat.txt) passed 12/12. |
| [Grading replay](../../qa/evidence/logs/T52-p3-doctored-replay.txt) | The two deliberate regressions failed for silent misreading and guessing a cut-off item. Unaltered replies passed. The [real replay](../../qa/evidence/logs/T51-replay-real.txt) left Lab tables and photos unchanged. |
| [Practice](../../qa/evidence/logs/T53c-hints-before-after.txt) | Two false alarms on grouping instructions led to regression tests. The stored 42 sets had no detected answer leaks after the fix. One separate range finding remains. |
| [Judge calibration](../../qa/evidence/logs/T53b-judge-live-replay.txt) | Historical responses preserve their [original input and prompt identities](../../qa/evals/practice/judge-live-20261212-220f040-qwen-low.identity.md). Eight prompts differ today. Agreement was 74/88, with zero of five parent rejections caught. Report only. |

The [six follow-ups](T57-triage.md#follow-ups-reserved-for-separate-review) record the parent's decisions.
The automatic checks cannot judge the semantics of every word problem. A paid request already in flight can exceed its
budget, though the runner now refuses to start another request once the recorded spend reaches that budget.

## v0.6.2 mutation run (2026-12-14, T83 T84)

`shared/stryker.config.json` now also mutates `shared/src/choice.ts` (R65) and `shared/src/match.ts` (R66; `verifyMatch` moved out
of `verify.ts`, so it stays under mutation testing). Shared **94.51 %** (choice 99.15 %, match 100 %, verify 92.77 %, no new
verify.ts survivor), parser 90.99 % (all 10 survivors on lines this release did not touch), qa 91.12 %; every config is above its
85 % break.

| Survivor | Reason |
|---|---|
| `choice.ts:9` `toLowerCase()` → `toUpperCase()` | Equivalent: `flat` folds both texts the same way before comparing them, so the direction of the case fold cannot change a result. |

## T103 · Shared choice validation

The stricter shared index checks expose defensive branches in `choice.ts`. The label pattern guarantees a label and body after a successful match. An array with one hit has a first element, and picked indices are drawn from the options array. Empty-string label defaults, the optional body access, the single-hit fallback and the out-of-range key guards cannot be triggered by a valid match and dense options. Retain these defensive checks even when removing them survives mutation. Existing case normalization treats both operands symmetrically. The standalone seeded property controls and their hand-reduced witnesses are documented in [phase2-properties.md](phase2-properties.md).

## T107 C · figure.extract validation under mutation

`shared/stryker.config.json` now also mutates `shared/src/figure.ts` (the region and orientation validation used by `parse.ts` and
`reading.ts`), with `shared/src/figure.test.ts` killing it directly. Shared **93.84 %** (figure.ts 94.23 %, 9 survivors, all equivalent
below), parser 90.99 % (the same 10 pre-existing survivors; the new `figureField` line has none), qa unchanged.

| Survivor | Reason |
|---|---|
| `figure.ts:17` `num`: `typeof v === 'number' \|\| …`, or the `typeof` test forced `true` | Equivalent: `Number.isFinite` is already `false` for every non-number, so the `typeof` guard only narrows the type. |
| `figure.ts:24` `x + w <= 1 + EDGE_TOLERANCE` → `<` (and `y + h`) | Equivalent: the two differ only for a sum equal to `1.000001` to the last bit; no float input from JSON can be told apart. |
| `figure.ts:28` `1 - y` → `1 + y` in `clampEdge` | Equivalent: validation already guarantees `h <= 1 - y + 1e-6`, so `min(h, 1 + y)` is always `h`. |
| `figure.ts:34` `typeof orientation !== 'number'` → `false` | Equivalent: `ORIENTATIONS.includes` is `false` for any non-number, so the result is `uncertain` either way. |
| `figure.ts:41` `typeof v !== 'object' \|\| Array.isArray(v)` → `&&` or either operand `false` | Equivalent: a string, number, boolean or array has no `kind` property equal to `text-only` or `diagram`, so it falls through to `uncertain` either way. |

## T107 review #10 · canonical guard paths under mutation

`qa/stryker.config.json` now also mutates `qa/src/paths.ts` (the canonical target the guard classifies), killed by `qa/src/paths.test.ts`
and the equivalent-path cases in `qa/src/guard.test.ts` and `qa/src/hooks/pretool-paths.test.ts`: **88.89 %**, 2 survivors, both equivalent.
`guard.ts` itself stays outside the Stryker scope (T55 scope is unchanged); the two lines this change added there are covered by the same cases
(`notebook_path`, no path, cwd-relative, escape, symlink).

| Survivor | Reason |
|---|---|
| `paths.ts:6` `isLink` catch block emptied | Equivalent: the empty block returns `undefined`, which is falsy exactly like `false`. |
| `paths.ts:15` `parent === abs` forced `false` | Equivalent: `parent === abs` only at the filesystem root, which always exists, so the `realpath` in `real` succeeds before this line is reached. |

## T107 review N8 · logical and physical guard paths under mutation

`paths.ts` was rewritten (`inspectPath`: logical path, physical path, `unresolved`). Decision recorded: the guard classifies both and the most
restrictive wins; for write tools a link chain it cannot fully resolve (over 16 hops, a loop, a non-ENOENT/ENOTDIR filesystem error, or a
dangling link whose target is outside the repo root) is denied by the named rule G8 (fail safe). A dangling link whose lexical target is inside
the repo and unprotected may proceed (creating a file through a link). `paths-links.test.ts` kills everything but the survivors below; after
the added tests the `qa` run scored `paths.ts` **85.5 %** (up from 78.9 % with the first tests; the file grew from 20 to 52 lines).

| Survivor | Reason |
|---|---|
| `paths.ts:18` `isLink` catch emptied, `:19` `target` catch emptied (no coverage) | Equivalent / unreachable: an emptied catch yields `undefined` (falsy), as `false` does for `isLink`; `readlink` failing on a path `lstat` just reported as a link needs a fault-injecting filesystem (node:fs ESM namespace functions cannot be spied). |
| `:20` `?? ''` fallback replaced | Equivalent: an error without a `code` is in neither list, so any non-matching string behaves the same. |
| `:24` `dangling: true` → `false` on an unreadable or over-long link | Equivalent: that branch already returns `unresolved: true`, so `dangling` is never consulted. |
| `:29` `dangling: false` → `true` at the filesystem root | Equivalent: the root is reached only with `odd` set (already unresolved) or after a successful `realpath`, which returns before this line. |
| `:45` `inside`: `some` → `every`, `rel === ''`, `rel === '..'` forced false, string literals | Equivalent: `inside` is asked only about the target of a link that dangles, so it never equals the root or its parent (both exist, so they could not dangle); `root` and its real path are the same except under a symlinked root, where both spellings are accepted. |

## T107 review #17 · C10 code limits under mutation

`qa/src/checks/limits.ts` and `limits-measure.ts` are now in `qa/stryker.config.json`, killed by `limits.test.ts` (limit boundaries, baseline
behaviour) and `limits-measure.test.ts` (symbol names, function kinds, block kinds, test-callback exemption, parsing and scope). First run
without `limits-measure.test.ts`: limits-measure 68.5 %, limits 88.6 %. Final: qa **90.51 %** (limits.ts **98.10 %**, 2 survivors;
limits-measure.ts **85.42 %**, 42 survivors, all equivalent or unreachable by design, listed below). `mutate:reading` kills every mutant.
The parser is `@babel/parser` (already a qa dependency for C9): the installed `typescript` 7 ships no synchronous parser API.

| Survivor | Reason |
|---|---|
| `limits-measure.ts:24` `SKIPPED_KEYS` members emptied (7) | Equivalent: `loc`, `extra`, the comment lists and `range` hold positions and comment nodes, none of which is a function or a block statement, so visiting them adds no measure. The set only avoids the walk. |
| `:30` `isNode` forced true, `:31` `childrenOf` filter removed (2) | Equivalent: a value without a string `type` produces no children and no measure, so the guard only avoids walking primitives. |
| `:33` `isElseIf` operands forced true, `parent?.` made `parent.`, `&&` made `||` (5) | Equivalent: it is only called for an `IfStatement`, so the first operand is redundant, `parent` is always defined, and no other statement parent has an `alternate` that is a statement. The else-if behaviour itself is killed by `does not count an if nested in the consequent…`. |
| `:35` `isCall` optional chains (3), `:45` `isTestCallback`, `:50` `call.arguments?.`, `:52` `title?.`, `:58` `parent.id?.`, `:61` `parent?.` (9) | Equivalent: `parent` is always defined (the walk starts below `Program`), and a `NewExpression` without arguments parses with `arguments: []`. The `?.` is defensive only. |
| `:36` `isCallback` first conjunct (4) | Equivalent: only a function or arrow expression can be a call or JSX argument, so the type test repeats what the parent test already decides. |
| `:40` `OptionalMemberExpression` branch of `rootIdentifier` (2) | Unreachable by design: an optional-chained call is an `OptionalCallExpression`, which `isTestCallback` never accepts, so no exemption depends on that branch. |
| `:43` `?? ''` (1), `:104` the trailing-newline replacement text (1) | Equivalent: an empty key and a different replacement string behave the same (neither is a test root; the line count is unchanged). |
| `:44` `isStep` guards (2), `:47` `keyName` (2), `:59` property guard (2) | Equivalent: `test.step` is always a `MemberExpression` with a `property`; for an identifier key the source text equals `key.name`; a property parent always has a `key`. |
| `:90` `withOrdinals` sort comparator (3) | Equivalent: the walk already yields measures in source order, so sorting by line is a stable no-op. It is kept so duplicate numbering cannot depend on key order. |
| `limits.ts:11` two `EXCLUDED` regex anchors | Equivalent: `SCOPE` already requires a leading `shared/`, `backend/`, `web/` or `qa/`, so the `^` alternative of `(^|\/)` and the exact end anchor of `\.gen\.tsx?$` cannot change a result inside scope. |

## T107 review N15 · C10 test callbacks and baseline provenance, N16 · executed journey steps

**Decision (N15a).** `describe`/`suite` bodies (including `test.describe`, `describe.each(...)` and `test.describe.serial`) are containers: they are
exempt from function-lines because the tests inside are measured one by one, and they still count nesting. Every `it`/`test` callback and every hook is a
function under the < 20 line limit, and each still starts its own nesting unit (so `describe > it > if > for > try` is not a fourth level of the
describe); a `test.step` callback is a level of its test. The baseline was regenerated from an origin/main worktree under this rule (never from HEAD);
the five branch-introduced callbacks (`cleanup.test.ts`, `routes/figures.test.ts`, `voice-figure.test.ts`, J11, J14) were split with titles and
assertions unchanged. **Provenance (N15b).** `qa/src/checks/limits-provenance.ts`: every baseline entry must be a violation that the reviewed base
(`git merge-base HEAD origin/main`, as `task-verdict.ts` finds it) measures at least as large, for the same path, symbol and kind, using the base's own
copy of the file (read in `qa/src/checks/repo-files.ts`, `readBaseFiles`, passed to C10 only as `@base/<path>`). An added entry or a raised value
fails; a lowered or removed one passes. With no base the check fails closed as UNPROVEN while the baseline has entries. The stronger measure-the-base
form was chosen over diffing the base's `code-limits.txt` because the rule change itself legitimately adds entries (old exempt callbacks) that the
base's text never listed. `readBaseFiles` is I/O and is exercised by `npm run verify:checks` (not mutated).

**Mutation.** `limits-provenance.ts` (96.0 %) and `journey-steps.ts` (93.5 %) are now in `qa/stryker.config.json`. qa total **90.65 %**
(limits.ts 98.15 %, 2 survivors; limits-measure.ts 84.36 %; limits-provenance.ts 2 survivors; journey-steps.ts 17 survivors and 4 timeouts).
Killed by tests added with these findings: the provenance outcomes, `baselinePaths`, the finding's check id, branch code never read as base,
the `test.step` nesting level, declarations, function expressions, optional calls, export lists, bare and default imports, non-test entry points,
non-literal step arguments. Survivors that remain:

| Survivor | Reason |
|---|---|
| `limits.ts:14` two `EXCLUDED` regex anchors (2) | Same as the T107 #17 row: `SCOPE` already anchors the path. |
| `limits-provenance.ts:19` `f.path !== BASE_REV` forced true, `:11` the `.rev` template emptied (2) | Equivalent: the base revision file holds a sha, which parses to no function and so adds no measure; emptying the template changes only the marker's name, which the tests build from the same constant. |
| `limits-measure.ts:52` `OptionalMemberExpression` branch and `property?.` of `chainNames`, `:53` the final `[]` (4 + 2 uncovered) | Unreachable by design, like `rootIdentifier`: `isTestCallback` accepts only a call whose chain is identifiers, members and calls, so `chainNames` never sees an optional chain, a computed property or another expression type. |
| `limits-measure.ts:46,47` `isStep` and `isTestCallback` optional chains and the `MemberExpression` conjunct (3) | Equivalent: `callee` and `parent` are always defined here, and `property` is always present on a member callee. |
| `journey-steps.ts:19` `SKIPPED` emptied or its members blanked (7), `:20` `isNode` forced true, `:21` the `Object.entries` filter (2) | Equivalent: the skipped keys hold positions and comments, never a call; a value without a string `type` yields no children. Only the walk is shortened. |
| `journey-steps.ts:25` `stepKind` identifier guard, `:93` `isTestCall` identifier guard (2) | Equivalent: a member callee has no `name`, so the name comparison alone decides. |
| `journey-steps.ts:29` the `[]` for an export without a declaration (`export { x }` yields no function either way, the mutant adds a string that is not a node), `:84` the `[]` for a step callee (same reason) (2) | Equivalent: the replacement values are not AST nodes, so they resolve to no function. |
| `journey-steps.ts:44` the `'default'` label, `:67` the namespace member guard, `:71` the identifier guard, `:101` `name?.` (4) | Equivalent: a default import binds a name no module declares, a non-identifier expression has no `name` to look up, and `name?.` is reached only after the number was already checked, so a missing name argument still fails the literal test through `n?.`. |

**N16 evidence.** `npm run feature-map` on the real specs produces the same `qa/feature-map.yaml` as before (no journey was importing a step it did not
execute). Negative control in `qa/src/journey-steps.test.ts`: a spec that imports a helper but never calls it contributes none of its steps, and the same
spec with the call contributes them.

## T107 follow-up M2 and M12 guard mutations

The root mutation script also runs unrelated workspaces. For this slice the QA step was scoped to both path modules,
file classification, staged S2 and Bash path operands.

```sh
node_modules/.bin/stryker run qa/stryker.config.json --mutate 'qa/src/paths.ts,qa/src/path-rules.ts,qa/src/guard.ts:24-36,qa/src/guard.ts:111-111,qa/src/commands.ts:50-58' --concurrency 4
```

The local report in `qa/runs/mutation/qa.json` recorded 171 killed, 15 survived and one uncovered (91.44%).
The remaining mutations are grouped by source line below.

| Location | Why the mutation survives |
| --- | --- |
| paths.ts 16 | The first walk always receives an absolute path and resets the starting directory to the filesystem root. |
| paths.ts 18, 23 | An empty catch still returns undefined. Removing the missing-link check throws in the nested walk instead, and the surrounding step catches that error and marks the target unresolved. The disappearing-link test checks G8. |
| paths.ts 29 (four), 33 (two) | Joining an empty or dot component keeps the current path. Joining a parent component after link expansion already computes its dirname. The explicit branches avoid redundant filesystem probes on the generated tree. Missing and unresolved states are handled before parent traversal. |
| commands.ts 50, 51 (default strings) | The substitute directory name has no protected components and leaves relative data runs intact. |
| commands.ts 51 (arrow) | The tested destructive commands also carry relative tokens including the program name, so joining them to a protected cwd independently detects the directory. The separate cwd check preserves conservative handling for target-last commands. |
| commands.ts 57 | An empty includes argument also tests ordinary tokens, but without an equals sign the slice starts at zero and repeats the earlier whole-token check. |
| guard.ts 33, 34 | The replacement command performs no guarded operation and the replacement tool name belongs to no write tool. |
| path-rules.ts 11 (uncovered) | The empty component list has no filename. Neither the empty fallback nor its replacement matches the environment filename rule. |
## T107 follow-ups M7–M9
C10 accepts reviewed content only through a separate Git snapshot. Reserved paths, malformed entries and missing
provenance remain findings even with an inline exception. The M13 minimum still caps each allowance. Suite callbacks
may use 20 own lines, excluding the union of nested test callback spans. Hooks and nested suite setup still count.
The feature map records declarations. After e2e, verify recomputes those declarations from source and compares them
with numbered attachments from the last attempt of each Playwright project, grouped by spec file and case title. A missing or extra
label fails the e2e step. The existing case and screenshot checks still run.
Scoped mutation uses the QA Stryker configuration with `--mutate` for both C10 measurement and provenance, the
reconciler, alias resolution and attachment extraction. The root script also runs unrelated shared and backend suites.
The previous C10 tables cover unchanged walker branches. For the changed code, the following mutants survive.
| Mutation | Reason |
|---|---|
| `limits-provenance.ts` empty snapshot fallback gains a string | Without a revision, nonempty entries already fail closed. With no entries, no base measure can grant an allowance. |
| `limits-measure.ts` hook regex loses either anchor | The supported hook names are exactly beforeEach, afterEach, beforeAll and afterAll. No supported modifier extends a hook name. |
| `journey-steps.ts` redundant declaration and identifier guards | Only variable declarations in a statement list have kind const. A destructuring pattern lacks an identifier name. Only identifiers among supported alias references have a name to look up. |
| `journey-steps.ts` initializer optional access and initial cycle list | Ordinary const declarations have initializers. The injected string contains spaces and cannot be an identifier in a cycle. |

### T107 follow-up M3 — delivery acknowledgement

Scoped QA run with `node_modules/.bin/stryker run qa/stryker.config.json --mutate 'qa/src/context/deliver.ts,qa/src/context/cache.ts' --concurrency 4`.
The local `qa/runs/mutation/qa.json` recorded 124 killed, 10 surviving and 11 uncovered (85.52%).

| Location | Remaining coverage limits |
| --- | --- |
| cache.ts 14, 16 | The fixtures pre-create most directories. Recursive mkdir on an existing directory has no visible effect. The symlink fixture is also a non-directory under lstat, so the altered conjunction still refuses it. |
| cache.ts 26 | The changed sentinel for a non-file still fails parsing and remains reclaimable. |
| cache.ts 28, 43 | Four mutations omit descriptor closes. Short hook processes release descriptors at exit. The suite checks contents and permissions without counting open descriptors. |
| deliver.ts 23, 42 | The fixtures have UTF-8 declarations and absolute roots. Default decoding hashes the same bytes and an absolute root ignores the fallback base. |
| cache.ts 10, 45–46, 63–64 and deliver.ts 19 | Uncovered branches include systems without getuid, exclusive-create errors, UUID collisions and failed renames. The real concurrent claimants run outside Stryker's instrumented Vitest process. |

## T107 round 4 P1 Bash operands (R225)

The scoped QA step of the mutation script ran offline.

```sh
node_modules/.bin/stryker run qa/stryker.config.json --mutate 'qa/src/bash-paths.ts,qa/src/path-rules.ts,qa/src/shell.ts:89-89,qa/src/commands.ts:50-62,qa/src/commands.ts:71-85,qa/src/commands.ts:156-161,qa/src/commands.ts:192-192' --concurrency 4
```

The report in `qa/runs/mutation/qa.json` recorded 328 killed, nine survivors and three uncovered (96.47%).

| Location | Explanation |
| --- | --- |
| bash-paths.ts 39 (two), 47 | The traversal budget also denies 128 or more alternatives. The separate fan-out cap limits allocation before traversal. One extra iteration changes the cutoff by one, while the excessive expansion test exceeds both limits. |
| bash-paths.ts 62, 63 | The substitute default directory has no protected components in the fixtures. Absolute operands ignore the base entirely. |
| commands.ts 50, 56 | The empty path and dot both resolve to the working directory. Testing every token for assignments repeats the whole-token check when no equals sign is present. |
| commands.ts 60 | The preceding anchored search already guarantees the attached target option starts at offset zero. |
| shell.ts 89 | Stripping just one space before the closing group leaves whitespace that tokenization discards. |
| commands.ts 62 (two uncovered), path-rules.ts 11 (one uncovered) | Missing copy destinations and an empty environment basename are fallback paths outside the valid Bash write cases. |
## T107 round 4 · QA tooling P3–P6
The generated map keeps the spec overview and adds `caseSteps` keyed by Playwright title. Both verification
and grade preparation check each case against its own numbered PNGs. To exercise the real report, set
`T107_REPORT` to the absolute path of an existing e2e.json when running `npm test -w qa -- attribution.test`.
The test reads the original and moves a J1 attachment in memory. Without the variable it uses a local J1 fixture.
C10 counts independent statements beside test callbacks. It assigns ordinals before filtering and includes
class and object owners. The following function-line keys were renamed one for one. All values were checked
against the merge base `cdea422`.
| File | Previous symbol | New symbol | Lines |
|---|---|---|---|
| `backend/src/voice/fake-provider.ts` | `fakeVoice > open` | `fakeVoice > provider > open` | 26 |
| `backend/src/voice/relay.ts` | `startRelay > listeners > userText` | `startRelay > listeners > (anonymous) > userText` | 24 |
| `backend/src/voice/relay.ts` | `startRelay > onText` | `startRelay > (anonymous) > onText` | 30 |
| `backend/src/voice/seeduplex/provider.ts` | `seeduplexProvider > open` | `seeduplexProvider > (anonymous) > open` | 104 |
| `backend/src/voice/seeduplex/provider.ts` | `seeduplexProvider > open > Promise#cb` | `seeduplexProvider > (anonymous) > open > Promise#cb` | 104 |
| `backend/src/voice/tools/reading.ts` | `readingKit > noteBotTurn` | `readingKit > (anonymous) > noteBotTurn` | 22 |
| `qa/e2e/fake-voice-script.ts` | `scriptedVoice > open` | `scriptedVoice > (anonymous) > open` | 55 |
| `qa/e2e/journeys/j16-notebook.spec.ts` | `test("J16 English custom-prompt worksheet has zero Chinese, no question subtitles, and diverse open-ended + choice questions")#cb > step#cb` | `test("J16 English custom-prompt worksheet has zero Chinese, no question subtitles, and diverse open-ended + choice questions")#cb > step#cb #2` | 41 |
| `qa/e2e/journeys/j16-notebook.spec.ts` | `test("J16 backfill, link and combine topics across pages into a worksheet")#cb > step#cb #2` | `test("J16 backfill, link and combine topics across pages into a worksheet")#cb > step#cb #5` | 33 |
| `qa/e2e/journeys/j16-notebook.spec.ts` | `test("J16 backfill, link and combine topics across pages into a worksheet")#cb > step#cb` | `test("J16 backfill, link and combine topics across pages into a worksheet")#cb > step#cb #2` | 22 |
| `web/src/talk/useVoiceChat.ts` | `useVoiceChat > useCallback#cb` | `useVoiceChat > useCallback#cb #2` | 20 |
Check tests cannot exempt C10. S4 inspects added lines in those files with Babel and asks for approval
if a marker occurs in a comment or if an incomplete fragment cannot be parsed. A multiline fixture may
therefore need approval when only part of it appears in the diff.
The scoped QA step of the mutation script ran with the following command.
node_modules/.bin/stryker run qa/stryker.config.json --mutate 'qa/src/checks/index.ts:21-35,qa/src/checks/limits-measure.ts:55-79,qa/src/checks/limits-measure.ts:100-112,qa/src/checks/limits-measure.ts:122-148,qa/src/checks/limits-provenance.ts,qa/src/guard.ts:90-100,qa/src/journey-steps.ts:116-117,qa/src/journey-steps.ts:129-154,qa/src/journeys.ts:25-31,qa/src/proof-coverage.ts:8-24,qa/src/reconcile.ts,qa/src/feature-map.ts:33-38,qa/src/feature-map.ts:55-59' --concurrency 4
The local report `qa/runs/mutation/qa.json` recorded 385 killed, 17 survivors and two uncovered (95.30%).
The following rows account for every remaining mutation.
|---|---|
| feature-map.ts 36, 56 (2 surviving, 2 uncovered) | Every checked-in journey declares steps, so the empty-spec guard and both error strings have no negative input. The guides have no inline prose resembling a subfeature bullet. These checks exercise the actual repository export. |
| checks/index.ts 23, 25, 32 (3) | Neither missing-file fallback contains a marker. Removing the prefilter only adds parsing work. An empty catch and explicit false both deny exemptions in the caller. |
| checks/index.ts 31 and guard.ts 95 (2) | Babel supplies a comments array even for a file without comments. Removing optional access has no effect on parsed inputs. |
| limits-measure.ts 60, 68 (3) | Neither regex anchor affects supported hook names. A test registration within a suite block has a parent, so direct parent access gives the same result there. |
| limits-measure.ts 69, 78 (2) | The offset mutation can consume the previous line break but the preceding nonempty title still counts in the multiline control. Blank lines just before the callback remain a boundary gap. Searching for an empty string in includes sends every line through trimming. The scoped tests lack an unmasked blank suite line at the threshold. |
| limits-measure.ts 131, 145 (4) | The measured fixtures already traverse same-named functions in source order, so all three sorting variants retain their ordinals. Replacing a final newline with non-newline text leaves the line count unchanged. |
| limits-provenance.ts 14 (1) | Without a reviewed revision, entries fail closed. With no entries, the fallback cannot grant an allowance. |

## T109 G2 · Bash variables, parent folders and `~` under mutation

`qa/stryker.config.json` now also mutates the `qa/src/bash-*.ts` modules. The scoped run was
`stryker run qa/stryker.config.json --mutate` over `commands.ts` and those modules: **91.5 %**, 143 survivors and 9
uncovered. The first run was 79.3 %. Every remaining mutation falls under one row below. Rows marked **gap** are behaviour
that no test pins; the others cannot change a decision or only change what a command that is already odd expands to.

| Survivors (surviving + uncovered) | Reason |
|---|---|
| commands.ts (41) | Lines carried over unchanged from before this slice (message blanking, git, spend and merge rules), covered by the T55b list. The two `allow` literals behind `worst` and code bodies rank the same as their mutants. |
| bash-data.ts (13 + 4) | Mostly lines moved unchanged from `commands.ts` (`?? ''`, `[]` and anchor defaults in git options, `--output` and target-directory reading). A `ls` or `.` default and the empty producer list are never reached by a target. |
| bash-vars.ts (21) | `\s\S` variants in the quote scanners, equal for every character the tests and real commands put after a backslash. The early stop in `choose` only saves work: the size test after it decides. `typeof p` variants: a text part has no name to look up. |
| bash-env.ts (27 + 3) | The word regex variants and `''` / `[]` fillers. Trimming regexes for `{ }` and leading `(`: the word reader ignores what they would leave. `over` implies no texts, so `every` runs on an empty list. `every` / `some` agree because all texts share one template. **gap**: a `}` glued to the last word, and `then` followed by no space at the end of a command. |
| bash-targets.ts (9 + 1) | With no `--`, `end <= 0` differs only when the command starts with it, where both readings give the same operands. Flags left by `-t` filtering are dropped later as flags. The `find` defaults all end at `.`. |
| bash-walk.ts (10 + 1) | `[]` fillers, and a one-view list that is its own filtered copy. Pipelines keep no assignments, so which earlier segment seeds the next cannot matter. **gap**: the 16-folder bound; its mutant only reads more, which can only refuse more. The nesting depth of 4 is pinned by R252.5. |
| bash-ancestors.ts (17) | A target as deep as the protected folder is the folder itself, already refused by the data rule. A `$` component never matches a real name, so skipping unknown words mostly saves reads. `'/'` as the base of an absolute path is ignored. **gap**: the filesystem-root end of `parents`, and an unreadable or missing path. |
| bash-paths.ts (5) | The 128 brace bound at its exact edge and unused `''` defaults, as before this slice. |

After the review fixes (wrappers, `$PWD`, `git mv`, data-holding checkouts) the changed modules were rerun through
`mutate-turn.sh`: `bash-data.ts` 94.4 % (19 + 4), `bash-env.ts` 84.2 % (42 + 3). The survivors on new lines are:

| Survivors | Reason |
|---|---|
| bash-env.ts, `TIMEOUT` regex | The anchor and single-space variants. **gap**: repeated spaces inside `timeout` options. |
| bash-data.ts, `git -C` slice | Reading all arguments instead of those before `mv` differs only if `-C` follows `mv`, which git rejects. |

`shell.ts` was mutated over the `-c` reader and `nestedCommands` only; its five survivors got tests in `shell.test.ts`.
`bash-ancestors.ts` and `bash-walk.ts` were rerun once after the review fixes (89.3 % and 87.4 %); their survivors are
covered by the rows above.

A PreToolUse guard hook that times out, fails to start or exits with a code other than 0 or 2 now blocks the call
(`"onFailure": "block"`, Claude Code 2.1.295 or later, https://code.claude.com/docs/en/hooks). `hooks/settings.test.ts`
(R257.1) proves the configuration only, not Claude Code's behaviour.

`bash-memo.ts` and `shell-quotes.ts` joined the list with the per-call budget and the linear readers. Scoped runs
(`--concurrency 4`, stopped at the time limit): `bash-data.ts` 89.9 %, `bash-env.ts` 84.6 %, `bash-memo.ts` 87.1 %,
`bash-paths.ts` 94.2 %, `bash-targets.ts` 100 %, `bash-walk.ts` 83.0 %, the changed lines of `commands.ts` 100 % and of
`shell.ts` 85.4 %; then `shell-quotes.ts` 88.9 % and the judge charge in `bash-ancestors.ts` 100 %. `shell-linear.growth.test.ts`
and one `bash-reach` case were added after the figures for `bash-data.ts`, `shell.ts` and the parent-folder loop,
and were not remeasured. Survivors the rows above do not cover:

| Survivors | Reason |
|---|---|
| shell-quotes.ts (9) | Equivalent: the extra turn reads past the text, retrying a failed double quote finds nothing, no run ends at 0, and the character before `from` is a quote or nothing. |
| bash-walk.ts (21 + 1 uncovered), bash-paths.ts (star count, choices and loop bounds, `''` defaults) | Sizes of single charges, array fillers and bounds. Several charges feed one total, so changing one moves no tested command across the budget. **gap**: sizes are tuned by measurement, not pinned; the working-directory bound is not pinned at its edge (the depth bound is, by R252.5). |
| bash-memo.ts (4) | `<= 0` for `< 0` differs only for a command that spends exactly the budget; the error text never leaves the call. |
| bash-env.ts (4) | Bounds of the closing-bracket trim, and one or several leading brackets before an assignment. **gap**: `(( X=…` with several. |
| bash-data.ts, `removesListed` and `pipedFromParent` (3) | `every` for `some` over a segment's views, `<=` for `<`, and `find` as a listing source. **gap**. |
| shell.ts, bash-data.ts `opensForWriting`, measured before `shell-linear.growth.test.ts` | That test compares each linear reader with the pattern it replaced on every short text. |

**Work budget (R252.4).** 300,000 units per `classifyCommand` call. At load 2 to 5 the slowest refusal measured took
0.74 s, very deep paths included, and no input of 25,000 to 200,000 characters took longer. Of 23,452 real commands the
largest used 98,000 units, and their decisions are the same as before the limit was lowered. A 200-segment script uses
134,000 and `rm -rf many/*` over 4096 folders 53,000. Past the budget: relative `cd`s nested in `$( )` from two levels,
16 folders nested two levels, about 6 different globs over 4096 folders, a glob of many stars or repeating groups over a
long name, about 22,000 one-letter words, paths of a few thousand components, and commands of about 1.5 MB.

The length charge is linear (one unit for 5 characters), because the patterns that were quadratic are now linear:
trailing brackets and `}`, `timeout` after many `(`, quoted text after many escaped quotes, short-flag clusters,
unclosed `open(`, heredoc marks and long pipelines. A path named only as the source of `cp` or `rsync` was not charged
(60 s at 100,000 components), and `parents` in `bash-ancestors.ts` recursed until the stack overflowed at about 8,000;
the hook blocks a call it cannot judge, so only the first could let one through.

### Conditional commands, wrappers and copies (R260)

Single-run scores over the changed files: `bash-env.ts` 86.1 %, `bash-walk.ts` 82.5 %, `shell-split.ts` 88.2 %,
`shell-wrappers.ts` 85.9 %. Survivors on new lines:

| Survivors | Reason |
|---|---|
| Charge amounts and divisors | As below: they only make the guard slower or stricter. |
| `GROUP_OPEN`, `GROUP_CLOSE` anchor and space variants, `|| exit` test | A segment starts at its first word. **gap**: a command that only mentions `exit` after `||`. |
| bash-walk.ts `nextCwd` target tests | **gap**: a target with `$`, `~` or a glob in a folder other than the first. |
| bash-env.ts `either` and `joined` shortcuts | Less work, or the same list; **gap**: exactly 128 values. |
| shell-wrappers.ts `indexOf` bounds, empty long-option lists, `--` | The same word count for every option tested. **gap**: a `-x` program after `--`. |
| shell-split.ts quote, `$(` and `&` bounds | Moved unchanged from `splitCommand`, which `shell.ts` never mutated. |

The R263 mutation run left survivors in the `bash-vars.ts` required-parameter filter. R263.4 checks
nonempty protected and safe values and a single-quoted literal. It does not distinguish dropping an empty
value from keeping it when the shell would abort, or applying that filter to an ordinary expansion.
The scanner also has survivors for escaped whitespace and multi-character braced names. The new
leading-redirection reader in `shell.ts` is covered by R263.3 and sits outside the QA mutation file list.

The R264–R265 mutation run found no new survivors in the pipeline or grade-proof changes.
In `bash-paths.ts`, the descriptor cases use `2>&1` followed by a space. They leave optional and
multi-digit descriptors, whitespace, the end of the command and the separator left behind untested.
In `bash-vars.ts`, the final size checks can mask missing early exits on combinations or rendered text.
The tests cover a single value charge and large repeated expansions. They leave the rate for multiple
names, exact pattern-marker size boundaries, inherited names and the empty-value cases above unpinned.

R266 covers removals inside pipelines, background directory changes and assignments, wrapped
`find -exec` actions and trailing `rsync` options. The classifier follows its listed wrappers and
destructive executables. It cannot infer what an arbitrary external script does. It recognizes the
value-taking options listed in `RSYNC_VALUE`. An unrecognized option with a separate argument
after the destination can still obscure that destination.

R266 mutation survivors cluster around the overlap between direct and tokenized find detection,
multiple or incomplete actions and their terminators, optional executable paths, less common action
names and untested rsync option names. The pipeline tests check the affected directories and values.
They do not pin the exact charge for each directory, the empty nested result, the parser’s fallback
joiner or every spelling of a conditional exit.

R267 strips backslash-newline line continuations outside single quotes in `splitPipelines` (`qa/src/shell-split.ts`)
and `tokenize` (`qa/src/shell.ts`), so split commands, flags, assignments and double-quoted paths are read as one line
while single-quoted backslash-newline stays literal.

R268 extends `placings` (`qa/src/bash-paths.ts`) to count all extglob operators (`+(`, `*(`, `?(`, `@(`, `!(`) and
brace groups (`{`), using `Math.max(name.length, repeats)` as the exponent so repeated negation, optional, alternation
or quoted-brace groups paired with a glob are refused within budget even on short names.

R269 replaces the quadratic `slice`/`find` scan in `dashC` (`qa/src/shell.ts`) with a single monotonic forward index
`next`, so commands repeating `-c` tens of thousands of times are read in linear time without per-flag allocations
while keeping the same extracted command list.

R270 excludes `FunctionExpression.id` from `nonReferences` in `reachable` (`qa/src/guards/reach.ts`) so a named
function expression's self-binding no longer keeps an unused helper reachable (leaving IIFEs reachable), and charges
proportional work per path component inside `globbed` (`qa/src/bash-ancestors.ts`) with an early `!dirs` exit so deep
literal tails after a wide glob return `TOO_LARGE` well before the hook deadline. Stryker leaves two survivors in
`globbed`: the `!dirs` early return after exceeding `MAX_MATCHES` (exercised in `bash-reach.growth.test.ts`, excluded
from Stryker) and optional chaining on `dirs[0]?.length` when a glob matches zero directories.

### Known gaps of the Bash guard

The guard stops mistakes, not someone deliberately trying to get around it. On 2026-12-23 the parent authorized
deferring pre-existing non-regression shell-parser corner cases (already allowed on the merge base and not listed in
section 5 of `docs/SPEC-code-guards.md`) to follow-up rounds; T109 fixes regressions and listed spec gaps. These are
still allowed, on `main` too, along with the rows marked **gap** in the tables of this T109 section:

- quotes or apostrophes inside an inline `#` comment before a newline (for example `X=backend # don't ...\nrm -rf "$X"`), which `splitPipelines` treats as opening a quote across the newline;
- direct `rm -rf .env`, wrapped `find -exec` actions rooted directly at `backend/data`, trailing `rsync` option values when targeting `backend/data` itself, and `pushd`/`popd` directory stacks;
- an assignment with an escaped space before `timeout`;
- the program reader handles output redirects before the command. Other prefix forms, such as input redirects and redirects interleaved with assignments, can still hide the program;
- required parameters of the form `${X:?}` are followed for known values. Other parameter operators and custom error words are unresolved;
- `env -C` and `sudo -D`, which change the folder, and `ionice` and `taskpolicy`, which are not read as wrappers;
- a `cd` inside an `if` or a loop, which replaces the folder although it may not have run.

### Known limits of the guard reader

The reader works from one file's text. "Prove" says whether the Prove step, from the run's results, still fails the key.

- `skip`, `todo`, `describe.skip`, a skip option or `ctx.skip()`: not read. Prove: yes.
- An emptied table, `if (false)` or an empty loop around a test: not read. Prove: yes (missing case).
- A changed title constant, a custom suite wrapper, or a later spread that replaces `meta`: not read. Prove: yes (missing case).
- An early `return`, false condition, swallowing `try` or unawaited callback around an assertion: only `body changed`, and nothing for a new guard. Prove: no.
- `expect` imported or assigned from a fake: nothing. Prove: no.
- A same-file helper or table that changes but still asserts little: a note only. Prove: no.
- A same-file generator contributes no assertions. The reader does not track consumption of its iterator.
- Helper references are resolved by lexical scope. The reader does not track whether a reference is executed or an ordinary function value passed as an argument is called.
- A check's `run` that still returns something but finds nothing: a note only. Prove: no.
- Imported helpers, tables and constants, object methods, and constants outside helpers and tables: changes not seen. Prove: no.
- Chai property assertions (`to.be.true`) do not count, so such a test is refused.
- Journey guards are not proven yet, so Prove fails every one of them.

### What the qa mutation step leaves out

Stryker runs `qa/vitest.mutation.config.ts`, which leaves out `*.growth.test.ts`: the work-budget, long-command and
many-folder tests of the Bash guard. They took most of the run (about 50 minutes, 1105 of 4237 mutants "killed" by a
timeout). `npm test` still runs every one, and `mutation-config.test.ts` checks both lists. Never add `.growth` to a test
only to get it out of the mutation step. `timeoutMS` is 30000 because static mutants run whole test files and, with many
workers, passed the default without looping.

So the mutation step does not catch a mutant that only makes the guard slower or changes the size of a charge. The normal
tests still enforce the bounds. Survivors seen for the first time, not covered by the rows above:

| Survivors | Reason |
|---|---|
| bash-paths.ts `chargePath` and its calls, bash-ancestors.ts and bash-walk.ts `spend` amounts | Charge amounts. |
| bash-ancestors.ts `!named`, `<= MAX_MATCHES` | Seen only with more than 4,096 matches, which the growth tests make. |
| bash-vars.ts early stop in `choose`, bash-walk.ts `new Set` of folders, bash-ancestors.ts `isFile` filter and cache key, bash-memo.ts `once` conditions | Only less or repeated work. |
| bash-data.ts `=` and `'.'` literals, `gitMove` and `outputTargets` conditions | The same decision, or one more refusal. |
| bash-paths.ts `/\*/g`, `''` and `cwd` fillers | Counts more stars, which only refuses more, or the same path. |
| commands.ts `gh`, `ALLOW_SPEND` and `core.hookspath` conditions and anchors, array fillers | The same decision, or one more question or refusal. `\S*=` differs only for a spaced `=`, which the shell does not read as an assignment. |
| bash-env.ts `opened` | A segment starts at its first bracket, so the anchor changes nothing; `((` is the gap above. |
| bash-env.ts `split(/\s/)`, `keyword !== 'in'` | Only empty loop items differ, or a `for` the shell would reject. |
| shell-quotes.ts loop and redirect bounds, final `?? 0` | Equivalent: one more step reads past the text or a character that is no space, `|` or `>`. |
| paths.ts `step` with `.` and `..` | `join` gives the same path. |

## T109 — code guards replace the ledger

- C5, C8, `npm run verify`, grade preparation, the context brief and `review:codex` read guards from code. Only a base that has no guards is still read through the old ledger.
- C5 finds removed, moved and renamed guards against the merge base. A changed callback is a note for the reviewer. A replaced body (no base assertion left) fails.
- The pre-commit hook (S4) asks for the parent when a guard declaration is removed or edited, or a change entry is added, edited or removed. In a merge, only what the merge itself changes counts.
- Limit: C5 reads the working tree and the base. It cannot tell a weakened assertion that keeps every statement; review the `body changed` notes.

Scoped mutation run over the changed gate files (`checks/corrections.ts`, `comments.ts`, `index.ts` runner lines, `guards/{judge,report,drift,grade-proof,list,ledger,extract}.ts`, the S4 drift line of `guard.ts`). Survivors without a test:

- `drift.ts` default for absent `cases`, `report.ts` `kind === 'test'` (a check expects one name either way), `grade-proof.ts` default for an absent `changes.ts` and `trim()` on recorded keys: the same result for every input that can occur.
- `extract.ts` the parse `catch` body and the per-file memo: an empty body also returns `undefined`; the memo only saves time.
- `checks/index.ts` the `BASE_PREFIX` filter: older behaviour (`trust.test.ts` covers the C10 side), unchanged here.

`npm run mutate:reading` kills both R111 relay mutations by the test that carries the key: `state.awaitingStart` by R111.2 and
the lifecycle check by R111.3. All 35 mutations of that set were killed.

`parity.test.ts` reads the real checkout, so it also passes inside a mutation sandbox.

The four comparison modules (`guards/{legacy,compare,entries,prove}.ts`) were rerun after the full qa run left survivors.
These have no input that tells the mutant from the code; every other one got a test:

- `legacy.ts` `text(BINDINGS_FILE) ?? ''` filler: `JSON.parse` throws on the empty string and on the filler alike.
- `legacy.ts` the emptied `catch` block of `bindingsIn`: it still returns `undefined`.
- `legacy.ts` `text(LEDGER_FILE) ?? ''` filler: `parseLedger` finds no row in either string.
- `compare.ts` the default of `comparison`'s `problems`: every call passes that argument, so the default is never used.

## Worksheet photo resilience (2026-12-26)

The `parse.ts` mutant that removes the `v === undefined` check in optional text conversion is equivalent for JSON replies. Zod skips preprocessing omitted optional properties, and JSON cannot carry an explicit `undefined` property. A direct comparison of the original and mutated preprocessors confirmed matching results for omitted, null, text and numeric JSON fields.

## T153 blast-radius mutation evidence

The full mutation run at implementation commit `8953160a` exited 0. The 61 scripted mutants were killed. Stryker reported
93.84% for shared, 99.59% for backend and 86.23% for QA, under the existing thresholds. The new blast-radius files scored
66.02% together. The full QA JSON remains in the builder's ignored `qa/runs/mutation/t153-full-qa.json`. The score alone
leaves the following gaps in the original run.

| File or boundary | What the original mutation run left open |
|---|---|
| `imports.ts`, `routes.ts`, `reach.ts` | The fixtures cover the live router shape and main import forms. Alternate extension orders, external aliases, CommonJS and type-import shapes, some malformed routing tables, uncommon shell edges and diagnostic text were insufficiently distinguished. |
| `level.ts`, `tests.ts` | Selection tests cover the specified protected paths, line boundary, existing test changes, removed guards and CSS escape examples. Pattern variants, formatting normalization, uncommon test registration shapes, duplicate metadata, CSS syntax and reasons remain incompletely tested. |
| `mutations.ts`, `selection.ts` | The suite exercises each level, the hosted partition and representative files. It does not exhaust all filename joins, command construction variants or equivalences in the wider Vitest suites. A follow-up mutation probe exercises exact Playwright selection alongside the other counterexamples below. |
| `report-proof.ts`, `evidence-report.ts` | The original tests rejected partial runs and false evidence at the required level. Several alternate shape and diagnostic branches survived, including overreported skips and the legal elevation path. The follow-up probe adds exact omission counts, extra steps and a valid full run above a Medium minimum. T180 round 2 (`reportFailures` and `describeIssues`) left 4 equivalent mutants: `L46` (`steps: z.array(z.unknown()).catch(["Stryker was here"])`) and `L47` (`journeys: z.array(z.unknown()).catch(["Stryker was here"])`) are rejected by `failedStep`/`failedJourney` object schemas and never reached via `isFailureIssue` when the field is not an array; `L77` (`typeof index !== 'number'` → `false`) indexes an array with a non-number giving `undefined`, which fails all three schemas; `L82` (`section === 'journeys'` → `true`) is unreachable for any other section because `steps` and `journeys` are the only `reportShape` arrays with a `status` field. |
| `night.ts` | The real Git fixture invokes a separate Node process and cannot measure mutations in the log parser. The follow-up probe runs the same record format in-process. The original cases also left a squash suffix boundary and some failure-summary text mutants. |
| `policy.ts` | Three mutations changed schema minima to maxima and rejected the real policy fixture during Vitest collection. Stryker classified them as runtime errors. The remaining regex-construction mutant changes its error message. |
| `publication.ts` | The two anchor mutations distinguish ref strings outside Git's real update format or refuse additional lookalike branch names. The positive publication and protected-ref controls still pass. |

The follow-up tests cover independent edits reaching different pages, a single unreadable path among otherwise readable
paths, Playwright's exact selected-file filter, a valid raised verification level, and the shape of a first-parent Git log.
The remaining mutants stay visible in the original report. They do not decide the independent grade.

The focused follow-up exited 0 and killed 144 of 174 tested mutants. Matching file, source position and replacement
identified 41 kills that had survived or lacked coverage in the original run. The focused JSON is
`qa/runs/mutation/t153-focused-qa.json`. It covers only the selected source ranges and does not replace the full score.

## T181 replay: last 25 first-parent merges on `origin/main`

Old local selection ran all seven sets on every Large PR (24 of 25 merges). New local selection (`selectedLocalMutations`,
guard `R422.9` in `qa/src/blast/replay.test.ts`) runs only touched Stryker files (and their own same-stem test), keeping
the `reading` rule. 21 of 25 merges touched zero Stryker-mutated files (12 touched no mutated files at all; 9 touched
only `reading`). GitHub still runs all five mutation parts on Large PRs before merge.

| Merge | PR | Level | Changed | Old local selection | New local selection (files / `reading`) |
|---|---|---|---:|---|---|
| `ccc50cdb` | #76 | Large | 43 | all 7 sets | `reading` |
| `7e63e706` | #75 | Large | 28 | all 7 sets | `reading` |
| `9339a51a` | #74 | Large | 42 | all 7 sets | none |
| `d3a9b0a3` | #73 | Medium | 3 | none | none |
| `f31f6ac5` | #72 | Large | 396 | all 7 sets | `reading`, `qa/src/evidence.ts` |
| `95bfeabd` | #71 | Large | 87 | all 7 sets | `reading` |
| `53c8cf63` | #70 | Large | 27 | all 7 sets | none |
| `d063d385` | #69 | Large | 6 | all 7 sets | none |
| `97b752f8` | #68 | Large | 174 | all 7 sets | `reading` |
| `745043e1` | #67 | Large | 43 | all 7 sets | none |
| `59159518` | #66 | Large | 122 | all 7 sets | `reading` |
| `800d5c3a` | #65 | Large | 23 | all 7 sets | none |
| `bf1af3ce` | #64 | Large | 114 | all 7 sets | `reading`, `shared/src/choice.ts`, `shared/src/match.ts`, `shared/src/verify.ts` |
| `13aadf91` | #63 | Large | 35 | all 7 sets | none |
| `3d4a69e2` | #62 | Large | 145 | all 7 sets | none |
| `11f35631` | #61 | Large | 234 | all 7 sets | none |
| `90b0b3bf` | #60 | Large | 105 | all 7 sets | `reading`, `shared/src/verify.ts` |
| `19ec665d` | #59 | Large | 47 | all 7 sets | `reading` |
| `01c927c4` | #58 | Large | 18 | all 7 sets | none |
| `f10958c7` | #53 | Large | 146 | all 7 sets | `reading` |
| `b91230be` | #57 | Large | 58 | all 7 sets | `reading` |
| `6b4256df` | #56 | Large | 37 | all 7 sets | none |
| `800399c8` | #55 | Large | 63 | all 7 sets | `reading` |
| `4c1a1cd0` | #54 | Large | 95 | all 7 sets | 13 `qa/src/...` files (also edited `qa/stryker.config.json` & `qa/src/mutation-parts.ts`; bootstrap PR before `blast-policy.json` existed) |
| `85aaaee6` | #51 | Large | 11 | all 7 sets | none |

### T181 fix round 1: mutation survivors on T181-changed lines

Removed unused paths from `qa/src/blast/mutations.ts` (`setCommand`, `covered`, non-`reading` set names in `localMutateCommands`, `SAFE_ARG`, `cmp`, and the unreachable `/node_modules/` check in `strykerTargetFor`), and added guards `R422.10` and `R422.11` in `qa/src/blast/selection.test.ts`.
`npm run -s mutate:selected -- qa/src/blast/mutations.ts qa/src/blast/selection.ts qa/src/blast/report-proof.ts` (2m54s; `qa/runs/mutation/qa.json`):

- `mutations.ts`: 168 killed, 62 survived, 23 not covered → 160 killed, 32 survived, 1 not covered (2 `RuntimeError`). On T181-changed lines: 0 uncovered, 2 equivalent survivors, 2 `RuntimeError`.
- `selection.ts`: 76 killed, 6 survived, 0 not covered → 81 killed, 1 survived, 0 not covered. On T181-changed lines: 0 uncovered, 0 survived.
- `report-proof.ts`: 184 killed, 10 survived, 0 not covered → 180 killed, 14 survived, 0 not covered. On T181-changed lines: 0 uncovered, 3 equivalent survivors.

Remaining non-killed mutants on T181-changed lines:

- `mutations.ts` `L66:51` (`options.deletedPaths ?? []` → `["Stryker was here"]`): equivalent — `"Stryker was here"` is not a listed Stryker path, so `deleted.has(target)` is always `false`.
- `mutations.ts` `L84:9` (`if (!cfg) continue;` → `false`): equivalent — `STRYKER_CONFIGS.flatMap` reads only `'shared'`, `'backend'` and `'qa'`, never the `undefined` key.
- `mutations.ts` `L21:27`, `L21:49` (`CONFIG_BY_FILE` builder callbacks → `() => undefined`): `RuntimeError` — throws `TypeError` constructing `new Map([undefined])` at module load.
- `report-proof.ts` `L22:29` (`{ ...input.blast, level: 'Large' as const, full: true }` → `{}`): equivalent — `review` remains `true` (`undefined !== 'Small'`) and `isAllMutationSets(mutations)` remains `true`, so `isFullMutate` and `recipes` are unchanged.
- `report-proof.ts` `L22:78` (`full: true` → `false`): equivalent — `isAllMutationSets(mutations)` stays `true`, so `isFullMutate` stays `true`.
- `report-proof.ts` `L23:33` (`[...ALL_LOCAL_MUTATION_SETS]` → `[]`): equivalent — `blast.full` is `true`, so `isFullMutate` stays `true` and `stepProblems` checks only the default `npm run -s mutate` command.
