# Codex review: ae3e3ef...HEAD = ae3e3ef...31e01e9, 4 commits, 12 files

- branch: snowshine0216/agent-verification
- tool: codex-cli 0.177.3
- at: 2026-12-12T03:51:36.243Z
- brief: qa/prompts/review.md (sha256 3808f404ee90)
- tasks: T54
- prompt: 85 KB
- withheld: 0 paths

## Findings

| # | Severity | Where | Finding | Failure scenario | Test that would catch it |
|---|---|---|---|---|---|
| 1 | P0 | `qa/src/guard.ts:59` | Both screens miss unquoted credentials under lowercase field names. | A changed YAML line contains `api_key:` followed by an unquoted 32-character credential. The uppercase matcher misses the field and the lowercase matcher requires quotes. The CLI sends the credential. | Commit YAML containing a dummy credential in this form. Assert empty stdout in prompt-only mode and no Codex invocation in review mode. |
| 2 | P0 | `qa/src/guard.ts:40` | The pasted-image matcher only recognizes a literal base64 prefix after the comma. | A text file contains a worksheet PNG as a data URL whose first base64 character, `i`, is encoded as `%69`. The image is still recoverable from the URL, and both screens pass it through to Codex. | Commit a percent-encoded data URL for a synthetic PNG and assert whole-range refusal in both modes. |
| 3 | P1 | `qa/src/review-codex-cli.ts:49` | The head's synthetic-fixture hash also exempts the old blob from binary refusal. | The merge base contains an unlisted worksheet JPEG under `qa/fixtures/images/`. The head replaces it with a genuine synthetic JPEG and a matching manifest entry. The CLI accepts the binary change and sends the rest of the prompt. | Replace an unregistered binary JPEG fixture with a registered synthetic JPEG at the same path. Assert refusal, then verify that replacing one registered synthetic fixture with another passes. |
| 4 | P1 | `qa/src/review-codex-cli.ts:25`, `qa/src/review-codex.ts:34` | Binary content displayed as text can survive preflight because the CLI decodes Git output as UTF-8 and the raw-content check looks only for NUL. | Git displays a non-media blob containing invalid UTF-8 and no NUL as a text hunk. Node replaces the invalid bytes with replacement characters and the CLI accepts the range. | Force a `.bin` fixture containing invalid UTF-8 and no NUL to appear in a text hunk. Assert refusal before either output path. |
| 5 | P1 | `qa/src/review-codex-cli.ts:62`, `qa/src/review-codex.ts:65` | Withholding is based on each path independently, so a moved log can be listed as withheld while its contents are sent. | `qa/evidence/logs/run.txt` moves unchanged to `docs/run.txt`. The old path appears under Withheld, and the new path sends the log as an addition. | Move a captured log containing a harmless marker. Assert that the prompt identifies the withheld change and omits the marker. |
| 6 | P1 | `qa/src/review-codex-cli.ts:72`, `qa/src/review-codex.ts:93` | A named task with a missing entry is reported as an unnamed range. | A commit names a task whose entry is absent at the reviewed head. The prompt says no task was named and asks the reviewer to proceed without its acceptance criteria. | Review a commit naming a nonexistent task. Assert that the output identifies the missing task entry by ID. |
| 7 | P1 | `qa/src/review-codex-cli.ts:45`, `qa/src/review-codex-cli.ts:118` | The save uses the original pathname after Codex returns, so the earlier directory check can become stale. | While Codex runs, `qa/reviews/archive` is replaced by a symlink to a sibling directory. Both the temporary write and the rename follow the new parent path and can replace an existing review outside `qa/reviews/`. | Have the Codex stub swap the parent directory after preflight. Assert that an existing sentinel file outside `qa/reviews/` is untouched. |

## Tests that would pass with a wrong implementation

- `qa/src/review-codex.test.ts :: r2 #2: a lowercase api_key with a quoted opaque value is refused; ordinary code is not`: passes if lowercase credential fields are checked only when their values are quoted.
- `qa/src/review-codex.test.ts :: r2 #1: a data URI with a parameter before ;base64 is refused`: passes if the scanner accepts parameters but misses percent-encoded image data.
- `qa/src/review-codex-cli.test.ts :: r2 #3: a synthetic image listed with its sha256 in the MANIFEST passes`: passes if manifest entries are trusted without comparing their hashes, because the fixture always supplies the correct hash.
- `qa/src/review-codex.test.ts :: refuses binary bytes and a pasted image in the diff text`: passes if binary detection recognizes `GIT binary patch` but misses binary bytes rendered in a text hunk.
- `qa/src/review-codex.test.ts :: r2 #5: recorded replies anywhere and every lockfile are withheld`: passes if the CLI sends a captured `.txt` log after it moves out of `qa/evidence/logs/`.
- `qa/src/review-codex.test.ts :: says so when no task is named, instead of leaving the section empty`: passes if a named task with a missing entry produces the same message.
- `qa/src/review-codex-cli.test.ts :: r2 #9: a folder inside qa/reviews linked to a sibling named reviews-… is refused`: passes if the output directory is checked only before Codex runs.

## ACs not shown by the evidence

- T54 AC1: The refusal tests leave gaps for unquoted lowercase credentials, percent-encoded image data, binary bytes in text hunks, and an unregistered old blob replaced by a registered fixture.
- T54 AC2: The cited tests establish prompt formatting and selected path classifications. They leave moved logs and missing named task entries untested at the CLI boundary.
- T54 AC3: The saved reviews cover `950b3fc` and `47ec35c`. The inputs provide no complete record showing how each finding was fixed or rejected. The moved-log and output-directory cases remain reproducible from the diff.
- T54 H1: The inputs contain no record of the parent's review.
- The verify report covers base commit `ae3e3ef`, so it supplies no passing test evidence for reviewed head `31e01e9`.

## Questions

- Did the parent review the brief and the refusal and withholding behavior at `31e01e9`? A sign-off tied to that revision would establish H1.

Verdict: BLOCK — the CLI can send a credential or worksheet photo past both privacy screens.
