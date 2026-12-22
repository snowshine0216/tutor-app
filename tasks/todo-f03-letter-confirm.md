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
- With a question open, check_answer("next" or "继续") leaves the letter question open, so a following yes saves it.
  Spoken "next" moves on.
- With a question open, check_answer("嗯") or another yes-word leaves the letter question open too, so a later yes
  saves it.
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
- No J11 browser step and no real speech recognition run; the proof is unit tests plus the real relay route with a database.
