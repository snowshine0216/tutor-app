---
name: verify-tutor
description: Drive the real 喵老师 tutor web app (iPad child pages and parent pages) in fake-provider mode with Playwright and installed Chrome, and capture screenshots, video and traces as proof. Use when a task changes anything a user sees or does in web/, a route in backend/src/routes/, when evaluating photo reading, translation, hint progression or multi-turn voice behavior, or before saying a UI or journey change is done.
---

# Verify the tutor web app

The app a 7-year-old uses on an iPad, served by the backend. Proof means driving the **built** app the way she or her
parent would, on the fake-mode server: the real routes, real calculator and real SQLite, with scripted model replies
(`qa/fixtures/replies/`), the in-memory fake voice, a synthetic seed DB and a temp dataDir. It needs no keys, spends
nothing and never touches `backend/data`. The feature map in [`features/README.md`](features/README.md) lists every
journey. Read it first, then the feature file you are proving.

## Required reading and voice checks

Apply these checks when changing photo extraction, read-aloud, reading memory, teaching prompts, answer tools,
translation, hint timing, mistake routing, or voice turns. Use [J3](features/j3-practice.md), [J11](features/j11-reading.md),
[J12](features/j12-selected.md), [J28](features/j28-check-talk.md) and [J30](features/j30-read-understand.md).
The [reading eval guide](reading-eval.md) defines the cases and evidence.

1. Run `npm run eval -- reading` and `npm run verify` on the committed revision. Check the reading eval
   results plus J3, J11, J12, J28 and J30. A missing group or failed check needs investigation.
2. Verify full-page photo extraction: whole multiline story + blank + ordered options (`s16`), English math translation-first
   (`s17`), and all 2 knowledge boxes + all 6 numbered questions (`s18`).
3. **Mistake routing invariant (错题库 vs 知识库)**: Verify that every incorrect or manually saved question — across 检查作业, 练一练
   (saved immediately on a wrong 1st try without duplicating on try 2), and 拍照读题 (explicit `记为待复习题` button click)
   — is saved to **错题库 (`/api/attempts`, `is_right = 0`, visible on `/parent/dashboard`)**
   with repeat date refresh and `fail_count`, and **never** saved into **知识库 (`/api/knowledge`)**, which holds only
   vocabulary words (`记为生词`) and parent knowledge notes.
4. Check `拍照读题` and parent UX: no `关键词` section, highlighted `读原文`, `开启视频讲解` toggle, saved custom prompts
   on `/parent/dashboard` & `/parent/knowledge`, and evident `.alert-banner` warnings on desktop and 390px phone for
   unclear snapshots and server disconnects.
5. For model claims follow the guide's budgeted live run and score actual voice transcripts separately.
   Never spend without the parent's approval. Report unavailable live or audio evidence as unverified.
   Keep the commit, run directories, per-mode failures, spend and human listening notes separate.

## Launch

```sh
.claude/skills/verify-tutor/scripts/launch.sh        # QA_PORT=8788 by default
```

- Builds `web/dist`, then starts `qa/e2e/server.ts` in the background. It writes `qa/runs/serve-<port>/pid` and `server.log`.
- Ready when it prints `fake-mode tutor on http://127.0.0.1:8788 (dataDir …)`. The script waits for that line and
  for `/api/health`.
- An empty data dir is fine: every launch makes a fresh temp dataDir and seeds it.
- The seed is 12 attempts over 3 days, 24 model calls (more than one page), and child name `测试宝贝`.
- It starts with placeholder keys (`fake-…`, never real), so the parent pages can choose either model. Every provider is scripted.
- It refuses to start if the port already answers. Never drive an instance this run did not start.
- Teardown: see Cleanup.

Journeys (`npm run verify:e2e`) boot their own fresh fake servers through Playwright's `webServer` (three workers locally,
two on `GITHUB_ACTIONS=true`, one with `QA_REUSE=1`; `QA_WORKERS` may lower the count, never raise it), with one server,
port and temp `dataDir` per worker, and stop them afterwards. `global-setup.ts` checks every worker server before any
journey starts. Use `launch.sh` when you want to drive by hand (Claude in Chrome) or reuse one instance (`QA_REUSE=1`).

## Doctor

```sh
.claude/skills/verify-tutor/scripts/doctor.sh        # read-only; exit 0 = worth driving
```

Checks:
- the port's listener is the pid `launch.sh` wrote;
- `/api/health` answers;
- `/api/settings` shows the synthetic child `测试宝贝`, so this is not the real app;
- `/check` serves the web app;
- the dataDir is a temp dir that exists;
- `web/dist` is newer than the last `web/` or `shared/` commit.

Run it first whenever anything looks off.

## Drive

Scripted journeys (Playwright, `channel: 'chrome'`, so no browser download):

```sh
npm run verify:e2e                                   # builds web, boots one fresh fake server per worker (3 locally, 2 on CI), runs every journey
npm run verify:e2e -- --grep J1 --headed             # one journey, visible
QA_WORKERS=1 npm run verify:e2e -- --grep J1         # lower the worker count (never above the default)
QA_REUSE=1 npm run verify:e2e -w @tutor/qa -- --grep J1   # drive the single instance launch.sh started (always 1 worker)
```

- Journeys live in `qa/e2e/journeys/<id>-*.spec.ts`; shared helpers are in `qa/e2e/journeys/steps.ts`.
- A new nav tab or `/api` / `/ws` route needs a line in `features/README.md`: in a journey's Routes once a journey drives
  it, otherwise under Not driven yet with the reason. Check C6 fails until it is there.
  Run `npm run feature-map` after editing the map, steps or evidence references. Commit the generated YAML with those changes.
- Wrap each user action in `step(page, info, n, name, body)`, which screenshots after the step.
- Collect `consoleErrors(page)` and end with `expect(errors).toEqual([])`.
- Viewport is iPad 820×1180 for child pages. Parent pages use 1440×900 and the phone check uses 390 wide; add those
  per journey when you need them.
- Use roles and visible text: `getByRole('button', { name: '开始检查' })`, the photo input `input[type=file]:not([capture])`
  (从相册选), and item cards `.items .it` with state classes `unsure` / `ok` / `bad` / `blank`.
- Photos: synthetic sheets only, from `qa/fixtures/images/sheet-{1,2,3,4,5,6,7,8}.png`. Each has a scripted reply in
  `qa/fixtures/replies/` that matches by hash or pixel size.
- Voice (讲题对话): `test.use(MIC_LAUNCH)`, `injectMic(page)`, then `sayLine(page, 'check.wav')` plays a synthetic child line
  (`qa/fixtures/audio/`, macOS TTS) into an injected mic against `/ws/check-talk` or `/ws/read-understand`.
- By hand: launch, doctor, then drive `http://127.0.0.1:8788` with Claude in Chrome. Capture a screenshot per action.

## Evidence

Run `npm run blast` for the level and journey selection from the Git base policy. Small verifies only the
journeys reached by the changed page. Medium and Large verify every journey and, locally, only the mutants of touched
files (GitHub still runs touched sets on Medium and all five mutation parts on Large). Use `npm run verify -- --full` to
exercise all journeys and mutation sets. Main and a failed classification always verify in full. Every level requires the
common static, unit, type, replay
and build checks. Task evidence and independent grade apply to Medium and Large.

`npm run verify` writes its selected journey evidence into `qa/runs/<time>-<sha>/e2e/`; its `report.md` has a Journeys table that
links each journey's video, trace and step screenshots. A `ui` AC cites them as `journey: J4 :: 4 confirmed-by-voice`
(a step name, or `video`): `verify:done` checks that journey passed in the verify run at HEAD and has that step. A file path is
not accepted, since a file can be stale or come from a failed run (P2 review #1).

On its own, `npm run verify:e2e` writes to `qa/runs/<time>-<sha>-e2e/`, which is git-ignored, outlives cleanup, and is named after the commit it proves:
- `journeys/<test>/NN-<step>.png`: a full-page screenshot after each step;
- `video.webm`, `trace.zip` (`npx playwright show-trace <path>`);
- `test-finished-1.png`;
- `e2e.json`.

Proof standards:
- Use the real user path: file input, buttons, visible text. No internal setters or test-only routes.
- Capture the action and the resulting state, for example the readings before confirming and the marks after it.
- Check side effects next to the screen, for example an attempt saved or a trace row. Say which.
- The console must be clean. A journey that passes with errors in the console has not passed.
- A journey that never failed proves nothing. When you add one, break the behaviour it guards once (rebuild!), show
  it go red, then restore.
- Only providers are faked, and only at the `AppDeps` boundary (QD2). Prompts, parsing and the calculator are real.

## Trust-loop comparison (report-only)

A second, read-only opinion on what a change should have proven. It never gates anything (see the report-only rule in [CLAUDE.md](../../../CLAUDE.md), which holds until `fuzz` is mapped in `.trust-loop/adapter.json`): `npm run verify`,
`verify:done` and `merge:safe` stay in force, and it runs without `~/.agents` (pinned runner in `qa/vendor/trust-loop/`).

```sh
npm run checks:plan -- --base <rev> [--worktree] [--json] [--strict]       # which classes and named tests the diff needs
npm run checks:verify -- --base <rev> --run <qa/runs/dir> [--strict]        # does that verify run prove them
```

- `--base` is required for both (exit 2 otherwise: HEAD against itself proves nothing); `checks:plan` assumes `HEAD` only
  together with `--worktree`. `--worktree` is planning-only: `checks:verify` refuses it (exit 2), and any uncommitted
  change in the tree makes its verdict `UNPROVEN`, because a verify run tests a commit. An empty diff prints `diff: EMPTY`.
- `checks:plan` lists changed and impacted capabilities, required classes, mapped commands and gaps. A gap is a rule the
  adapter cannot map yet, for example `fuzz` on `backend/src/brain/parse.ts`, which is intentionally unmapped.
- `npm run verify` checks every ancestor of the run folder against the real repo root, creates the folder exclusively and writes its files and `latest` without following symlinks (a symlinked `qa/runs` makes it refuse). It writes `receipt.json`: run id, SHA, dirty flag,
  start time and the sha256 of `report.json`, `tests.json`, `corrections.json`, `checks.json` and `e2e/e2e.json`. `checks:verify` checks
  it first; a missing or mismatched receipt (for example a `tests.json` copied in from another run) is `UNPROVEN`.
- `checks:verify` validates the parsed shape first (`report.dirty` must be the boolean false, `corrections.json` an object with a nonnegative integer `rows`, a `problems` string array and per-key `outcomes`, `checks.json` a non-empty array of `id` and `status` (each check's own run), every `tests.json` row a non-empty `file` and `name` plus a string `status`, every step and journey row typed with statuses from the producers' vocabularies, blank names and titles refused, receipt fields present and typed; anything else is `INCOMPLETE`). It fails on any step, journey or test that did not pass (and on any step outside `VERIFY_STEPS`) even when `report.ok` says true. It requires `report.ok`, `corrections.json`, `checks.json` with every check passed, a dirty-free run at the candidate SHA and every `VERIFY_STEPS`
  step (`checks`, `typecheck`, `test`, `offline`, `mutate`, `build`, `e2e`) exactly once and passing, whatever classes
  the diff selects. It maps rows and journeys to `trust-loop/check-v1` envelopes and checks each named obligation: every
  cited test or journey title must appear exactly once and pass.
- `property`, `fuzz`, `model`, `replay` and `integration` are proven only by a named witness the plan cites **for the
  capability that demands them**, so a calculator property never covers a parser change. A capability with none cited
  stays `UNPROVEN` (`no named <class> witness for <capability>`); filenames and envelope labels never count. The adapter
  cannot name a witness test file, so a witness is bound by its full test name and must run under the capability's own
  directory; the summary prints this as an unproven limitation. A class with such a diagnostic (no count, witness outside the capability directory) is listed under unproven classes, never completed. A witnessed `property` or `fuzz` class stays `UNPROVEN` too: the pinned runner needs a positive executed
  `cases`/`corpus` count and native test rows carry none. Obligations the bridge cannot evaluate (for example
  `model.scope`) and plan gaps are `UNPROVEN` too. `model.freshness` runs through the pinned runner, reading only
  repo-relative regular files inside the repository (digest drift is `INCOMPLETE`).
- The summary lists launched, completed, failed and unproven classes separately; a failed class, or any class of a stale,
  dirty or unbound run, is never completed. State is `COMPLETE`, `INCOMPLETE` (a failed or missing proof) or `UNPROVEN`
  (nothing disproves it, nothing proves it). `--strict` exits 1 on either of the last two; without it the exit is 0.
- Refresh the pin by copying the 9 files listed in `qa/vendor/trust-loop/PIN.json` from a reviewed `~/.agents/scripts/trust-loop`
  revision, then update `revision` and `cliDigest` in `PIN.json`. The `verifyVendorPin` test (`npm test -w qa -- check-policy`)
  must pass.

## Cleanup

```sh
.claude/skills/verify-tutor/scripts/cleanup.sh
```

- Stops the pid `launch.sh` wrote, by pid and never by name. It sends TERM first, then KILL after 10 s.
- Confirms the port is free and the temp dataDir is gone (the server removes it on TERM).
- Lists the kept evidence folders and never deletes `qa/runs/*`.
- Run it after every failed attempt too.

## Helpers

All of them are in `.claude/skills/verify-tutor/scripts/`, executable, and use `QA_PORT` (default 8788):

| Script | Does |
|---|---|
| `launch.sh` | build web, start the fake server in the background, wait until ready |
| `doctor.sh` | read-only health and identity check; exit 0 = drive it |
| `cleanup.sh` | stop what launch.sh started, check port and dataDir, keep evidence |
| `prove.sh [grep]` | launch → doctor → journey (default J1) → cleanup → check video, trace and screenshots survived |

Re-run `prove.sh` after changing this skill. A skill that was never run end to end is only a draft.
