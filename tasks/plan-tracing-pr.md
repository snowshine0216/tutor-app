# T124 · Send Tutor's traces to Phoenix

Status: **accepted by the parent, 2026-12-25.** Contract: `docs/SPEC-tracing.md`.

Builds step 6 and part of step 7 of [the tracing overview](plan-tutor-tracing-evals.md), using the choices in [part D](plan-tutor-phoenix.md).
Where this page differs from part D, this page is the newer proposal. The differences are listed at the end.

## What is recorded

Every model call, with no sampling, from the moment tracing is switched on.

| Content | Sent to Phoenix |
|---|---|
| Grading, reading, explanations, note picking, practice, Lab, replays, video requests | Prompt and reply, up to 20,000 characters each |
| Voice chat | Final text of what she said and what the tutor said. **New: Tutor does not store this today** |
| Read-aloud | The text, when a paid call was made. Cached audio makes no call |
| Failed and unreadable replies | Yes, marked as errors |
| Model, effort, tokens, cost, time, app commit | Yes |
| Photos | A link to the copy in Tutor, behind the same login |
| Raw audio, keys, request headers, hidden reasoning | Never |

Calls about the same worksheet, reading page or voice chat are grouped as one Phoenix session.

## How it works

Tutor already writes one row per model call to its `usage` table, with the prompt, reply and photo names. That table is the queue.

1. A background sender reads rows newer than its saved position, about every 10 seconds, and posts them to Phoenix as JSON. No new library.
2. Phoenix answers "queued", not "stored". The sender reads the calls back and moves its position only when they are there.
3. Each row has a fixed trace ID, so a retry cannot create a duplicate.
4. If Phoenix is down, rows wait in the database. Tutoring never waits for the sender, and a sender error never reaches her page.
5. Voice text goes into the voice rows of the same table, so the trace page, the clear button and the sender all cover it.
6. Before sending, any configured key value found in the text is replaced with `[redacted]`.

Tracing is off unless `PHOENIX_URL`, `PHOENIX_API_KEY` and `PHOENIX_PROJECT` are all set. Tests, evals and the QA server never set them. The server uses the project `tutor-prod`; made-up data uses `tutor-dev`.

## Clear button

1. Tutor clears its own text and photos, as today, and saves "Phoenix 待清除" with the time.
2. The sender stops sending, deletes everything in the project up to that time, checks that nothing is left, then continues.
3. The page says "已清除" only after that check. If Phoenix is down it shows "Phoenix 待清除" and keeps retrying, also after a restart.
4. The page also says that server backups keep a copy for up to 14 days.

The trace page says today that records stay on this computer and are never uploaded. That text must change, and so must D17 in `docs/SPEC.md`.

## Acceptance

| ID | Yes if … | Proof |
|---|---|---|
| ROWS | every new usage row appears in Phoenix exactly once, including failures, after a retry and after a restart | unit |
| VOICE | each final sentence from her and the tutor is stored once, also in an interrupted turn; no audio is stored; voice rows offer no replay | unit |
| DOWN | with Phoenix refusing, hanging or failing, grading and voice give the same result without waiting, and the rows arrive later | unit |
| SECRET | planted fake keys appear in no request body, log or stored trace | unit |
| CLEAR | clearing removes Phoenix data, also when Phoenix was down or a send was running, and the page never says 已清除 early | unit |
| OFF | without the three settings nothing is sent and nothing else changes | unit |
| PAGE | the trace page shows sent, waiting and 待清除 states, voice text, and correct wording | ui |
| H1 | the parent agreed to the tracing plan; merge, deploy and switching tracing on are not included. The check of one real worksheet and one voice chat in Phoenix is a separate open task for after the merge (parent, 2026-12-25) | human |

## Work

| Step | Who |
|---|---|
| 1. Spec, todo and acceptance entries from this page | Claude |
| 2. Sender, redaction, version stamp and clear, tests first | `agy`, Gemini Helium high |
| 3. Voice text, trace page, SOP and D17 | `agy`, Gemini Helium high |
| 4. Review the code, then test it with made-up data against a throwaway Phoenix 23.2.0 | Claude |
| 5. One full `npm run verify` on the final commit, one independent grade, then the PR | Claude and a fresh reviewer |
| 6. Merge | Parent |
| 7. Create a Phoenix key, add the three settings on the server, restart, then the check in Phoenix | Parent, with exact commands |

Merging changes nothing by itself: tracing stays off until step 7. Affected tests run during steps 2 to 4; the full run happens once.
Corner cases found in review are listed in the PR, not fixed in new rounds. Loss of history, a key leak or broken normal use still stops the PR.

## Not in this PR

- Weekly export of labelled conversations, and the daily report. Until the export exists, notes and labels expire with their trace.
- Automatic expiry inside Tutor. Its own text and photos stay until the clear button is used.
- A fingerprint for each prompt. The recorded commit already identifies the exact prompt.
- Sending older calls. Phoenix starts from the day tracing is switched on.

## Changes from part D

| Part D | This plan | Why |
|---|---|---|
| Keep 90 days | 30 days in Phoenix | Set by the parent, 2026-12-25 |
| 20,000-trace cap, checked daily | No cap, checked on Sundays | Current Phoenix setting. A trace can stay up to 37 days |
| Separate local event files | The existing `usage` table | One copy to clear, and nothing lost while Phoenix is down |
| One action is one trace | One model call is one trace, grouped by session | Simpler. A retry shows as its own trace beside the first |
| Stamp has code, prompt, model and settings | Code, model and effort | Prompt fingerprints come later |
