# Plan for photo reading and worksheet regressions

Approved from `7d833e8` on 18 December 2026. [Acceptance criteria](../docs/SPEC-reading-worksheet-regressions.md) · [Execution checklist](todo-reading-worksheet-regressions.md)

## What the current code establishes

I reviewed [PR 22](https://github.com/snowshine0216/tutor-app/pull/22) (no inline threads), the [repair review](../docs/qa/photo-reading-repair-20261218.md), recent commits, the [correction ledger](../docs/qa/corrections.md) and the J11 and J16 journeys. No matching revert appeared in the log search. These are observations from source and local in-memory calls. They do not establish what the live providers returned on the iPad.

| Area | Evidence and limits | Proposed safeguard |
| --- | --- | --- |
| Recognition | R88 and #1 repeat later-question loss. The reader asks for all questions, accepts a single result, and assigns internal positions independently of printed labels. The 15-item cap counts entries, so label 20 alone cannot explain the omission. | Check a separate inventory of visible complete question labels against extracted blocks in the same response. Test the image and its extraction separately. A type cannot detect an omission from both lists. |
| Read to talk | R126–128 cover playback and stale state. ReadAlong checks the question count in three places. J11 explicitly expects silence for one result. A missed second question can therefore suppress talk. A separate cold-start race remains unproven. | One owner decides whether the current completed read can start chat. Bind to the active lesson, question and playback. Exercise event orders because types alone cannot guarantee browser timing. |
| Answer evidence | R123, R138 and R142–145 show repeated loss or over-trust of keys. Supplying the screenshot stems as English fills with short keys to parseLesson left kind, Sure, bandage and the three foods unresolved. The existing polite test uses an entirely blank reply. Bare Sure is also an affirmation. | Extend checked server-side answer forms for a blank in context, a grounded passage answer and a required list. A list of required items is distinct from equivalent alternatives. Preserve unresolved results where the supporting text is insufficient. |
| Assessment and recording | In-memory assessment returned ambiguous for all three foods and wrong for “I have ten fingers”. R124–125 cover verdicts and help. The recorder reassesses text. A help row can become correct without notifying the UI, which only adds saved receipts. #3 alone does not prove a database write. | One typed result per question and turn feeds reply, persistence and receipt state. Only the server can attest to a stored change. Neither a UI filter nor a transcript check proves the stored count. |
| Key Points | R46 covered selected topics and R54/R94 protected answers. Commit `838ce9b` introduced broad heading removal. In memory, one leaking word reduced a four-word Food list to “Food”. The builder also takes only the first 80 characters of the first topic line. J16 checks question cards without proving section coverage. | Build summaries per selected ID from the complete entry, then filter individual safe points against the final questions. Check the assembled section again. The exact lost words in #7 are unknown. Treat this specific regression as newly reported. |

## Implementation sequence after approval

1. **Isolate the first loss.** Use a synthetic equivalent of #1, separate scripted one- and two-question replies, and the refresh sequence. Compare reader output, parsed lesson, public response, rendered order, audio end and socket start. Test both auto settings. Keep the original private. Capture failing evidence before each repair.
2. **Repair extraction and playback separately.** Add an inventory and extraction consistency check only where it provides a detectable signal. A mismatch follows bounded existing recovery or an explicit re-recognize action, without extra automatic paid calls. Never synthesize missing text or infer completeness from contiguous numbering. Centralize eligibility for natural completion and preserve manual interruption semantics. Update R127 and J11 together if the proposed single-question policy is accepted.
3. **Recover answer evidence before judging.** Reconstruct the expected completed sentence from the printed blank. Validate role, speaker, quoted statement and object against the question. Support contextually justified alternatives like kind without turning an open adjective into an exclusive key. Evaluate complete required lists before the competing-guess branch. Preserve singular/plural constraints and real single-choice controls. Use unrelated names, foods and verbs as counterexamples to hard-coding.
4. **Carry the same decision through storage.** Exercise direct speech, tool calls, typed follow-up, help and duplicate finals. Distinguish the child's current answer from a prompt acknowledgment. Use the existing transactional decision boundary and return the resulting status to all receipt consumers. Verify help → correct, correct → explanation, confirmed miss → correct, previous-session miss, failed writes and late events against isolated SQLite and the dashboard.
5. **Repair Key Points independently.** Trace selected IDs through the request, entries, final repaired batches and summary. Separate display labels from detail extraction. Preserve safe phrases, including those after a filtered word or line, and keep hints separate. Verify preview and PDF with explicit expected phrases per ID. Reuse the existing answer-leak checker and options.

## Verification policy for the proposed implementation

| Stage | Decision | Evidence |
| --- | --- | --- |
| Quick | Required | Failing focused checks first, passing reruns and negative controls. Run `npm run check:fast`, `npm test` and `npm run typecheck` as applicable before commits. |
| Full | Required | Update feature recipes and `npm run feature-map`. Use Playwright on the built fake-provider app with isolated data at desktop, tablet and 390 px. Run J11 and J16 plus J3/J4/J12/J18 controls. Check PDF text, console, actual audio starts, socket counts and attempts API. Save browser evidence in `output/playwright/`. Run `npm run verify` on the clean committed revision and obtain independent read-only grading for that revision and its `qa/runs/` evidence. |
| Deep | Required | Property, model and targeted mutation checks below. |
| Replay | Required | Run `npm run eval -- reading` with all five groups and grading/practice replay for affected prompts. Include generated photo truth, omissions, substituted text, wrong keys, missing tools and duplicate or delayed events. Scripted results prove downstream handling only. |
| Live | Pending authority | Real vision and voice require an approved budget. Report real iPad Safari microphone and audio behavior separately from emulation. No family data writes or service restart. |
| Hosted | Pending authority | No push or PR update during planning. Verify remote checks only after authorized publication. |
| Release | Excluded | No protected merge, rollout or historical data cleanup. |

### Why all three deep checks apply

- **Property-based testing** varies label order, case, punctuation, bilingual framing, sentence completions, list permutations and missing or added items. Generate worksheet selections with one unsafe fragment among safe siblings. Compare with independently authored expected sets. Keep failing seeds.
- **Model-based testing** explores bounded sequences of reload, upload, read, cancel, toggle, replacement, completion and mic failure. A second small model covers help, answer, confirmation, duplicate final, question switch and late receipt. Assert at most one live mic, no stale movement, and no false miss. Pure worksheet formatting needs no state model.
- **Mutation testing** must detect dropping Q20, removing a completion guard, reverting the single-item decision, treating a required list as alternatives, rejecting full-sentence fills, writing a miss after a correct answer, retaining a stale banner, dropping safe words and disclosing answers. Existing `npm run mutate` targets other paths. Add focused, reproducible mutants for the changed branches to the local and CI verification path. Use the current toolchain. Require detection or a documented equivalent-mutant rationale.

### Correction evidence

Use one scoped commit per correction class on an owned non-protected checkout. For each, preserve the failing observation against the pre-fix code, the passing rerun and the passing controls. Bind exact cases in `docs/qa/corrections.md` and `qa/correction-cases.json` to the same checks run by local and CI verification. A policy change must explicitly supersede the conflicting assertion while keeping its other controls. Never claim live recognition from scripted inputs or count a deliberately introduced mutant as proof of the original incident.
