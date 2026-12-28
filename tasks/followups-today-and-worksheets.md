# Follow-ups: 今天 tab, own questions, snapshots and question list

The parent decided on 2026-12-29 that review findings are written here and fixed after all feature tasks, so that features are not held up.
A task with a finding under "Must fix before merging" keeps its criterion NOT_MET, so its independent grade cannot pass and it is not merged until the finding is fixed.

## T162 今天 page (independent review of c8e7b7ad, 2026-12-29)

### Must fix before merging

- [x] F162.1 (EDIT) Deleting a 不重复 task also hides its records of later days, while the page says 已删除，以前的记录还在。 Steps: a 每天 task with records on 2, 3 and 4 March; on 1 March 这天和以后, 不重复, 保存; then 删除 on 1 March. All four days are empty. Cause: `buildDelete` in `web/src/today/form.ts` always sends `scope: 'onward'` for a one-off. Likely fix: `day`. No test covers it. (fixed in bf555575)
- [x] F162.2 (SAVE) A refused parent save is never reported when another day or tab is chosen before the answer arrives. An added task and its typed text are then gone without a word. Cause: `submitParentSave` in `web/src/today/useParentTasks.ts` drops the result after a reset. (fixed in 54ba7730)
- [x] F162.3 (SAVE) Done, time or difficulty can vanish without a word when the task was changed on another device and she moves to another day at once (404 or 409). Cause: the notice in `web/src/today/store.ts` is set only when that day is still shown, and is cleared on return. Notes are kept. (fixed in 54ba7730)
- [x] F162.4 (SAVE, the reviewer was unsure) A failed save is shown only on the card of its own day. On another day nothing says that something is not saved, and closing the app then loses it. (fixed in 54ba7730)

### Can wait

- [ ] F162.5 The answer to a stored 添加 is lost: 再试一次 makes a second task. With an edit that splits a task the retry says 这个任务这天已经没有了 although it was saved.
- [ ] F162.6 Two devices edit the same task note: the last one wins without a warning.
- [ ] F162.7 A half-filled parent form is dropped without a question when another day is chosen (as in the prototype).
- [ ] F162.8 A request that never answers shows 正在保存… for ever: saves have no time limit.
- [ ] F162.9 A page left open over midnight says 今天 for the old date until it is hidden and shown again.
- [ ] F162.10 Saves carry no version, so a request the browser gave up on could arrive late and overwrite newer text (not reproduced).
- [x] F162.11 Tests missing: the missing-task notice depends on the day shown; unsaved text blocks a parent edit; leaving a text box saves at once. (fixed in 54ba7730)

## T160 voice to text (independent review of 5e8e8148, 2026-12-29)

### Must fix before merging

- [ ] F160.1 (FIX, rule V4) 幺 is not treated as a number, so 着火要打幺幺九 can be "corrected" to 幺九, and 幺二零 to 要二零. Cause: the numeral list in `backend/src/dictation/keep-numbers.ts`.
- [ ] F160.2 (FIX, the reviewer was unsure) The same gap for rarer forms: Roman numerals (II to III), two's to ten's, twentythree, ○ as zero (二○○六), 萬 億 兩 參, .5 and 5, a space between Chinese numerals (二十 三), superscripts.

### Can wait

- [ ] F160.3 A stutter at the end of a sentence stays when the next sentence starts with the same character (safe, only less helpful).
- [ ] F160.4 A correction may add any number of line breaks, or ** around the text.
- [ ] F160.5 A correction that times out is recorded at cost 0 without the "unpriced" mark.
- [ ] F160.6 `keep-align.ts` needs memory in proportion to the square of the length: 8,000 characters took 1.5 GB. Two minutes of speech is far shorter; add a limit.
- [ ] F160.7 Tests missing: 两 and 亿 in the numeral list.
