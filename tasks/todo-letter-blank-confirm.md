# T112 and T112b: todo

Plan: [plan-letter-blank-confirm.md](plan-letter-blank-confirm.md) · Spec: [SPEC-letter-blank-confirm.md](../docs/SPEC-letter-blank-confirm.md)
Started 2026-12-24.

- [ ] **T112 No wrong mark on a letter blank without her yes (PR 1)** · 拍照读题 by voice; see `qa/evidence/T112.yaml` for evidence bindings.
  - Accept: B1 a mistake is saved only after a clear yes to a question about exactly those letters (unit); B2 every fixed-list reply that `main` marks right stays right (unit); B4 other letters and fitting words are asked about, same-sounding words lead to the which-letter question (unit); B7 `check_answer` follows the same rules (unit); B8 other questions unchanged (unit); B9 a J11 step asks about a wrong letter, is refused, then marks the right one (ui); REPLAY the free reading replay passes (eval); H1 parent decisions (human).
- [ ] **T112b Answer format, three unclear steps and one letter at a time (PR 2)** · 拍照读题 by voice; see `qa/evidence/T112b.yaml` for evidence bindings.
  - Accept: B3 English and Chinese openings read all 26 letters and listed spellings (unit); B5 unclear replies step through format, Chinese and move-on/stop offer with Z/Q and no saves (unit); B6 longer blanks collect one letter at a time, support ordinals and single letter names while asked, and do not reopen finished questions (unit); B1, B2, B7, B8 keep T112 rules (unit); B9 J11 step 5 drives three unclear replies and yes with empty attempts (ui); REPLAY free reading replay (eval); H1 parent decisions (human).
- [ ] **T115 Follow-up fixes and restored guard checks after T112** · 拍照读题 by voice; see `qa/evidence/T115.yaml` for evidence bindings.
  - Accept: C1 on the contraction whole-word blanks `It's a ____.`, `That's a ____.` and `I'm a ____.` (key `cat`), T115 asks first with `mainWrongConfirm` only where `main` already returned a confirm or a wrong verdict (never asking or marking wrong where `main` gave `none`, and leaving right verdicts right): `um, dog`, `uh, dog`, `嗯, dog`, `yes, dog`, `yeah, dog`, `ok, dog`, `dog, um`, `dog, yes` and `b` confirm with the trimmed candidate; `对, dog`, `dog 老师`, `dog老师` and the 51 everyday-phrase combinations where `base` gives `none` stay `none`; `ice cream!`, `ice cream.`, `ice-cream`, `dog, no`, `dog, cat`, `I said dog`, `I think yes`, `yes, I think`, `um, I mean`, `yes, I mean`, `I mean, yes` and `um, right` match `base`; `dog`, `dog, please`, `a dog`, `it's a dog` stay wrong; `RIGHT_REPLIES_FROM_MAIN` stay right at once and `yes, cat 老师` is praised at once (accepted difference, `main` gave no verdict); `um, is that right?` followed by `yes` in `readingKit` asks nothing and saves nothing; on an open confirm question opened by `嗯, dog` (speech or `check_answer`) only a clear yes with no question mark saves while move-on replies skip without saving, other `AFFIRMATION` matches ask again, questioned replies save nothing, and other whole-word questions stay unchanged (unit); C2 `askedExact` and the standalone judge accept the exact backend question only when it starts at the beginning or after `. ! ? 。 ！ ？` or a line break (32,000 full stops + `Wait` finishes in under 50 ms), ignoring case, quotes and punctuation, and `letter-rule-gen.ts` includes a mid-sentence line (unit); C3 `yes⁇`, `yes⁈`, `yes⁉`, `yes‽` are treated as asking via one shared question-mark constant in `shared/src/blank-*.ts` and the judge rejects those marks and `I think yes` (unit); C4 R233.29, R233.36, R233.47, R233.164 and R233.174 check exact current behaviour without weakening (unit); REPLAY the free reading replay passes (eval); H1 parent decisions (human).

## Phase 0 · Prepare
- [x] **P0.1 Branch.** `feat/t112-blank-confirm` from `4e36007`, squashed and rebased on `main`. Accept: typecheck and all tests pass.
- [x] **P0.2 T113's own records removed.** Accept: `npm run verify:checks` passes without a new ledger row or case list.
- [ ] **P0.3 Guard list.** Every guarded letter test whose result changes, old and new. Accept: the parent has seen it. *(41 entries in `qa/src/guards/changes.ts`; awaits owner review.)*
- [ ] **P0.4 Records.** Spec, plan, todo and handoffs on the branch; the parent's answers in the spec; T112 and T112b in `tasks/acceptance.yaml`. *(`T112` added in p7; `T112b` added in PR 2.)*

## Phase 1 · Failing tests
- [x] **P1.1 B1 conversations.** Accept: fails on the P0.1 code, and its judge does not import the app's reader.
- [x] **P1.2 Carried-over cases.** Accept: every row of the spec's section 11 and of both review files is in the table or named as left out, with a reason.
- [x] **P1.3 B2 list.** Accept: made from `main`, fixed seeds, passes on `main`.

## Phase 2 · T112 (PR 1)
- [x] **P2.1 Blank.** Accept: one list of right answers; the clue decides between readings.
- [x] **P2.2 Reader.** Accept: no result called wrong; 180 words of talk under 50 ms.
- [x] **P2.3 Turn.** Accept: only its yes branch makes a `Confirmed` value.
- [x] **P2.4 Connect.** Accept: one save function; B1, B2, B4, B7, B8 pass.
- [x] **P2.5 Delete the replaced code.** Accept: nothing unused is left; B1 and B2 still pass.
- [x] **P2.6 Early Codex review of the structure.** *(cx1 review completed; findings fixed in p8.)*
- [ ] **P2.7 B9 browser step, replay, mutations, feature file, evidence.** *(All written: feature files, `R271.1`–`R271.9`, B9 journey with its `o -> yes` control, evidence file. Closed by P2.9's full run; the parent chose on 2026-12-24 to publish without a live try.)*
- [ ] **P2.8 The parent commits the changed guards.**
- [ ] **P2.9 Full verify, grade, push, PR.** The merge waits for the parent.

## Phase 3 · T112b (PR 2), after PR 1 is merged
- [x] **P3.1 Answer format** (B3). Accept: (26 × 2 + 39) spellings (with `double-u` supplied as `"double u"`) × 29 openings (right and wrong: 5,278 checks), `第N个是` ordinals, edge bounds, doubtful Chinese framing tails and 180-word reply < 50 ms pass in `blank-format*.test.ts`.
- [x] **P3.2 Unclear steps** (B5). Accept: English format, Chinese format, move-on/last-question offer, Z/Q, offer yes/no words, `noteBotTurn` safety and `/ws/voice` routes pass in `letter-steps.test.ts` and `letter-steps-voice.test.ts`.
- [x] **P3.3 One letter at a time** (B6). Accept: ordered/indexed/replaced parts, bare `"oh"` counted as O when an O is missing and other single letter names (such as `"you"`) only while asked, three section 6 examples and coming back to question 1, read-only `check_answer` (a refusal clears collected letters), finished-question guard and `/ws/voice` route pass in `letter-steps-parts.test.ts` and `letter-steps-voice.test.ts`.
- [ ] **P3.4 Same checks as P2.6 to P2.9.**

## Known gaps and later ideas
- A paraphrased model question after `check_answer` does not count as asking the exact letter, so a following `yes` costs one extra question.
- `我特别确定是A` costs one extra question because 别 inside 特别 counts as a negation (then A is marked right).
- 22 random mixed replies in `backend/src/voice/tools/letter-invariants.accepted.json` differ from `origin/main`: 21 save nothing and ask again instead of saving right, and one continues after an answer already marked right (checked on fixed seeds, not every possible reply).
- `"回答是什么？A"` asks again / returns unclear because of the question mark and unknown Chinese.
- `a _ I girl.` (ambiguous `a` / `I` spacing edge case).
- `reading-fill-wrong.ts` nested repeats on the ordinary path were left untouched.
- `check_answer("no")` while letters are being collected clears them (during the move-on offer it keeps them); an unclear `check_answer` after all letters were given can cost one more question, and a letter given by position right after it can be put together with the earlier letters (still asked before anything is saved); `"oh"` after a finished single-letter question can open it again, as on main.
- Remaining PR 2 notes: keep gap boundaries in `BlankReading` and use one shared correctness operation (partial answers are now in `LetterState.parts`).
- When both Z and Q are in the answer (`_ u i z`, quiz), the example letter Q gives the missing letter away; nothing is saved.
- Typed answers are read exactly as on main: a short typed question (`O?`, `b 对吗？`, `空格里填O，没错吧`) is marked at once (guard R131.1 expects it), and typed `the blank is A` is not graded.
