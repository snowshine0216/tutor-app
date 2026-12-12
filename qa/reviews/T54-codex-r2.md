# Codex review: ae3e3ef...HEAD = ae3e3ef...47ec35c, 3 commits, 11 files

- branch: snowshine0216/agent-verification
- tool: codex-cli 0.177.3
- at: 2026-12-12T03:46:30.200Z
- brief: qa/prompts/review.md (sha256 3808f404ee90)
- tasks: T54
- prompt: 69 KB
- withheld: 0 paths

## Findings

| # | Severity | Where | Finding | Failure scenario | Test that would catch it |
|---|---|---|---|---|---|
| 1 | P0 | `qa/src/guard.ts:40` | Both privacy screens miss image data URIs with a media-type parameter before `;base64`. | A changed text file contains `data:image/png;name=worksheet.png;base64,…` with a photo payload. The prompt includes the payload and the CLI sends it to Codex. | Commit a parameterized data URI containing a harmless synthetic image. Assert refusal in both modes, no prompt on stdout, and no Codex invocation. |
| 2 | P0 | `qa/src/guard.ts:59` | The key matcher misses lowercase credential fields whose values lack an `sk-` prefix. | An added JSON line contains `"api_key"` with a 32-character opaque credential. Both screens pass it through to Codex. | Commit a JSON fixture with a lowercase `api_key` and a dummy credential. Assert refusal before stdout output or Codex invocation. |
| 3 | P1 | `qa/src/review-codex.ts:8`, `qa/src/review-codex.ts:34` | A synthetic-folder prefix exempts media and binary notices from refusal without establishing that the file is synthetic. | A real worksheet JPEG is accidentally saved under `qa/fixtures/images/`. The CLI accepts the range and sends the rest of the prompt with the JPEG's binary notice. The JPEG bytes are absent in this case, but AC1 requires refusal of the whole range. This repeats the directory-only trust failure described in R28. | Add an unregistered image under `qa/fixtures/images/` alongside a code change. Assert whole-range refusal, then verify that a registered synthetic fixture still passes. |
| 4 | P1 | `qa/src/review-codex-cli.ts:34`, `qa/src/review-codex.ts:24` | Binary refusal depends on Git displaying `a/` and `b/` prefixes. | With `diff.noprefix=true`, Git reports a changed `blob.bin` as `Binary files blob.bin and blob.bin differ`. The matcher misses it and the CLI accepts a range AC1 requires it to refuse. | Set `diff.noprefix=true` in a throwaway repository, change a binary fixture, and assert refusal before output in both modes. |
| 5 | P1 | `qa/src/review-codex-cli.ts:49`, `qa/src/review-codex.ts:57` | Withholding follows the current pathname, so moving a recording out of a withheld directory exposes its contents. The lockfile check also covers only `package-lock.json`. | A recorded reply moves from `qa/evals/practice/run.replies.json` to `docs/run.replies.json`. The old path appears under Withheld and the same reply appears as an addition in the outgoing diff. An `npm-shrinkwrap.json` change is also sent. | Move a reply containing a harmless marker and change an npm shrinkwrap file containing a second marker. Assert that the prompt names the withheld files and contains neither marker. |
| 6 | P1 | `qa/src/review-codex.ts:68` | Task extraction stops at the first blank line, including a blank line inside the task entry. | A named task has a paragraph of description, a blank line, and then an indented `Accept:` line. The reviewer receives the description and loses the acceptance criterion. | Place an indented `Accept:` line after a blank line within a named task. Assert that the prompt includes it and excludes the next task. |
| 7 | P0 | `qa/src/review-codex.ts:36`, `qa/src/review-codex-cli.ts:47` | Refusal messages can print the credential they detect when it appears in a filename. | Git emits a changed filename containing a key-shaped value. The diff scanner flags the header, then includes the same filename verbatim in the error on stderr, violating R17's logging rule. | Commit a text file whose name contains a dummy key. Assert refusal and confirm the dummy key is absent from both stdout and stderr. |
| 8 | P0 | `qa/src/review-codex-cli.ts:41`, `qa/src/review-codex-cli.ts:100` | The save truncates an existing file in place. The symlink precheck leaves hard-linked files exposed and expires during the model run. | A review path is a hard link to the tutor database. It passes the symlink and directory checks, and saving the review replaces the database's contents with Markdown. A symlink introduced after the precheck can also redirect the write. | Point the output at a hard link to a disposable database fixture. In a second case, have the Codex stub pause while the output path is replaced with a symlink. Assert the fixture bytes remain unchanged in both cases. |
| 9 | P1 | `qa/src/review-codex-cli.ts:42` | The directory check accepts siblings whose names begin with `reviews`. | With `qa/reviews/archive` linked to `qa/reviews-copy`, saving to `qa/reviews/archive/t.md` passes the prefix check and writes to `qa/reviews-copy/t.md`. | Use a symlink to a similarly named sibling directory. Assert refusal before Codex runs and confirm that no review is written there. |

## Tests that would pass with a wrong implementation

- `qa/src/review-codex-cli.test.ts :: #1: a tracked .env renamed to an innocent name is refused, and codex is never called` passes if `.env` path refusal is deleted. The removed line contains a dummy key, so the content scanner still rejects it and reports `.env`.
- `qa/src/review-codex.test.ts :: #6: a binary file outside the synthetic folders is refused; a synthetic one is not` passes if every binary under a synthetic directory is trusted without checking its manifest. It also passes if prefixless binary notices are ignored.
- `qa/src/review-codex.test.ts :: #4: a project-format key in JSON and a data URI whose subtype has a digit are refused` passes if the matchers ignore lowercase credential names and image data URIs with media-type parameters.
- `qa/src/review-codex.test.ts :: puts the brief first and every input under its own heading` passes if `buildPrompt` emits the evidence filename and omits the YAML body.
- `qa/src/review-codex-cli.test.ts :: #8: a file literally named *.json does not pull the withheld lockfile into the diff` passes if withholding recognizes only `package-lock.json` and sends `npm-shrinkwrap.json`.
- `qa/src/review-codex.test.ts :: cuts one task out of a todo list` passes if task extraction stops at the first blank line and drops a later indented `Accept:` line.
- `qa/src/review-codex-cli.test.ts :: #10: --out through a symlink is refused before codex runs, and the target is untouched` passes if the writer follows a hard link or a symlink introduced after the initial check.

## ACs not shown by the evidence

- **T54 AC1.** The cited unit tests leave gaps in whole-range refusal for unregistered fixture media, prefixless Git binary notices, parameterized image data URIs, and lowercase credential fields.
- **T54 AC2.** The cited tests leave gaps in withholding moved recordings and other lockfiles, preserving task criteria after a blank line, and including the evidence YAML body in the transmitted prompt.
- **T54 AC3.** The saved artifact records a Codex review through `950b3fc`. The supplied revision still has failure cases for the earlier review's matcher, binary-detection, and output-write findings, so the artifact does not establish that each finding was fixed or rejected with a reason.
- **T54 H1.** The inputs contain no record of the parent's review.
- The supplied `npm run verify` pass is for the base commit `ae3e3ef`. It does not establish that the unit or integration tests ran and passed at `47ec35c`.

## Questions

- Did the parent complete H1 for this revision? A record of that review would establish sign-off on the brief and the refusal and withholding rules.

Verdict: BLOCK — the CLI can transmit photos or keys that AC1 requires it to refuse, and saving a review can overwrite the tutor database.
