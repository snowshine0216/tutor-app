# F03 "U" heard as "you": todo

She says the letter U for `s o _ p` and speech recognition writes "you". Confirming it graded the word and saved a
false mistake. The tutor now asks about the letter, and one clear yes records that letter once. Ledger R233.

- [x] **T110 F03 letter confirmation** · See `qa/evidence/T110.yaml` for evidence bindings.
  - Accept: L1 the letter is asked about and recorded once, L2 doubtful replies save nothing, L3 words stay words outside missing-letter blanks (unit); REPLAY free scripted reading replay (eval); scope and publication (human).

Known gaps, not covered by T110:
- With no letter question open (first turn, or after "no" or a help question), a single word that is no answer ("good",
  "help", "don't" after a yes) is still graded as hers, also inside English framing the checker strips ("it is good",
  "a dog", "good please"). "go next" grades "go" before moving on, and "o r" is joined to "or". This needs the parent's
  decision.
- First turn: "哪个是 B？", "B 长什么样？" and "我哪有说 B！" are graded at once, as main does.
- After "Did you say "sea"?", "next" or "知道了" grades "sea", as main does.
- After a dropped letter an ordinary word is graded, as with no question open.
- With a question open, Chinese outside the short agreeing list only asks again, or asks which letter, even when it
  agrees ("我们老师说 you"). Any such Chinese with 不, 别, 错 or 没 reopens the blank, also a harmless "不错".
- First turn: "别填 B。" and "B 是错的。" are still graded; "I mean B." with no question open is not graded (spoken it
  goes to the voice model, through check_answer it counts as a question about meaning); "O 和 U" gets the
  which-single-one question.
- With a question open, "B?" or "bee?" asks the same letter again, and a following yes saves it.
- Three or more underscores joined to the letter ("a____ apple", "I___ is a dog.") are read as a sentence, so "en" for N
  is graded wrong at once, as on main. This belongs to T112.
- First turn, blank whose word is "right": "hi r i g h t。" stores "hi" as a mistake, as main does.
- With a question open, check_answer with a command word that is not an accepted answer of this blank ("next", "继续",
  "跳过", "嗯" or another yes-word) leaves the letter question open, so a following yes saves it. Spoken "next" moves
  on. "no" closes it, a repeat request closes it, and a word the blank accepts is graded as her answer.
- Spoken with a question open, a bare "next", "skip" or "跳过" moves on even where it is the blank's own word. A bare
  yes-word confirms the asked letter and "no" drops it, unless that word is the blank's own word: then it is her answer,
  so a "yes" meant for the asked letter on "y e _" counts as right. "是" and other yes-words only the letter question
  knows also confirm it.
  So on "y e _" with B asked about, "是" or "b 是" saves B, and a "yes" after it is not recorded. Main records that "yes"
  as the right answer.
- These leave an open letter question as it is, so a later yes saves the letter: a check_answer call for another
  question than the one on screen, a refused next_question, make_video, an empty transcript, and the one ignored echo of
  the words that moved to this question. A screen change drops it when she comes back.
- Blank whose own word is "repeat", "hint", "meaning", "translate", "confused" or "pronounce": the word alone is taken as
  a repeat or help request, as on main, spoken and through check_answer. It is not recorded, and no mistake is saved.
- "等一下" with a letter asked about asks the same letter again; main drops it. Nothing is saved without a yes.
- First turn: a wrong letter after yes or no ("yes, A" for U) asks which letter is missing, while the letter alone is
  graded wrong at once and a right one ("no, U") is graded right.
- Split words, so L1 rule 2 and L2 rule 1 do not cover these: a right word whose pieces start with "no" or "not" ("not
  ice", "no se", "no body", "no w" for "now"), has a hesitation set off by commas ("ice, um, cream"), follows a yes or no ("yes, ice
  cream"), or reads as a help question ("s how", "how ever", "spell ing") is not asked back, and her right answer is
  lost. With no letter question open no mistake is saved for these. With one open, "no t" for "not" is graded at once as
  the letter T, where main stores nothing. "letter s" on "l e t t _ r s" stores "s", as main does.
- "okay please", "sure please", "nope please", "wait please" and "nope thanks" on a blank for that first word, with a
  letter open: the letter is dropped and she is asked again. Nothing is stored.
- Two-letter blank: "B B" is asked about on the first turn only; after another letter question it is graded at once,
  "BB" written together is graded at once on the first turn.
- "x-ray", "T-shirt" and "yo-yo": the key accepts only the part after the hyphen ("ray"), so neither the hyphenated nor
  the spaced word is recorded as right; both ask which letter and save nothing.
- Where the blank's word is "next", "the next one" and "the 下一题" grade "the", as main does.
- A right word said after "yes" or "no" where the pair is a command: "Yes, please." on "Yes, pl_ase.", "No, thanks." on
  "No, th_nks.", and "yes, next" on "n e _ t" (first turn, or by check_answer). She is asked for her answer again and it
  is not recorded, as on main; "please" alone is right. Through check_answer with a letter asked about, "yes, please"
  leaves that letter open, so a following yes saves it as a mistake. Main saves the heard word there.
- Blank whose own word is a command, with a letter asked about: "uh next" through check_answer on "n e _ t", and "um,
  okay?" with a question mark on "o k _ y", are not recognised as right and leave the letter open, so a following yes
  saves it as a mistake. Main saves a mistake in both too. "um, okay" without the question mark is right.
- With a letter asked about, a new letter said with a question mark ("is it you?", "you?", "bee?", "b?") is not asked
  about: the tutor asks which letter is missing and saves nothing. Main saves a mistake after a yes, or at once for "b?".
- A spaced blank after the word "a" ("It is a c _ t.", "This is a d _ g.", "I see a b _ r d."): the right word ("cat") is
  graded wrong at once and saved, because the "a" is joined to the word in the key ("acat"). The letter alone is right, and
  so is the unspaced "c_t". Main does the same. It is not part of T110 and needs its own fix.
  The same holds for the right word on "I l i k _ milk." ("like") and "I h a _ e a cat." ("have"): graded wrong at once,
  as on main. T113 fixes these.
- "soup soup" (the right word said twice) asked which letter is missing and saved nothing; main saved a mistake after a
  yes. Since T113 it asks about S, O, U, P, and a yes is right.
- First turn: "yes, you" for U asks which letter is missing and saves nothing.
- check_answer("okay next") on the blank for "okay" is not recorded, as on main.
- In a letter blank "why" with only framing, yes or no around it is read as the letter Y, so "is it why?" or "why, why?" asked
  as a real question gets "Do you mean the letter Y?", and a yes then saves Y. With a letter asked about, that letter with a
  trailing next ("why next", "you next") asks which letter is missing and saves nothing.
- Two-letter blank: "oh I see" said twice confirms "I, C" and saves it as a mistake.
- Two processes taking over the same dead delivery lock at once could both win (race-fix remark); this only repeats a
  brief.
- A whole word of the wrong length is graded as said ("ab", "abc", and main's words above); the word rule is a
  separate later task.
- "oh right" or "B right" with that letter asked about counts as agreeing, and records it.
- If the model itself says "try again" while the question is open, the open question is replaced (read from code, not tested).
- While the question is open, a plain single letter ("a", "no a") is graded as her new letter.
- In a blank for several letters, as many ordinary words as the blank takes that are all letter names ("you are",
  "I see", "you are right") are asked about as letters ("U, R"), and a yes saves them.
- "oh" or "why" said while thinking asks about that letter; nothing is saved without a yes.
- "go next" moves on, but "下一题吧" only asks again; "exactly" and "you are right" drop the letter and ask which one
  instead of confirming.
- Other spellings of letter names ("el", "ef", "cee", "es", "wy") were not in the name list; T113 added them.
- "pea why" on "h a p _ _" was read as a question and not recorded; T113 asks about P, Y, and a yes is right.
- "A one" on "c _ t" saves "one" as a mistake, as on main.
- Where O is in a several-letter answer ("h _ _ s e"), "oh oh yeah" is still read as the letters and can save "oo".
- With O asked about, "oh" plus agreement is read as before: "oh right" or "oh yes" records O, "oh okay" does not.
- No J11 browser step and no real speech recognition run; the proof is unit tests plus the real relay route with a database.
