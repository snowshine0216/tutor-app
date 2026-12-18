# Photo reading and worksheet regressions · Proposed changes

Status: proposed for review, 18 December 2026. No implementation approved.

Extend [reading review](SPEC-reading-review.md), [photo reading](../tasks/plan-photo-reading-turns.md) and the [knowledge worksheet journey](../qa/e2e/journeys/j16-notebook.spec.ts). See the [implementation plan](../tasks/plan-reading-worksheet-regressions.md).

## Decisions for review

1. **Automatic mode.** When enabled, tapping 读题目和选项 from idle and finishing naturally starts conversation even for a single recognized question. This narrowly supersedes the single-question exception in R127. The last question still has no next-question invitation. Keep the existing default and respect a saved off setting.
2. **Help and mistakes.** Keep help available in learning history. Help followed by a correct first answer must leave no new wrong entry, increment or stale 错题本 receipt. Preserve genuine earlier misses and deliberate 记为待复习题 actions. No retroactive changes to family records.
3. **Key Points.** With summaries enabled, show the useful, safe content of every selected topic. Preserve R54 and R94 answer protection and English-only rules. If all detail would disclose an answer, use a safe topic-specific cue where possible. A heading alone must not pass the coverage check when safe details exist.

## Acceptance criteria

| ID | Observable result |
| --- | --- |
| P1 | A portrait photo like #1 yields two separate complete passages with printed labels 19 and 20 in order. Mia and Bob stay with their own questions. Handwriting is excluded from prompts and answer authority. Both cards are reachable, and focusing 20 first retains 19. |
| P2 | A known mismatch between visible question inventory and extracted questions never silently succeeds. A genuine single question remains usable. Nonconsecutive and high printed numbers are valid. |
| A1 | After a reload, upload and one Read tap with auto enabled, listening begins once after the last audio segment. Test one and two questions independently. No microphone opens on upload, cancellation, failed playback, stale completion, disabled auto or a reread interrupting a live chat. Mic denial offers an actionable retry. |
| G1 | Accept “Kind.” in the sharing dialogue and both “Sure.” and “Sure, here you are, 对吗？” in the soup dialogue. “Sure” after a next-question invitation still advances once. |
| G2 | Accept the complete chicken, dumplings and corn response in #4, including the spoken restart and absent commas. Ask for missing items when incomplete. Never demand a single item here. Preserve clarification when a single-choice answer genuinely names competing options. |
| G3 | Accept “fingers” and the completed “I have ten fingers” in #5, and “Bandage” after the translation request in #6, including surrounding Chinese speech. Reject shortcuts based on a matching substring, negated answers, contradictory speakers, unrelated guesses or question echoes. |
| G4 | For G1–G3, speech and text acknowledge the correct answer once. No contrary hint, forced retry, false banner, wrong row or failure-count increase. Verify the displayed state and persisted attempts independently, including after reload. Uncertain evidence prompts clarification without a miss. Confirm the child's reading before marking a wrong answer. |
| W1 | Multi-select Food, people and My body across filters. Every selected entry with safe details contributes those details to the first Key Points section in preview and printed PDF, even without a generated tip. Study Tips cannot satisfy this assertion. Keep summary-off behavior and exclude unselected entries. |
| W2 | A single answer-bearing word cannot remove safe siblings or expose any final worksheet answer. Test multiline, long and bilingual entries, reordered selections and regeneration. Preserve question count, type diversity and existing language restrictions. |

## Boundaries

No broad acceptance of arbitrary model keys. Keep calculator precedence, unresolved open questions, unrelated multi-blank protection, private keys and the existing one-session deduplication rules. No live spend, private fixtures in git, new dependencies, locked baseline edits, publication, service restarts or deployment under this plan.
