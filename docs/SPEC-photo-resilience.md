# SPEC: a full worksheet photo always gets a useful answer

Parent report 2026-12-26: a photo of a whole worksheet in 拍照读题 or 聊一聊 shows nothing for a long time, then
"照片不够清晰或没有读全题目". Branch `fix/worksheet-timeout`. Guards start at R344 (`npm run guards -- --next`).

## Evidence (free replay of replies stored in the local family DB; the failing calls themselves are on the VPS, not inspected)

| Call | What the model returned | Why the whole page was rejected |
|---|---|---|
| 597, 1068 | A complete, correct reading | `prompt` ended "…？（先把 9 和 8 加起来）", not in `？` |
| 768 | 2 good questions | one `points[].explain` was over 200 characters |
| 726 | 2 good questions, a third with broken fields | the third had no `meaning` / `prompt` |

- `parseLesson` (`backend/src/brain/reading.ts`) is all-or-nothing, so each added question or box adds a way to lose the page.
  `visibleLabels` over 15 entries, or differing from the questions, also rejects everything.
- `callAndParse` (`call.ts`) then repeats the same paid call. A 6–9 question page takes 17–23 s per call, so about 40 s before failing.
- `readPhoto` in `web/src/api.ts` aborts at 45 s: a valid retry of a dense page cannot finish.
- Provider: 120 s timeout with one SDK retry, times two attempts: up to 8 minutes. `/api/grade` and `/api/read` send no bytes
  meanwhile, and Cloudflare cuts at 125 s.
- `parseReadableGrade` (`grade.ts`) rejects a whole graded sheet for one item with an empty question; `gradePhoto` checks again.
- `readErrorText` (`Read.tsx`) and `gradeForTool` (`ToolPanels.tsx`) blame the photo for every server error.
- In `Talk.tsx`, `chat.notice` hides the "喵老师在看你的作业…" status, and neither page shows that time is passing.

## Required behaviour

- **P1 Repair, never discard.** Harmless defects are repaired with no second model call: an over-long `explain`, text, keyword or
  option list is clamped; a bad point or keyword is dropped; a `prompt` that is not a question gets a neutral one (remove a trailing
  bracketed hint first: it can give away the method); a missing `meaning` gets a neutral fallback. Never clamp `sentence` or an option's
  text silently: a truncated question is a wrong question, so skip that question instead.
- **P2 Keep the good questions.** A question that cannot be repaired (no sentence, or a match question with no options) is left out
  and its paper label is listed in a new `skipped` field on the lesson. The rest is returned.
- **P3 Inventory check stays (R146.1).** `parseLesson` still throws when labels and questions disagree. That mismatch gets one retry;
  if it persists, or no time is left for a retry, return the readable questions with the missing labels in `skipped`.
  Over 15 labels: keep the first 15 and list the rest in `skipped`. Never omit a question silently.
- **P3b Harmless quirks.** A `null` list (`options`, `visibleLabels`, `rightOptions`) counts as absent, and a capitalised subject
  is accepted. Neither costs a question or a page. A `choose` question
  that came without its choices (`null`, empty or left out) is shown, because she has the paper, and is never marked, not even a sum: her "2" may mean choice ②. A `rightOptions` in the
  wrong shape is named in `skipped`, the graded questions stay, and the grade is not cached. When a retry replaces a first reply, every label
  the first reply wrote and the final page lacks is named in `skipped`.
- **P4 Grading.** Items with an empty question go to `skipped`, each named by its own place on the page, and the others are graded. None left is `no_items`.
  Calculator, reading-confirmation and marking rules do not change. An incomplete result must not be cached.
- **P5 One time budget.** A photo request (read or grade, all attempts and SDK retries) ends within 150 s through the existing `signal`.
  No second attempt when the first used over half of the budget. Out of time is a new code `timeout` (504).
- **P6 Stay connected.** `/api/read` and `/api/grade` use the existing `sendWithKeepAlive`; the web client handles `failedStatus` in one
  shared place, not only in `makePractice`. The client limit for both photo calls sits a little above the server budget (170 s).
- **P7 Honest messages.** Separate the causes: `unreadable` (the model said so) and `no_items` blame the photo; a reply we could not
  parse is a new code `bad_reply` (502) and says 喵老师这次没读好，照片没问题，请再试一次; `timeout`, provider and missing-key errors
  have their own text. One shared pure function serves both pages. An explicit `{"unreadable":true}` is not retried.
- **P8 Visible progress.** While a photo is read, both pages say so at once, and after 15 s say a full page can take about a minute.
  In 聊一聊 this status outranks `chat.notice`. The skipped questions are named on 拍照读题 (拍近一点再拍这几题) and reach the voice sheet
  through the existing `skipped` path if there is one.
- **P9 Diagnosable.** When a reply is rejected or repaired, the server logs the reason, output size and the provider's `finish_reason`,
  with no worksheet text. A reply cut off by the token limit is not repeated unchanged.
- **P10 Failures count as failures.** A model reply that is rejected is stored in the call records as failed with a short reason (cost
  and tokens kept), so the parent page shows it. It was stored as `ok`, which hid this bug.

## Out of scope
Splitting a photo into several calls, changing model, effort or prices, and any live (paid) run.

## Tests
Failing first. Parser: each table row as a synthetic look-alike, plus a property test (one corrupted question in N never loses the
other N-1). Budget and retry with fake timers. Route tests for keep-alive and late failure. Web tests for texts, status priority and
client limits. A browser step in `j11-reading` and `j4-talk-homework` for a slow full page and for a partial page. Free replays:
`npm run eval -- grading`. Never copy text from the family DB into the repository.

### Regression suite (required before merge; parent request 2026-12-26)
Each unit-level row has a correction guard, so C5 stops anyone removing it quietly. The repo cannot prove guards on browser journeys yet, so
G7 and G8 are held by the feature map (their journey cases are required) and by the unit guards R353.1, R354.1 and R354.3. Each must be seen to fail when its old behaviour is put back.

| # | Regression | Level |
|---|---|---|
| G1 | A dense page (15 questions, knowledge boxes, mixed kinds) with one defect of each known type is read with one model call | parser + `/api/read` |
| G2 | Any single damaged question, at any position, never loses the others, and is named in `skipped` | property |
| G3 | The same for a dense graded sheet, as 聊一聊 uses it | `/api/grade` + `gradeForTool` |
| G4 | A slow first reply plus a retry still succeeds inside the client limit; the client limit is always above the server budget | fake timers |
| G5 | A hanging provider ends as `timeout` within the budget, for both routes | fake timers |
| G6 | Every error code has its own text, and only `unreadable` and `no_items` mention the photo; an unknown code never blames it | table |
| G7 | Both pages show progress at once, also while a voice notice is present | browser |
| G8 | A full-page photo gives questions on 拍照读题 and a sheet in 聊一聊, with the skipped question named | browser |
| G9 | A rejected reply is recorded as failed with its reason | unit |
