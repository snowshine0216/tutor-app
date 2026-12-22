# F03 "U" heard as "you": todo

She says the letter U for `s o _ p` and speech recognition writes "you". Confirming it graded the word and saved a
false mistake. The tutor now asks about the letter, and one clear yes records that letter once. Ledger R231.

- [x] **T110 F03 letter confirmation** · See `qa/evidence/T110.yaml` for evidence bindings.
  - Accept: L1 the letter is asked about and recorded once, L2 doubtful replies save nothing, L3 words stay words outside missing-letter blanks (unit); REPLAY free scripted reading replay (eval); scope and publication (human).

Known gaps, not covered by T110:
- With no letter question open (first turn, or after "no" or a help question), a single word such as "good", "wrong" or
  "help" is still graded as her answer, and "go next" grades "go" before moving on. check_answer does the same.
- A negated or two-guess first reply ("no, you") is asked back as a phrase, and "yes" to it saves the phrase.
- While the question is open, a plain single letter ("a", "um, I", "no a") is graded as her new letter.
- "oh" or "why" said while thinking asks about that letter; nothing is saved without a yes.
- "go next" moves on, but "下一题吧" only asks again; "exactly" and "you are right" ask again instead of confirming.
- No J11 browser step and no real speech recognition run; the proof is unit tests plus the real relay route with a database.
