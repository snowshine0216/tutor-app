# Spec: T112 — ask what goes in the blank before marking it wrong

Status: **Accepted by the parent on 2026-12-23, with the recommended choice for all items in section 8.** Built in two PRs: T112 (section 8, item 5), then T112b.
Start condition, set by the parent: T112 starts only after the F03 (T110, PR #28), T113 and F08 (T111, PR #27) PRs are all merged.
Replaces the planned word-fit rule (old T112, branch `fix/word-fits-pattern`), which will not be used.
Changed by the parent on 2026-12-24: T113 is not published alone. T112 is built on its branch (`4e36007`) with `main` merged in.

## 1. Goal

On a missing-letter blank (`c _ t`), a wrong mark is saved only after she says yes to a question that names what goes in the blank.
Right answers are still marked at once.

This follows the project rule "Never mark an answer wrong without first confirming the reading". Today it is broken for most
one-word replies. It also replaces a growing list of special cases: each review of F03 found another phrase that was marked wrong.

## 2. How the tutor reacts

| Her reply | Tutor | Saved |
|---|---|---|
| Right, in any form marked right at once today ("a", "cat", "c a t", "填 a") | Praises at once | As today for a right answer |
| Names a letter that is not right ("o", "the blank is O") | `The blank is the letter "O". Right?` | Nothing yet |
| A word that only sounds like a letter ("oh", "you", "el"), right or not | The same question, as for "you" today | Nothing yet |
| A word that fits the print with another letter ("cot") | The same question, with the letter from the word: O | Nothing yet |
| A word that sounds like the right word but is spelled otherwise ("sea" where "see" is right) | `Which letters are missing?` (`Which letter is missing?` for one) | Nothing |
| Anything else ("good", "dog", a wrong sentence) | Unclear, section 4 | Nothing |
| "Next", "help", "say it again" | As today | Nothing |

After the question:

| Her reply | Tutor | Saved |
|---|---|---|
| A clear yes ("yes", "Oh, yes!", "对") | Praise if the letter is right. If not: not quite, and the right answer, as today | As today for a right answer, or one mistake: the letter she confirmed |
| No | `Okay. Which letter goes in the blank?` | Nothing |
| The right answer | Praises at once | As today for a right answer |
| Another letter | Asks about the new letter | Nothing |
| The same letter again, not right | Asks once more, then which letter is missing | Nothing |
| "Yes?", a hesitation | Asks the same question again | Nothing |
| Anything else | Unclear, section 4. The old letter is dropped, so a later yes saves nothing | Nothing |

A yes counts only if the tutor's last line asked about exactly those letters; otherwise the tutor asks again and saves nothing. A questioning or doubtful yes (such as "is that right", "可能，对", "对吧", or "对不对") also asks the same question again without saving.

## 3. The answer format

She may say any of these, in English or Chinese. None is required: "a" or "cat" alone is enough.

- "the blank is A", "blank is A", "the letter is A", "letter A"
- "空格里填 A", "空格是 A", "填 A"
- "the first blank is O", "the second blank is U", "第一个空填 O", "第二个空填 U"

After such an opening, the next word is read as a letter. So "the blank is you" is U, without a question when U is right.
Spellings of letter names that are marked wrong today ("el", "ef", "cee", "es", "wy") are read as letters too. Said alone they
lead to the question, like "you".

## 4. When the reply is unclear

Nothing is saved at any step. The count starts again after a clear reply or on a new question.

1. First time: `Tell me like this: the blank is Z. Which letter goes in the blank?`
2. Second time, in Chinese: `可以这样说：空格里填 Z。你觉得空格里填哪个字母？`
3. Third time: `没关系，我们先做下一题，好吗？` Yes moves on. No goes back to step 1. On the last question it offers to stop here instead.

The example letter is always Z, so it cannot give the answer away. If Z is in the answer, it is Q.
Chinese also comes at once when she says she does not understand or asks for it, as today.

## 5. Several missing letters

For `h _ _ s e` or `b _ n _ n a`, all letters or the whole word in one reply are still marked right at once. Otherwise the tutor
asks for one letter at a time, so she does not have to remember "first" and "second":

1. `What is the first missing letter?`
2. `And the second one?` (and so on)
3. All right: praise. Otherwise: `The blanks are the letters "A, I". Right?` Only a yes saves a mistake. No starts again at the first.

- One letter alone ("o") counts as the first, and the tutor goes on to the second.
- If she says which one ("the second blank is U"), it goes there.
- The whole word, when right, ends this at any point.
- An unclear reply repeats the same step and follows section 4.

## 6. Example conversations

"Today" was measured on the F03 branch (3284cc5) with the fake voice provider, not with real speech.

| Print, answer | She says | Today | With T112 |
|---|---|---|---|
| `c _ t`, a | "a" or "cat" | Right | Right |
| `c _ t`, a | "o" | Mistake "o" at once | `The blank is the letter "O". Right?` → "yes" → mistake "o" |
| `c _ t`, a | "o", then "no, a" | Mistake "o" at once | Asked about O → right, no mistake saved |
| `c _ t`, a | "cot" | Mistake "cot" at once | Asked about O |
| `c _ t`, a | "good" | Mistake "good" at once | Shown the format, nothing saved |
| `c _ t`, a | "the blank is a" | Not understood | Right |
| `m i _ k`, l | "el" | Mistake "el" at once | Asked about L → "yes" → right |
| `a____ apple`, n | "en" | Mistake "en" at once | Asked about N → "yes" → right |
| `h _ _ s e`, ou | "o", then "u" | Asks for the letters twice, never right | `And the second one?` → right |
| `h _ _ s e`, ou | "oh I see", twice | Mistake "ic" | Shown the format, nothing saved |
| `c _ t`, a | Three unclear replies | The same question three times | Format, Chinese, then offers to move on |

## 7. Scope

**Included:** missing-letter blanks in 拍照读题 by voice, both when the server answers directly and through `check_answer`.

**Which blanks count:** as in T110 and T113, with one addition. An a or I joined to three or more underscores counts when the answer is
a single letter or a word starting with that printed letter (`a____ apple`: n or an). `I____ a girl.` with "am" stays a whole-word blank.

**Not included**
- Whole-word blanks, choices, matching, maths and Chinese homework. They behave as today.
- Written answers on a photo (检查 page).
- What happens after a confirmed mistake: the tutor still says the right answer at once.
- Better hearing of similar letters (B, D, P). The question gives her a chance to say no.

**Still possible after this**
- A yes to the wrong letter saves a mistake.
- Where the blank's own word is a yes-word (`y e _`), "是" can still confirm the letter asked about.
- Without a printed clue, both readings beside an a or I count ("way" for away).

Decided 2026-12-24: on whole-word blanks after a contraction (`It's a ____.`, `That's a ____.`, `I'm a ____.`), T115 asks `Did you say "<word>"?` with the trimmed candidate only where `main` already gave a confirm or a wrong verdict (`um, dog`, `uh, dog`, `嗯, dog`, `yes, dog`, `yeah, dog`, `ok, dog`, `dog, um`, `dog, yes`, and `b`). Where `main` gave no verdict, it never asks or marks her wrong and the voice model answers (including `对, dog`, `dog 老师`, `dog老师`, `um, is that right?`, and the other 50 everyday-phrase combinations tested where `base` gives `none`). Right verdicts stay right at once. One difference is accepted by the parent: a right answer with a hesitation or yes word in front and `老师` at the end, such as `um, cat 老师` or `yes, cat 老师`, is praised at once, where `main` gave no verdict. When `嗯, dog` opens the confirm question, a clear yes saves that word, "next" moves on and saves nothing, "I understand" or "yes?" saves nothing, and a new answer is graded as usual. Other whole-word blanks keep the old rule for "next" until a later round.

## 8. Choices for the parent (decided 2026-12-23)

1. **The question hints that she is wrong.** A plain right letter is praised at once, so a question often means "not right", and she may
   learn to say no and try again. Fewer real mistakes would then reach 学习情况.
   - **A (chosen):** accept this. She gets a second try, and the saved mistakes are ones she really meant.
   - **B (not chosen):** ask about every single letter, right or wrong. No hint, but one more turn on every letter answer.
2. **Wording.** `The blank is the letter "A". Right?` (chosen) or `The blank is A. Right?` The spoken letter A alone can sound
   like the word "a".
3. **After the third unclear reply** the tutor offers the next question and saves nothing (chosen). Not chosen: also marking
   the question 待复习 so the parent sees it.

4. **Same-sounding words** (added and decided 2026-12-23). When speech recognition writes "sea" and "see" is right, she cannot hear the
   difference in `Did you say "sea"?`, and a yes saved a mistake.
   - **Chosen:** ask which letters are missing and save nothing. This replaces, for these words only, the accepted T110 rule L3 that a
     heard word that fits the print stays that word. It covers unspaced blanks (`We s__ a cat.`) and spaced ones (`I s _ _ a cat.`).

### Decided with the plan (2026-12-24)

5. **Two pull requests.** T112: no wrong mark without her yes, with the T113 fix. T112b: the answer format (section 3), the three unclear steps
   (section 4) and one letter at a time (section 5). Until T112b an unclear reply gets `Which letter is missing? Just tell me the letter.`
6. **"Still marked right" (B2)** is measured against `main` on a fixed list of replies. T113 accepted a few wrong words ("my" for Amy); when a
   clue is printed, only the word in the clue counts. Without a clue both readings stay accepted.
7. **The same letter said again is not a yes.** The question is asked once more, then she is asked which letter is missing. Nothing is saved.
   A right letter said again is marked right.
8. **Typed answers:** a typed letter or fitting word is marked at once, because nothing can be misheard. Other typed words are not graded.
   The answer format of section 3 is for voice only; typed answers are read as before T112b (the parent's choice, 2026-12-25).
9. **Reviews:** the coordinator judges which review findings matter. A false mistake, a lost right answer on the fixed list, a change outside letter
   blanks, or a slow or crashing backend stops publishing. Other findings are recorded for later.
10. "black" and "plank" after "the" (or alone before "is") count as "blank", because speech recognition may write them (chosen by the coordinating agent on 2026-12-25; the parent may change it).
11. Longer blanks get the same hints with "first", "second" (chosen by the coordinating agent on 2026-12-25; the parent may change it).
12. On the last question the third line is `没关系，我们先做到这里，好吗？`; yes saves nothing and she can still try (chosen by the coordinating agent on 2026-12-25; the parent may change it).
13. Only what she says out loud moves the steps on; `check_answer` only looks (chosen by the coordinating agent on 2026-12-25; the parent may change it).
14. While the tutor asks for one letter of a longer blank, a letter name alone ("you", "pea") counts as that letter (chosen by the coordinating agent on 2026-12-25; the parent may change it).

## 9. Acceptance criteria

Each is a yes/no question, checked by unit tests and on the real `/ws/voice` route with a database and fake providers.

- **B1** Is a mistake on a letter blank saved only when her last reply was a clear yes and the tutor's last line asked about exactly those
  letters? Checked on generated conversations as well as listed ones.
- **B2** Is every reply on the fixed list of replies that `main` marks right still marked right, no later than on `main`?
- **B3** Is each form in section 3 read as its letter, for all 26 letters and their listed spellings?
- **B4** Does a word that fits the print with other letters lead to a question about those letters, and any other word save nothing? Does a word that sounds like
  the right one ("sea" for see, "pee" for pea, "tee" for tea) lead to the question about the missing letters, never to a saved mistake?
- **B5** Do unclear replies follow the three steps in section 4, and is the example letter never in the answer?
- **B6** Do blanks with several letters follow section 5, including "the second blank is U" and a whole word in the middle?
- **B7** Does `check_answer` follow the same rules, never confirm by itself and never save an unconfirmed mistake?
- **B8** Are question types outside section 7 unchanged from the base?
- **B9** Does a J11 browser step show a wrong letter asked about, refused and then answered right, with no mistake saved?
- **REPLAY** Does the free reading replay still pass?
- **H1** Did the parent accept this spec, and either see a live try with real speech or accept going without one?

**Not provable for free:** whether speech recognition writes "blank" correctly when she says it. It may hear "black" or "plank". That
needs a short live try, which costs money and waits for the parent's go-ahead. Until then the short answers ("a", "cat") must keep working.

## 10. Building it

1. Write B1 as a failing test on generated conversations first.
2. Put the rule in one place: on a letter blank, a wrong verdict becomes a question or an unclear reply.
3. Add the answer format, the unclear steps, then one letter at a time.
4. Remove the T110 rules that only decided whether a wrong reply could be marked at once. Each removal must keep B1 and B2 passing.
5. Guards on the new tests (`main` froze the ledger); new criteria in `tasks/acceptance.yaml`; update `features/j11-reading.md`, L1, L2 and L3 of T110 where they change, and
   the known gaps this closes.

The plan and task list (`tasks/plan-letter-blank-confirm.md`, `tasks/todo-letter-blank-confirm.md`) are written first, once the three PRs are merged.
Merge, deploy and family-server restart are not included.

## 11. Cases carried over from T113

On 2026-12-23 the parent decided that failures found while reviewing T113 which are no worse than on `main` are fixed here, not in T113.
Each must save no mistake unless B1 allows it. "then yes" means the mistake is saved after a yes.

| Line and key | Reply that saves a mistake today |
|---|---|
| `This i _ a cat.` key s | "S S", "es", "ess" at once; "um, is", "is, is", "I S, is", "eye ess", "This is a cat." then yes |
| `It is i _ a box.` key n; `A cat i _ a pet.` key s | "N N"; "S S", "es", "ess" at once |
| `The i _ _ a is big.` key de | "dee ee", "idea, idea", "um, idea" then yes |
| `We s__ a cat.` key ee; `I s_e a cat.` key e; `I __e a cat.` key se | "sea" then yes; "sea" then yes; "see" then yes (asked about as C) |
| `I see a s _ n.` key u; `I see a s u _.` key n | "son" at once |
| `The a i _ is cold.` key air or r | "oh, air!" at once |
| `A c a _ is big.` key "A cat is big."; `I am _ a t.` key "I am cat." | "cat" at once |
| `He is _ s l e e p.` key "He is asleep." | "asleep" at once; "a s l e e p" then yes |
| `_t is a cat.` key it; `Is _ t a dog?` key i | "it is a cat."; "Is it a dog?" at once |
| `I a __ a girl.` key m; `Look a ____ a cat.` key t | "am"; "at" at once |
| `It is an _ _ t` key an; `____ I _ _ t?` key ea | "ant"; "eat" at once |

T113 itself adds this one, listed as its known gap, also to be closed here: "M, Tom" on `My name is T o _.` key m, then "yes, oh" (read as O
by the T110 rule) or another wrong letter, then yes. On `main` the first reply gets the which-letter question.

From the reviews of 1f927fb and 57a59a9 (2026-12-23). None but the second saves a mistake:

| Line and key | Replies | Today | On `main` |
|---|---|---|---|
| `It is a _ n t.` key a | "bee", "dee next" (a new letter with "next" after it) | which-letter question | the same |
| `It is a c _ t.` key a | "um, b", "why", "yes" | saves Y as a mistake | the same |
| `It is a c _ t.` key cat, clue "It is a cat." | "a see ay tea", then "see ay tea" | right on the third | right on the second |
| `The cat is _ n a box.` key o | "oh en", then "O O" | asked about, then right | right at once |
| `A _ e you a boy?` key Are | "are, Are" through `check_answer`, then "next" | moves on, nothing recorded | recorded right |
| `It is a c _ t.` key a | "ay, cat", "ay next", "yes" | which-letter question, nothing recorded | recorded right |

From the review of c01307d (2026-12-23), the same on `main`. The first row is the most likely in real use, because the photo-reading prompt's own
example is a long blank (`s o u ____`):

| Line and key | Replies | Today |
|---|---|---|
| `It is a d ___.` key dog (og); `It is a b ____.` key bird (ird); `I have a c ___ .` key cat, clue "cat" (at); `I c ____ see a cat.` key can (an) | the missing letters: "og", "ird", "at", "an" | marked wrong at once |
| `I _ m a girl.` key a, accepted am | "em" (perhaps "am" misheard), then yes | asked about as M, saved as a mistake |
| `It is a c __ t.` key cat, accepted a | "a" | which-letters question, never accepted |
| any letter blank | "wrong", "again" or "I think so" (read as "so") with no question open | marked wrong at once |
| `It is a c _ t.`, `This is a c_t.` key a | "uh-huh", then yes | "uh-huh" saved as a mistake |

From the review of 73a1c42 (2026-12-23): all rows are in `docs/handoffs/2026-12-23T210000-t113-review-findings.md`, with the causes at its end. The T112 plan
must cover each of them. The ones that newly save a mistake compared with `main`:

| Line and key | Replies |
|---|---|
| `Can _e go?` key w; `He _s my friend.` key i | "ee ee"; "es es" (asked about as a word), then yes or "next" |
| `This is a c_t.` key a | "bee", then "ee", then yes: she is asked about a second wrong letter. B1 allows this one |
| `We a_l go home.` key l | "eff", then "ef" with no yes |
| `It is a c _ t.` key a; `d _ c k` key u | "bee", then "um, ee" or "um, el", both through `check_answer`, then yes |
| `I see a b o _.` key boy | "C A T", then "Oh, yes!". B1 allows this one |

The review of 4e36007 (2026-12-23) adds more cases of the same kinds, in `docs/handoffs/2026-12-23T213000-t113-review-findings-2.md`: "please repeat" after such a word
question, then yes; "no, a em" and then yes where the first letter is printed; "why?" keeps a right guess but drops a wrong one, so it shows whether she was right.
