# Follow-ups: 今天 tab, own questions, snapshots and question list

The parent decided on 2026-12-29 that review findings are written here and fixed after all feature tasks, so that features are not held up.
A task with a finding under "Must fix before merging" keeps its criterion NOT_MET, so its independent grade cannot pass and it is not merged until the finding is fixed.

## T162 今天 page (independent review of c8e7b7ad, 2026-12-29)

### Must fix before merging

- [x] F162.1 (EDIT) Deleting a 不重复 task also hides its records of later days, while the page says 已删除，以前的记录还在。 Steps: a 每天 task with records on 2, 3 and 4 March; on 1 March 这天和以后, 不重复, 保存; then 删除 on 1 March. All four days are empty. Cause: `buildDelete` in `web/src/today/form.ts` always sends `scope: 'onward'` for a one-off. Likely fix: `day`. No test covers it. (fixed in bf555575)
- [x] F162.2 (SAVE) A refused parent save is never reported when another day or tab is chosen before the answer arrives. An added task and its typed text are then gone without a word. Cause: `submitParentSave` in `web/src/today/useParentTasks.ts` drops the result after a reset. (fixed in 54ba7730)
- [x] F162.3 (SAVE) Done, time or difficulty can vanish without a word when the task was changed on another device and she moves to another day at once (404 or 409). Cause: the notice in `web/src/today/store.ts` is set only when that day is still shown, and is cleared on return. Notes are kept. (fixed in 54ba7730)
- [x] F162.4 (SAVE, the reviewer was unsure) A failed save is shown only on the card of its own day. On another day nothing says that something is not saved, and closing the app then loses it. (fixed in 54ba7730)

- [ ] F162.12 (SAVE) The page can freeze for good: two tasks each have a save on its way, a parent edit waits on the first, she opens another tab and comes back, a parent edit waits on the second. The two `waitForTask` calls in `web/src/today/store.ts` wake each other without end, because `flushTask` publishes even when nothing changed. Found by the T163 review, reproduced on 9f9dd1e4 without T163.

### Can wait

- [ ] F162.5 The answer to a stored 添加 is lost: 再试一次 makes a second task. With an edit that splits a task the retry says 这个任务这天已经没有了 although it was saved.
- [ ] F162.6 Two devices edit the same task note: the last one wins without a warning.
- [ ] F162.7 A half-filled parent form is dropped without a question when another day is chosen (as in the prototype).
- [ ] F162.8 A request that never answers shows 正在保存… for ever: saves have no time limit.
- [ ] F162.9 A page left open over midnight says 今天 for the old date until it is hidden and shown again.
- [ ] F162.10 Saves carry no version, so a request the browser gave up on could arrive late and overwrite newer text (not reproduced).
- [x] F162.11 Tests missing: the missing-task notice depends on the day shown; unsaved text blocks a parent edit; leaving a text box saves at once. (fixed in 54ba7730)

## T160 voice to text (independent reviews of 5e8e8148 and 2846c55b, 2026-12-29)

The parent loosened rule V4 on 2026-12-29: T160 gets no more fixes, everything below can wait.

- [x] F160.1 幺 is not treated as a number. (fixed in 2846c55b)
- [x] F160.2 Roman numerals, two's, twentythree, ○ as zero, 萬 億 兩 參, .5 and 5, 二十 三, superscripts. (fixed in 2846c55b)
- [ ] F160.3 A stutter at the end of a sentence stays when the next sentence starts with the same character (safe, only less helpful).
- [ ] F160.4 A correction may add any number of line breaks or spaces, or ** around the text.
- [ ] F160.5 A correction that times out is recorded at cost 0 without the "unpriced" mark.
- [ ] F160.6 `keep-align.ts` needs memory in proportion to the square of the length: 8,000 characters took 1.5 GB. Two minutes of speech is far shorter; add a limit.
- [x] F160.7 Tests missing: 两 and 亿 in the numeral list. (fixed in 2846c55b)
- [ ] F160.8 Small words that hold a number together can change: 四分之三 to 四分和三, 三分钟一个 to 三分之一个, one hundred and five to one hundred or five, five oh two to five or two, twenty percent to twenty person. Protect 之, 又, and, oh, percent between or beside numerals in `backend/src/dictation/keep-numbers.ts`.
- [ ] F160.9 Rare number forms: single-letter Roman numerals (第Ⅴ课, Chapter V), the letter O as zero, 负的三度.
- [ ] F160.10 An impossible recording length from the provider (1e308 seconds) is used for the cost. Never more than the recording sent.

## T163 worksheet photos (independent review of 799b5141, 2026-12-29)

### Must fix before merging

- [ ] F163.1 (CHECK) A slow 检查这张 still opens 检查作业 after she has moved on (家长, another day), replaces a newer photo she picked there, or empties a finished reading. `web/src/check/photo-state.ts`, `web/src/today/usePhotoCheck.ts`.
- [ ] F163.2 (SAFE) An upload that fails while a parent edit of that task waits is lost without a word: the page says 已保存。 and the photo stays under the old task number. `waitForTask` ignores the failed upload.
- [ ] F163.3 (SAFE) A message of 检查这张 overwrites the photo state: a held photo with 再试一次 disappears, or a running upload is forgotten and a second one is allowed. `setPhotoError` in `web/src/today/photo-actions.ts`.
- [ ] F163.4 (SAFE) A photo already deleted (other device, lost answer) can never be cleared from the open page: 没有删掉。请再试一次。 each time. 404 must count as deleted and load the week again. `classifyDeleteError` in `web/src/today/photo-state.ts`; `photos.test.ts` asserts the wrong behaviour.
- [ ] F163.5 (SAFE) The freeze of F162.12, longer with uploads. Goes away with F162.12; add a test with uploads.

### Can wait

- [ ] F163.6 Picking or removing another photo after a failed upload drops the held one (the message was shown).
- [ ] F163.7 In 检查作业, 开始检查 before a newly picked photo is ready drops the new photo silently (`Check.tsx`).
- [ ] F163.8 检查作业正在看另一张 stays on the card after that check has finished.
- [ ] F163.9 删除 and 不删了 lose keyboard focus; the photo buttons have the same screen-reader name for every photo.
- [ ] F163.10 The notice for a missing task stays on that day until the app loads again.
- [ ] F163.11 Tests missing: 检查这张 opens the tapped photo of several, its error is shown, a photo failure is shown on a closed card, the missing-task notice appears, no photo can be picked for a missing task. The property test has no lost answers, parent edits, second device or leaving.
