# Codex review: ae3e3ef...HEAD = ae3e3ef...950b3fc, 2 commits, 9 files

- branch: snowshine0216/agent-verification
- tool: codex-cli 0.177.3
- at: 2026-12-12T03:40:26.586Z
- brief: qa/prompts/review.md (sha256 3808f404ee90)
- tasks: T54
- prompt: 40 KB
- withheld: 0 paths

## Findings

| # | Severity | Where | Finding | Failure scenario | Test that would catch it |
|---|---|---|---|---|---|
| 1 | P0 | `qa/src/review-codex-cli.ts:30` | The privacy check misses rename sources, and the CLI generates a different diff after screening. | A tracked `.env` containing a key is renamed unchanged to `notes.txt`. With rename detection enabled, preflight sees only the destination name and a rename header. Filtering the outgoing diff to `notes.txt` turns it into an addition and sends the key. | Rename a fixture `.env` containing a dummy key. Assert that the whole range is refused and the Codex stub is never invoked. |
| 2 | P0 | `qa/src/review-codex.ts:14` | The scanner ignores unchanged context even though the transmitted patch includes it. | Editing a line beside an existing key puts the key in the Git hunk’s context. The scanner skips that line and Codex receives it. | Edit a line next to a dummy key in a temporary repository. Assert refusal before the prompt is printed or sent. |
| 3 | P0 | `qa/src/review-codex-cli.ts:44`, `qa/src/review-codex-cli.ts:51` | The CLI screens the Git diff, then inserts complete files into the prompt without screening their contents. | An uncommitted edit to the brief contains a pasted photo. A clean commit range passes preflight, and the working-tree brief sends the photo. Unchanged lines in evidence and project rules also bypass the scan. | Put a synthetic data URI in the working-tree brief and a dummy key on an unchanged evidence line. Assert refusal for each through both output modes. |
| 4 | P0 | `qa/src/guard.ts:41`, `qa/src/guard.ts:58` | The content matchers miss key-like lines and pasted images that AC1 requires the script to refuse. | An added JSON property named `"OPENAI_API_KEY"` with a project-format `sk-proj-…` value bypasses both key alternatives. A base64 `data:image/jp2` URL bypasses the image matcher because its subtype contains a digit. | Feed added lines containing a dummy project-format key in JSON and a synthetic JPEG 2000 data URI. Assert refusal for each. |
| 5 | P1 | `qa/src/review-codex-cli.ts:30` | The CLI treats Git’s display-quoted filenames as raw paths. | Under default Git quoting, `backend/data/作业.txt` is returned as a quoted, escaped name. It misses the `backend/data/` check, and the CLI can send the rest of a range that should have been refused in full. | Change a non-ASCII filename under `backend/data/` alongside ordinary code. Assert whole-range refusal using real Git output. |
| 6 | P1 | `qa/src/review-codex.ts:31`, `qa/src/review-codex-cli.ts:28` | The binary check recognizes only `GIT binary patch`, while the CLI’s ordinary diff reports binary changes differently. | An opaque `blob.bin` change produces `Binary files … differ` and passes preflight. If a Git attribute forces that path to be treated as text, raw NUL bytes in the hunk also pass. | Use a temporary repository with a NUL-containing fixture. Assert refusal under both normal binary detection and a text-forcing attribute. |
| 7 | P0 | `qa/src/review-codex-cli.ts:17`, `qa/src/review-codex-cli.ts:32` | Preflight scans stdout without checking whether Git completed successfully. | A large withheld log fills the subprocess buffer before Git reaches an added key in a small source file. Preflight scans a partial patch, then the smaller outgoing diff includes the key. | Make the preflight Git stub return partial stdout with `ENOBUFS`. Assert that neither prompt output nor Codex launch occurs. |
| 8 | P1 | `qa/src/review-codex-cli.ts:35`, `qa/src/review-codex-cli.ts:37` | Git interprets selected filenames as pathspecs when generating the outgoing diff. | On a filesystem that allows a literal `*.json` filename, changing that file and `package-lock.json` makes the lockfile appear in both the withheld list and the outgoing diff. | Change a literal `*.json` file and a lockfile containing a harmless marker. Assert that the prompt names the lockfile and excludes its marker. |
| 9 | P1 | `qa/src/review-codex-cli.ts:42`, `qa/src/review-codex.ts:74` | Task discovery lists files in the working tree even when reviewing a different head. | The reviewed head names T54 and stores its entry in a task file that was renamed in the current checkout. The prompt omits the entry and claims that no task was named. | Review a historical head after renaming its task file in the checkout. Assert that the prompt contains the task entry from the reviewed head. |
| 10 | P0 | `qa/src/review-codex.ts:87`, `qa/src/review-codex-cli.ts:79` | The output path check is lexical, and the write follows symlinks. | If `qa/reviews/T54-codex.md` is a symlink to the tutor database, saving a review through the documented `--out` path truncates the database and replaces it with Markdown. | Point the review path at a disposable database fixture through a symlink. Assert refusal and verify that the target bytes are unchanged. |

## Tests that would pass with a wrong implementation

- `qa/src/review-codex.test.ts :: refuses an image, audio or PDF outside the synthetic folders (%s)` passes if the CLI feeds Git’s quoted display names directly into the path checks. The fixtures use unquoted names.
- `qa/src/review-codex.test.ts :: refuses the DB or anything in backend/data (%s)` passes if the CLI supplies only rename destinations. Every case calls the helper with the protected path itself.
- `qa/src/review-codex.test.ts :: refuses .env but not .env.example` passes if the CLI ignores a nonempty refusal result and still invokes Codex. The test only calls the helper.
- `qa/src/review-codex.test.ts :: refuses binary bytes and a pasted image in the diff text` passes if the implementation recognizes the literal `GIT binary patch` marker and misses the binary output generated by the CLI’s Git command.
- `qa/src/review-codex.test.ts :: refuses a line that looks like a real key, added or removed` passes if the scanner ignores keys in unchanged context that the prompt will transmit.
- `qa/src/review-codex.test.ts :: isSentToReviewer` passes if the predicate returns `false` for `package-lock.json` but the outgoing Git pathspec selects it anyway.
- `qa/src/review-codex.test.ts :: puts the brief first and every input under its own heading` passes if `buildPrompt` emits the evidence filename and drops the YAML body.
- `qa/src/review-codex.test.ts :: says so when no task is named, instead of leaving the section empty` passes if the CLI loses a named task during file discovery and reports that no task was named.
- `qa/src/review-codex.test.ts :: keeps the review inside qa/reviews/` passes if the writer follows a symlink at a lexically valid path and overwrites its target.

## ACs not shown by the evidence

- **T54 AC1.** The unit cases exercise selected helper inputs. They do not demonstrate that the CLI refuses the entire range before printing a prompt or invoking Codex, or that it screens the bytes it ultimately sends.
- **T54 AC2.** The helper tests establish heading order and some path classifications. They do not prove that task entries come from the reviewed head, that evidence bodies are included, or that the outgoing diff excludes the paths listed as withheld.
- **T54 AC3.** The evidence names `qa/reviews/T54-codex.md`, but the supplied inputs contain neither the saved review nor the disposition of its findings.
- **T54 H1.** No parent review evidence is supplied.
- The verify report is for `ae3e3ef`, the base of the range. It provides no run evidence for `950b3fc`.

## Questions

- Was the AC3 review saved separately? Its recorded range and finding dispositions would establish which commits Codex reviewed and how each finding was resolved.
- Which numbered project rules apply to this change? The supplied rules include the non-negotiables, while the brief also asks reviewers to check the rules table from `CLAUDE.md`.

Verdict: BLOCK — the CLI can send a key or photo that AC1 requires it to refuse, and saving a review can overwrite the tutor database through a symlink.
