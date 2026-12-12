# Codex review: ae3e3ef...HEAD = ae3e3ef...6ddd45f, 32 commits, 64 files

- branch: snowshine0216/agent-verification
- tool: codex-cli 0.177.3
- at: 2026-12-12T06:06:06.678Z
- brief: qa/prompts/review.md (sha256 3808f404ee90)
- tasks: T57, T42d, T42c, T55b, T56, T56b, T41, T48, T55c, T55, T54
- prompt: 238 KB
- withheld: 16 paths

## Findings

| # | Severity | Where | Finding | Failure scenario | Test that would catch it |
|---|---|---|---|---|---|
| 1 | P0 | `qa/src/guard.ts:59`, `qa/src/review-codex.ts:46` | T54 AC1. Both the pre-commit matcher and the review screen miss API credentials in a standard `Authorization: Bearer` header. | A committed request example contains a real opaque bearer API key without an `sk-` prefix. The line passes both screens and is sent to Codex. | Commit a request example with a dummy bearer credential. Assert refusal before prompt output or Codex invocation, and confirm the credential is absent from diagnostics. |
| 2 | P0 | `qa/src/guard.ts:40`, `qa/src/review-codex.ts:46` | T54 AC1. The pasted-image matcher requires the data URL prefix and at least 100 contiguous base64 characters on the same line. | A worksheet photo is embedded as a data URL in a TypeScript file using concatenated strings. The prefix and payload occupy separate lines. The prompt sends every fragment needed to recover the photo. | Embed a harmless synthetic PNG in concatenated strings. Assert that both output modes refuse the range. |
| 3 | P1 | `qa/src/review-codex-cli.ts:58` | T54 AC1. A photo and a matching manifest entry added in the same commit establish byte identity. The review CLI uses that alone to establish synthetic provenance under R28. | A test fixture setup copies a real worksheet photo into `qa/fixtures/images/` and updates the manifest hash. The CLI accepts the range. Git’s ordinary binary notice contains only the path, but AC1 requires refusal of the whole range. | Add a disposable stand-in image with a matching manifest hash that differs from the generator’s output. Assert refusal and keep a positive case for generated media. |
| 4 | P1 | `qa/src/review-codex-cli.ts:71`, `qa/src/review-codex.ts:68` | T54 AC2. Withholding follows detected renames from excluded paths. Copying a captured log leaves the new path eligible for transmission. | A developer copies `qa/evidence/logs/run.txt` into `docs/run.txt` for a handoff and retains the original. The copy appears as an addition and its contents enter the prompt. | Copy a captured log containing a dummy marker while retaining the original. Assert the destination is listed under Withheld and the marker is absent from the prompt. |
| 5 | P1 | `qa/src/review-codex-cli.ts:97` | T54 AC2. `--prompt-only` exits immediately after writing stdout, which can truncate an asynchronous write to a pipe while returning success. | A caller pipes a branch-sized prompt to a slow reader. The reader receives the brief and a partial diff, and the producer exits zero. | Run `--prompt-only` with a large synthetic diff and a deliberately slow pipe reader. Compare the received bytes with the full prompt, including the final diff line. |
| 6 | P1 | `qa/src/evidence.ts:162` | T55 AC4. `acceptKinds` reads only physical lines that start with `- Accept:` and drops indented continuations of the same Markdown list item. | A task’s `Accept:` item puts `(unit)` on the opening line and `(review)` on the continuation. Unit-only evidence can pass reconciliation. | Wrap a two-kind `Accept:` item across two lines and assert that evidence missing the second kind is rejected. |
| 7 | P1 | `qa/src/selftest-cli.ts:19`, `qa/src/selftest-cli.ts:38` | T56 AC2–AC3 and T56b AC2. The self-test loads and applies patches from the working checkout, then labels the result with the committed HEAD SHA. | An uncommitted edit replaces `pagefor-inline.patch` with the contents of `pagefor-revert.patch`. The run can report six seeds caught at HEAD while exercising the direct route call twice. | Modify a working-copy seed in a throwaway repo. Assert the CLI uses the committed patch or rejects the run as unsuitable for HEAD evidence. |
| 8 | P1 | `qa/src/selftest.ts:34`, `qa/selftest/pagefor-inline.patch:3` | T56 AC1 and T56b AC2. The expected text can match a finding that the unseeded revision already produces. | C4 catches an existing direct page call elsewhere in `App.tsx` and still misses the seeded helper call. The existing finding contains `C4 web/src/App.tsx`, so the seed is counted as caught. | Run the unseeded and seeded revisions with the same pre-existing C4 finding. Require a new diagnostic tied to the seeded call before counting it. |
| 9 | P1 | `qa/src/checks/pages.ts:7` | T56b AC1. The older `element={…}` alternative can still match methods and constructors that the widened check is required to allow. | A route uses `element={views.Render()}` where `Render` is an ordinary JSX-producing method. The older expression matches `Render()` after the dot and raises C4. | Place an ordinary method call and a constructor expression inside `element={…}`. Assert no C4 findings, with a direct page call in the same context as a positive case. |

## Tests that would pass with a wrong implementation

- `qa/src/review-codex.test.ts :: refuses a line that looks like a real key, added or removed` passes if the matcher handles `sk-` keys and uppercase `API_KEY` assignments while ignoring bearer credentials.
- `qa/src/review-codex.test.ts :: #3: promptRefusals scans every line of what is sent (brief, rules, evidence, diff)` passes if the scanner checks each line independently and misses a pasted image split across source lines.
- `qa/src/review-codex-cli.test.ts :: r2 #3: a synthetic image listed with its sha256 in the MANIFEST passes` passes if every matching hash is trusted without checking generator provenance.
- `qa/src/review-codex-cli.test.ts :: r3 #5: a captured log moved out of qa/evidence/logs stays withheld` passes if withholding follows only unchanged renames and sends a copy whose source stays in place.
- `qa/src/evidence.test.ts :: acceptKinds reads the proof kinds in parentheses of the Accept lines, once each` passes if the parser ignores continuation lines. Each fixture puts its proof annotations on the opening line.
- `qa/src/selftest-files.test.ts :: seeds the five bugs the spec names (Rule 3.6, T56) and the pageFor variant C4 used to miss (T56b)` passes if every patch body is replaced by the same applicable patch. The assertion checks filenames.
- `qa/src/selftest.test.ts :: is caught when verify fails at the expected step and that step names every expected text` passes if the judge checks only the first expected string. Its seed contains one.
- `qa/src/checks/ledger.test.ts :: T56b: allows hooks, methods, constructors and calls with arguments` passes if those calls are incorrectly flagged inside `element={…}`. All its examples are outside that context.
- `qa/src/steps.test.ts :: T55c: mutation testing runs inside verify, after the tests it grades (parent 2026-12-12)` passes if `mutate` is moved after `build`. The test checks the command and its position relative to `test`.

## ACs not shown by the evidence

- **T57.** The inputs lack the whole-branch fresh-context review and the disposition table for both reviewers’ findings.
- **T42d AC1–AC3.** The cited tests and gate implementation are outside the visible diff. The sign-off log is withheld, so the reported grouping and signed-human-AC merge refusal cannot be independently checked.
- **T42c AC1–AC3.** The cited names do not establish coverage of every PR-state refusal or the 400-line boundary. The hook table bodies are outside the diff, and the real-PR dry-run output is withheld.
- **T55b AC1–AC2, H1.** The visible tests exercise the quoted redirect cases and selected command forms. The mutation log is withheld, so the reported score and disposition of surviving mutants cannot be checked against the run. H1 has no sign-off.
- **T56 AC1–AC3.** The tests omit an unrelated diagnostic with the same expected text and a seed with multiple expected strings where only the first appears. The file checks read working-copy patches and check applicability against the index. The self-test log is withheld.
- **T56b AC1–AC2, H1.** The unit cases omit the method and constructor cases inside `element={…}`. The withheld log and the stale verify report leave both the sixth seed’s outcome and the clean C4 result on the reviewed tree unverified. H1 has no sign-off.
- **T41 AC1–AC3.** The full guard tables are outside the diff and the hook demonstration log is withheld. The two cited runtime tests exercise refusal paths. They do not establish that the production server starts without `ALLOW_SPEND`.
- **T48 AC1–AC3.** The inputs lack the C6 case bodies and journey-report assertions. The withheld verify log prevents checking elapsed time and per-journey artifact links.
- **T55c AC1–AC2.** The diff places `mutate` before `build`, but the cited test would pass with those steps reversed. The supplied PASS is for `ee8889a`, so it does not establish a passing mutation step at `6ddd45f`.
- **T55 AC1–AC4.** The configuration sets the calculator threshold to 85%. The cited unit tests alone cannot establish the measured score or show that a below-threshold run fails `verify`. The score log is withheld. The reconciliation tests omit wrapped acceptance criteria.
- **T54 AC1–AC3.** The cited refusal and prompt tests leave the cases in Findings 1–5 open. The three saved reviews and disposition table are visible. The aggregate diff does not establish that the recorded fixes were made test-first.

## Questions

- Does `ae3e3ef` resolve to the `origin/main` used for T57? The resolved base ref and the fresh-context review’s range would establish that both reviewers covered the required range.
- What does the final G1 classifier do with redirect targets assembled from adjacent shell-quoted fragments? The diff shows the quote-preservation change, but the full redirect classifier or a result using a disposable target would be needed to decide whether R37 covers that form.
- Does Stryker exclude ignored files within the included `backend/` directory? The effective sandbox file list from a run with a dummy `backend/.env` would establish whether the documented exclusion holds.

Verdict: BLOCK — the review CLI can transmit a bearer API key or an embedded worksheet photo, and the supplied verify pass predates the reviewed head.
