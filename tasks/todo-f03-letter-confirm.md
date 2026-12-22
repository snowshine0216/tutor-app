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
- With a question open, "yes, a" (a different plain letter after a yes) asks the old letter again, and a second yes
  saves it. Any reply with 不, 别, 错 or 没 inside Chinese reopens the blank, also a harmless "不错".
- If the model itself says "try again" while the question is open, the open question is replaced (read from code, not tested).
- While the question is open, a plain single letter ("a", "um, I", "no a") is graded as her new letter, and "B?" or
  "bee?" echoed back counts as naming it.
- In a blank for several letters, ordinary words that are all letter names ("you are", "I see") are asked about as
  letters ("U, R"), and a yes saves them. One written token ("ab") is graded at once.
- "oh" or "why" said while thinking asks about that letter; nothing is saved without a yes.
- "go next" moves on, but "下一题吧" only asks again; "exactly" and "you are right" ask again instead of confirming.
- No J11 browser step and no real speech recognition run; the proof is unit tests plus the real relay route with a database.
