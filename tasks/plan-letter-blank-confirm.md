# Plan: T112 — ask what goes in the blank before marking it wrong

Status: **accepted by the parent on 2026-12-24, with the recommended answer to all four questions in section 7.**
Spec: [SPEC-letter-blank-confirm.md](../docs/SPEC-letter-blank-confirm.md) · Tasks: [todo-letter-blank-confirm.md](todo-letter-blank-confirm.md) ·
Why: [handoff](../docs/handoffs/2026-12-23T203500-t113-to-t112-structural.md)

On 2026-12-24 the parent chose option B: T113 is not published alone. T112 is built on its branch and both go out together.

## 1. What changes

Today a reply on a letter blank can be judged "wrong" in several places, and each new phrase ("good", "again", "son") needs its own exception.
After this, **"wrong" is no longer something a reply can be.** A mistake can only come from a yes to a question that names the letters.
A phrase nobody thought of then costs one more question, not a false mistake.

## 2. The new structure

| Part | Job | Replaces |
|---|---|---|
| **Blank** `shared/src/blank-fills.ts` | From the printed line, key and clue: the word, its missing letters and what else counts as right. One list | The two readings kept side by side in T113 (`before`, joined forms) |
| **Reader** `shared/src/blank-reply.ts` | Turns a reply into one of: right, these letters, sounds like the right word, yes, no, asking back, command, help, unclear. It never says "wrong" and does not know which question is open | `letter-mixed`, `letter-spelled`, most of `letter-name` and `letter-clean` |
| **Turn** `backend/src/voice/tools/letter-turn.ts` | From the open question and that result: what to say, what stays open, what to save | `letter-reply` and the letter half of `letter-confirm` |
| **Save** in `backend/src/voice/tools/reading.ts` | One function instead of four places. For a letter blank it takes a wrong answer only with a `Confirmed` value, which only the Turn's yes branch can make | Four separate `onAnswer` calls |

Rules that follow from this:

- **What `main` marks right stays first.** Its matching of right answers is kept and runs before the new reader.
- **Speech and `check_answer` use the same Turn.** A tool call can never count as her yes.
- **"Next", "repeat" and "why" never count as yes**, and the reaction to them does not depend on whether her guess was right.
- **Long replies are cheap.** The reader goes through the words once. A reply over 40 words that is not right is unclear.
- Whole-word blanks, choices, matching, maths and Chinese do not enter this code.

## 3. Two pull requests

**PR 1, T112: no wrong mark without her yes.** Includes the T113 fix (`It is a c _ t.`). When a reply is unclear the tutor uses today's
`Which letter is missing? Just tell me the letter.` Several missing letters are answered in one reply, as today.

**PR 2, T112b: helping her answer.** The answer format ("the blank is A", 空格里填 A), the three unclear steps, and one letter at a time.

PR 1 closes the false mistakes. PR 2 changes only what the tutor says next, so it can be tried and adjusted separately.

| Spec criterion | PR |
|---|---|
| B1, B2, B4, B7, B8, B9, REPLAY | 1 |
| B3 (format), B5 (unclear steps), B6 (several letters) | 2, with B1, B2 and B7 checked again |
| H1 | both |

## 4. Order of work

**Phase 0 · Prepare**
1. Branch `feat/t112-blank-confirm` from T113's `4e36007`, squashed to one commit and rebased on the current `main` (the parent's choice).
2. `main` replaced the corrections ledger with guards in the tests (PR #30). Drop T113's row R260 and its case list; the new tests carry guards.
3. List every guarded test that must change, with the old and new result. About 190 guards sit in 22 letter test files.

**Phase 1 · Failing tests first**
4. The B1 test: generated conversations, spoken and through `check_answer`. It looks only at what the tutor asked, what she said and what was
   saved, never at the app's own reading. It must fail on the current code.
5. All carried-over cases from the spec's section 11 and both review files, as one table of expected results.
6. The fixed B2 list: every reply `main` marks right in the existing tests, plus generated ones with fixed seeds.

**Phase 2 · PR 1**
7. Blank, then Reader, then Turn, each with its own tests, not yet connected.
8. Connect them in `reading.ts`: one save function, spoken replies, "answer + next", `check_answer`.
9. Delete the replaced code and the exceptions it held.
10. **Checkpoint: early Codex review of the structure**, before the records are written.
11. J11 browser step (B9), free reading replay, `npm run mutate`, feature file, evidence.
12. The parent commits the list of changed guards. Then full verify, Codex grade, push, PR.

**Phase 3 · PR 2**, after PR 1 is merged
13. Answer format and letter-name spellings (B3).
14. Unclear steps (B5).
15. One letter at a time (B6).
16. Same checks, grade and PR as above.

## 5. How it is checked

| Stage | Decision |
|---|---|
| quick, full | Required: `npm run check:fast` while working, `npm run verify` and `verify:done` before the grade |
| deep | Required: generated conversations (B1), fixed comparison with `main` (B2), targeted mutations of the Turn and the save function |
| replay | Required: free reading replay |
| live | Waits for the parent: a short paid try with real speech |
| hosted | Reported from GitHub's own checks |
| release | Not included |

**Which findings stop publishing.** This is meant to end the long review loop:

- Stops it: a mistake saved without a clear yes, an answer on the B2 list no longer marked right, a changed result outside letter blanks, a slow
  or crashing backend.
- Goes on the list for later: any other reply that costs an extra question or gets a clumsy sentence.

The coordinator decides which kind a finding is (the parent, 2026-12-24: Codex is too strict about corner cases).

If a stopping finding needs a special case for one phrase, the design is wrong there, and I come back to the parent before adding it.

`agy` (gemini-helium-high, high effort) writes code and tests. The coordinator writes the briefs, reviews each diff and runs the full checks.
Codex (`gpt-6.3-astra`, medium) reviews and grades in a fresh session.

## 6. Risks

- **Changed guards.** Tests that expect an immediate wrong mark or the old question must change on purpose. `main` accepts a removed or renamed
  guard only through `qa/src/guards/changes.ts`, committed by the parent. Keeping test names and rewriting only the results keeps this list short.
- **Fewer recorded mistakes.** Accepted in the spec (section 8.1). 学习情况 will show fewer than today.
- **More turns** for wrong answers: one question each time.
- **Real speech is untested.** "blank" may be heard as "black". Only the live try can show it, and only PR 2 depends on it.

## 7. Decisions (all accepted as recommended, 2026-12-24)

1. **Two PRs or one.** Recommended: two, as in section 3. One PR would hold the `cat` fix back until the wording work is done.
2. **What "still marked right" (B2) is compared with.** Recommended: `main`, on the fixed list of step 6. T113 was never published, and it
   accepts a few wrong words, such as "my" for Amy or T-E-A for ate. With a printed clue, only the word in the clue then counts. Without a clue
   both readings stay accepted ("way" for away).
3. **She repeats the letter instead of saying yes.** `The blank is the letter "B". Right?` "B." Today that counts as yes. Recommended: ask
   once more, then `Which letter is missing?`, and save nothing. If she says P and it is heard as B twice, a mistake would otherwise be saved.
4. **Typed answers** (`/api/read/ask`), which the spec does not cover. Recommended: a typed letter or fitting word is still marked at once,
   because nothing can be misheard. Other typed words ("good") no longer save a mistake.
