# Follow-ups: 今天 tab, own questions, snapshots and question list

The parent decided on 2026-12-29 that review findings are written here and fixed after all feature tasks, so that features are not held up.
A task with a finding under "Must fix before merging" keeps its criterion NOT_MET, so its independent grade cannot pass and it is not merged until the finding is fixed.

## T162 今天 page (independent review of c8e7b7ad, 2026-12-29)

### Must fix before merging

- [x] F162.1 (EDIT) Deleting a 不重复 task also hides its records of later days, while the page says 已删除，以前的记录还在。 Steps: a 每天 task with records on 2, 3 and 4 March; on 1 March 这天和以后, 不重复, 保存; then 删除 on 1 March. All four days are empty. Cause: `buildDelete` in `web/src/today/form.ts` always sends `scope: 'onward'` for a one-off. Likely fix: `day`. No test covers it. (fixed in bf555575)
- [x] F162.2 (SAVE) A refused parent save is never reported when another day or tab is chosen before the answer arrives. An added task and its typed text are then gone without a word. Cause: `submitParentSave` in `web/src/today/useParentTasks.ts` drops the result after a reset. (fixed in 54ba7730)
- [x] F162.3 (SAVE) Done, time or difficulty can vanish without a word when the task was changed on another device and she moves to another day at once (404 or 409). Cause: the notice in `web/src/today/store.ts` is set only when that day is still shown, and is cleared on return. Notes are kept. (fixed in 54ba7730)
- [x] F162.4 (SAVE, the reviewer was unsure) A failed save is shown only on the card of its own day. On another day nothing says that something is not saved, and closing the app then loses it. (fixed in 54ba7730)

- [x] F162.12 (SAVE) The page can freeze for good: two tasks each have a save on its way, a parent edit waits on the first, she opens another tab and comes back, a parent edit waits on the second. The two `waitForTask` calls in `web/src/today/store.ts` wake each other without end, because `flushTask` publishes even when nothing changed. Found by the T163 review, reproduced on 9f9dd1e4 without T163. (fixed in this branch)
- [x] F162.13 (SAVE) A parent form that is not saved vanishes when the date moves on by itself (hidden before failure, refused then day advances, or dirty unsent form). (fixed in this branch)
- [x] F162.14 (SAVE) Typing an open pinyin syllable after a failed save shows 正在保存… for ever, hides 再试一次 and sends nothing; also a recovered 404/409 entry cleared held composition state. (fixed in this branch)

### Can wait

- [x] F162.5 The answer to a stored 添加 is lost: 再试一次 makes a second task. With an edit that splits a task the retry says 这个任务这天已经没有了 although it was saved. (fixed in this branch: client-chosen UUIDs on POST/PATCH with bounded server idempotency and follow-up diff PATCH when changed)
- [x] F162.6 Two devices edit the same task note: the last one wins without a warning. (fixed in this branch: reuses `mergeDiaryText` and shows the diary-style merge notice or 409 `too_long` keeping text unsaved)
- [x] F162.7 A half-filled parent form is dropped without a question when another day is chosen (as in the prototype). (fixed with T165 F165.16)
- [ ] F162.8 A request that never answers shows 正在保存… for ever: saves have no time limit.
- [x] F162.9 A page left open over midnight says 今天 for the old date until it is hidden and shown again. (fixed with T165 F165.10)
- [x] F162.10 Saves carry no version, so a request the browser gave up on could arrive late and overwrite newer text (not reproduced). (fixed in this branch: `writer` and `seq` persisting across reload via `sessionStorage`, bounded server-side field ordering)
- [x] F162.11 Tests missing: the missing-task notice depends on the day shown; unsaved text blocks a parent edit; leaving a text box saves at once. (fixed in 54ba7730)
- [x] F162.15 A time still being composed that is parked and then refused with 404 or 409 is not named (rare). (fixed in this branch: `lostLabels` reads `previous.rawMinutes`)
- [ ] F162.16 A half-typed syllable is saved when its task disappears, comes back and is tapped (rare; the text is visible and nothing is lost). Kept open: Chrome itself ends composition on button tap and puts the visible letters into the box; what is in the box is saved (B1 and B10 are not changed).
- [x] F162.17 (B2) A refused parent form (HTTP 500) followed by a manual day change (`后一天` / `leaveDay`) keeps the notice with the newest text and `打开` brings it back. (verified and guarded on this branch)
- [x] F162.18 (B3) `保存` in 修改 retries a failed save of that task first and proceeds on success, stays blocked with the form kept if retry fails again, and never sends a half-typed syllable. (fixed in this branch)
- [x] F162.19 (B5) Days after `2099-12-31` are refused by the parent form at the field and by the create and edit routes with 400. (fixed in this branch)
- [x] F162.20 Test gaps from T162 review: `ParentForm` calling `reportDraft` on mount/edits, and `reportResult`/`reportError` treating `visible === false` as background even when `revision` is unchanged and `day` matches. (added and guarded on this branch)
- [x] F162.21 A copied browser tab sharing `sessionStorage` writer and counter got silent `stale` drops while showing 已保存, or overwrote the other tab's note on higher `seq`; server now returns `stale` and `noteOther` (and merges unless incoming extends own note), and the page keeps rejected values, rotates writer id and resends with its last known `baseNote`. (R397.15, R397.17)
- [x] F162.22 Switching 只改这一天 / 这天和以后 after a lost edit answer dropped the scope in `buildFollowupPatch`; `day -> onward` now updates later days too, `onward -> day` refuses with `上次的修改已经保存到以后的每一天了，请关掉再打开看看。` and refreshes, and same scope is preserved. (R397.16)
- [x] F162.23 Repeated same-value `stale` replies after a dropped connection rotated writer id and joined her next note correction with her own older text; `freshStale` in `web/src/today/writes.ts` now treats a `stale` field whose returned value equals what was sent as saved (different values stay stale), with repeated requests added to `task-sync-replace.helper.ts`. (R397.18)
- [x] F162.24 After a stored PATCH whose answer was lost, setting a field (title, subject, detail, repeat, weekdays or endDay) back to its opened value omitted it from `buildRequest` and `diffFields`, leaving the first change on the server (and setting everything back closed without sending). `parent-idempotency.ts` now tracks `sentKeys` via `sentFormKeys`, `useParentTasks.ts` exposes `currentSubmitted`, `ParentForm.tsx` passes them to `buildRequest`, and `form.ts` resends any forced field even when equal to the opened task. (R397.19, R397.21, R397.22; J24 `revert-field-after-lost-edit-1280`)
- [x] F162.25 On a daily task, a stored `只改这一天` edit with a lost answer followed by `这天和以后` + `不重复` created a second task on the next day. `sendFollowup` now throws `DayAlreadySavedError` with `上次的修改已经保存到这一天了，请关掉再打开看看。` without sending anything more, and `parent-submit.ts` shows `error.message` (other repeats stay unchanged). (R397.20, R397.21)
- [x] F162.26 A weekly task whose first day is not a chosen weekday, added or changed with a lost answer and then changed again, was refused for ever (409 `not_on_day`) although the first version was stored. The form now says that it is stored and asks to open it again. (R397.24)
- [ ] F162.27 After two or more failed saves in a row with changes in between, a form can be refused with 400 each time. It honestly says 没有保存好; closing and opening it helps. The server uses `bad_request` for a used id and for a refused rule alike, so the page cannot say more; a code of its own for the used id would allow it. (Claude review of 8b4d8719 and fcbe2373)
- [ ] F162.28 A deleted part of a task note comes back once when the other device had added to it: A saves x, B makes it x y, A comes back and writes x z, A gets x z and x y with the two-devices notice. Nothing is lost. The page sends its older base note (`noteMetaFor` in `web/src/today/writes.ts`). (Claude review of 8b4d8719)
- [ ] F162.29 Tests missing: the order of saves is kept for each field and not only for each writer (`versions.ts`); the save counter survives a reload (`write-meta.ts`). (Claude review of 8b4d8719)
- [x] F162.30 A half-typed parent form was dropped without a word when 修改 of another task, ＋ 添加任务 or 改好了 was tapped. It now stays as a notice with 打开, as with a change of day. This reverses one line of R396.21, where the agents had 改好了 drop the text like 取消; the parent's rule that nothing entered is lost while the page is open decides it. 取消 still drops it. (R396.21, R397.23; J24 `switch-form-keeps-text`)
- [x] F162.31 After a stored change without an answer the form could close without a word (后面的日子 already changed, then 只改这一天), say 已保存。 with a chosen day missing (只改这一天, then a new schedule), or leave two cards on a recorded day (不重复, then another change). It now asks the server first and says that the first version is stored, instead of joining the changes. This also replaces the part of F162.25 about other schedules. (R397.24; Claude review of 7ba24cc9)
- [ ] F162.32 Tests missing: `recordAttempt` keeps the fields of later tries; no case is known where it matters. (Claude review of 7ba24cc9)
- [ ] F162.33 After 只改这一天 was stored without an answer, then 这天和以后 whose request never arrived, then 只改这一天 again, the form says 已经保存到以后的每一天了 although only that day changed. `onwardStarted` is set before the request is sent; claim the later days only once `laterResolvedId` is set. Text typed after the second failed save is then not stored, and the message does not say so. Needs two dropped connections. Rare. (Claude review of bd80bd1d; deferred by the parent on 2026-12-29)
- [ ] F162.34 请关掉再打开看看 goes in a circle after 改好了 when the task keeps its number: 修改 opens the kept draft and saving is refused again. 不要了 gets out. Name it in the message or drop the draft. Rare. (Claude review of bd80bd1d)
- [x] F162.35 (SAVE, T165 NOW) A changed form sent again after a lost answer, with the view, day or tab changed before the reply, closed without a word when the reply was one of the 已经保存 refusals: the typed text was neither stored nor named. `reportError` returned before it added the notice; all failures now take one path. (R397.26; Claude review of de590841)
- [x] F162.36 (SAVE, T165 NOW) A notice opened with 打开 and its running save share one key. A save fails, the notice is opened, changed and saved, the answer is slow; after another tab and back the notice is opened again, more is typed and the day changed: the late answer removes or replaces the last text without a word. Rare. Deferred by the parent on 2026-12-29 to the next small PR. (Claude review of df34357b) Fixed after #61: a notice stays locked and says 正在保存… while its save runs. (R397.27 to R397.32, R397.34 to R397.36)
- [x] F162.37 Test missing: nothing fails when the refresh after an 已经保存 refusal is removed from `reportError`. (Claude review of df34357b) Fixed: `already-saved-left.test.ts` now asserts `store.refresh()` is called after `OnwardAlreadySavedError` refusals. (R397.43)
- [x] F162.38 `601` typed as minutes on a repeating task, then the parent changes that task with `只改这一天`: the number vanishes from the card and the notice `的用时还没保存` cannot be cleared before a reload. Fixed: `notifyRenamed` now carries unsavable minutes to the new task id, where it stays editable and its notice ends once corrected or emptied. (R397.37)
- [x] F162.39 `601` typed, another device deletes the task: the notice in 周 and 月 has only `去看看`, but the card is gone, so it cannot be cleared before a reload. Fixed: when a ready week no longer contains the task, the notice says the task is gone and offers `不要了` (without `去看看`) to clear it explicitly in 日, 周 and 月. (R397.38)
- [x] F162.40 A failed save (`没保存。`) or a too long note is not named while the parent form covers that card (`unsaved.ts` checks `dayHidden` instead of `cardHidden`). Fixed: `entryItem` now checks `cardHidden` so failed saves and too-long notes appear in notices while covered (with `去看看` uncovering the card) and never double when visible. (R397.39)
- [x] F162.41 (Codex review of 39f47cd3) Opening a notice for A, changing its title to B and saving slowly shows `「A」正在保存…` after changing tabs instead of naming B. Fixed: running saves now record the submitted title in `savingNoticeTitles` so the notice shows `「B」正在保存…` while running, `「B」没有保存好。` on failure and clears on success. (R397.45)
- [x] F162.42 (Codex review of 39f47cd3) `remapUnsavableEntries` keeps the old task title in the `601` minutes notice after `只改这一天` with a new title (and check non-split renames like `这天和以后` or a one-off task). Fixed: `applySavedEffects` now passes the title on both split and non-split renames so `remapUnsavableEntries`, `remapPhotoRecord` and `recoveredEntries` all show the current task title at once and after reloading the week. (R397.46)
- [ ] F162.43 (Codex review of 89cfe80d, test only) The seeded test of the parent form can submit an empty title through `添加任务` and then expects empty text, which the page itself refuses (seed 11199, step 4; the 300 default seeds pass). Never submit an empty title in the generator, as the browser does.
- [ ] F162.44 (Codex review of 89cfe80d, rare, older than this change) Lose the answer of a save, `改好了`, `打开`, change the title, `取消`, change tabs: the earlier failed notice is still shown. `不要了` removes it for good.
- [ ] F162.45 (Codex review of 89cfe80d) Test missing: nothing fails when `remapPhotoRecord` drops the photo state of a card whose new key is already in use.
- [ ] F162.46 (Codex grade of 97451c11, test only) `checkInvariant` in `web/src/today/t165-notice-running.property.test.ts` compares titles: a second task whose text was lost is not noticed when a stored task has the same title. Compare the tasks themselves.

## T160 voice to text (independent reviews of 5e8e8148 and 2846c55b, 2026-12-29)

The parent loosened rule V4 on 2026-12-29: T160 gets no more fixes, everything below can wait. One exception, chosen by the parent on 2026-12-29: a reply cut off by the provider counts as failed.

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
- [ ] F160.11 Codex review of 56c5cc64: zeroes can become heroes and five'll can become six'll. `keep-numbers.ts`. The parent accepted this on 2026-12-29.
- [ ] F160.12 A change of one or two characters can join or split a very short sentence: 玩了。好冷！ to 玩了好久。 and back. `keep-sentence-coverage.ts`. The parent accepted this on 2026-12-29.
- [ ] F160.13 A WAV whose header claims more sound than the file holds, or half a sample, is accepted. `backend/src/voice/wav.ts`, `backend/src/routes/dictation.ts`.
- [ ] F160.14 The server accepts 121 seconds, rule V1 says 2 minutes.
- [ ] F160.15 Tests missing: `never` as a negation, the request still waits just before 8 s and 30 s, heard text in `grade_cache` is not noticed by the privacy test.
- [ ] F160.16 The correction helps little so far: in the three real samples it changed nothing in one run, and fixed 3 of 10 wrong characters in a second run. Measure with more recordings before trusting or paying for this step.

## T163 worksheet photos (independent review of 799b5141, 2026-12-29)

### Must fix before merging

- [x] F163.1 (CHECK) A slow 检查这张 still opens 检查作业 after she has moved on (家长, another day), replaces a newer photo she picked there, or empties a finished reading. `web/src/check/photo-state.ts`, `web/src/today/usePhotoCheck.ts`. (fixed in this branch: single invalidation token on every other action, synchronous keep updates with no outcome read from a React updater)
- [x] F163.2 (SAFE) An upload that fails while a parent edit of that task waits is lost without a word: the page says 已保存。 and the photo stays under the old task number. `waitForTask` ignores the failed upload. (fixed in this branch)
- [x] F163.3 (SAFE) A message of 检查这张 overwrites the photo state: a held photo with 再试一次 disappears, or a running upload is forgotten and a second one is allowed. `setPhotoError` in `web/src/today/photo-actions.ts`. (fixed in this branch)
- [x] F163.4 (SAFE) A photo already deleted (other device, lost answer) can never be cleared from the open page: 没有删掉。请再试一次。 each time. 404 must count as deleted and load the week again. `classifyDeleteError` in `web/src/today/photo-state.ts`; `photos.test.ts` asserts the wrong behaviour. (fixed in this branch)
- [x] F163.5 (SAFE) The freeze of F162.12, longer with uploads. Goes away with F162.12; add a test with uploads. (fixed in this branch)
- [x] F163.16 (SAFE) A waiting photo could be silently replaced by picking another photo or deleting another photo of the same task (`pick` and `remove` overwrote `retry`); waiting photos now live in `heldPhotos`, `拍照`/`从相册选` and the store refuse picks while waiting, `不要了` is shown on the card and other-day notice, and only a working retry or `不要了` clears it. (fixed in this branch)
- [x] F163.17 (SAFE, review finding 2) While the parent form covers a card, a failed or held photo of that task is named in the notices. (fixed in this branch)
- [x] F163.18 (CHECK, review finding 3) In 检查作业 the newest choice wins regardless of completion order across file picker, camera and 检查这张. (fixed in this branch)
- [x] F163.19 (SAFE, review finding 5) A refused removal survives a parent edit that gives the task a new id via `notifyRenamed`. (fixed in this branch)
- [x] F163.20 (SAFE, review finding 6) A late upload or removal answer never replaces a newer week load; it reloads the week instead. (fixed in this branch)
- [x] F163.21 (CHECK, review finding 7) Visiting another day/view and returning or closing the card during a slow 检查这张 no longer reactivates the old request or applies it inside a React state updater. (fixed in this branch)
- [x] F163.22 (SAFE, review finding 8) A refused removal and 最多放 6 张 arriving on another day, 周 or 月 are named in the notices with 知道了. (fixed in this branch)
- [x] F163.23 (CHECK) Internal store updates (note save debounce timer, answer starting the next save, async photo shrink failure) called `cancelCheck` inside `change()`/`set()`, cancelling a slow 检查这张 the child did not abandon. Only user/day/view/leave actions now call `cancelCheck`. (R391.39, R391.40; J25 `slow-check-after-typing-note`)
- [x] F163.24 (CHECK) `bumpCheckPick` invalidated an earlier 检查作业 photo pick when 检查这张 started, even if 检查这张 failed or was given up. `beginCheck` now reads `check.pickSeq` without mutating and `applyCheckPhoto` bumps it only when applied. (R391.41)
- [x] F163.25 (CHECK) `web/src/keep.tsx` reset `ref.current = all` during render, which could roll back a pending update between renders; `ref.current` now changes only in `update`. (R391.42)

### Can wait

- [ ] F163.6 Picking or removing another photo after a failed upload drops the held one (the message was shown).
- [x] F163.7 In 检查作业, 开始检查 before a newly picked photo is ready waits with the button disabled and 正在准备照片…; decode failures keep the earlier photo and report the error. (fixed in this branch)
- [x] F163.8 检查作业正在看另一张，等一下再来。 clears automatically when that check finishes. (fixed in this branch)
- [x] F163.9 删除, 不删了 and finished removals keep keyboard focus on a sensible button of the same card; photo buttons have distinct accessible names containing the visible words. (fixed in this branch)
- [x] F163.10 The notice for a missing task (这个任务这天已经没有了。) can be dismissed with 知道了 and does not come back. (fixed in this branch)
- [x] F163.11 Tests missing: 检查这张 opens the tapped photo of several, its error is shown, a photo failure is shown on a closed card, the missing-task notice appears, no photo can be picked for a missing task. The property test has no lost answers, parent edits, second device or leaving. (fixed in this branch)
- [ ] F163.26 After 检查这张 on a photo that another device deleted, 照片没有打开。 stays on screen even when that photo is removed. Rare. (Claude review of 8b4d8719)
- [x] F163.27 `photos.property.test.ts` takes 17 s of its 20 s limit on a busy computer. (Claude review of bd80bd1d) Fixed: timeout raised to 60 s with the same checks and 6000 histories.

## T164 diary and microphone (independent review of 760b3b55, 2026-12-29)

### Must fix before merging

- [x] F164.1 (DIARY) Merging two devices deletes characters from the other text: after 我 was saved and more was typed, 今天我和妈妈 becomes 今天和妈妈. `web/src/diary/logic.ts` takes the sent text out of the merged text with `replace`.
- [x] F164.2 (DIARY) Text typed while a save is running is lost when the page is closed, reloaded or hidden: `sendDay` and `flushAll` in `web/src/diary/store.ts` skip a day with a request on its way. Task notes already do it right (`web/src/today/writes.ts`).
- [x] F164.3 (DIARY) Chinese input is not saved while she composes, and hiding or closing drops it, although the page says 正在保存….
- [x] F164.4 (DIARY) A merge that arrives while she composes, or a day change then, leaves the day "composing" for ever: nothing is saved any more.
- [x] F164.5 (DIARY, the reviewer was unsure) A failed diary save says nothing outside 今天. Same class as F162.4.
- [x] F164.6 (VOICE) A finished result that was not used is replaced without a question by a second recording (other task, other day, 重说 that then fails).
- [x] F164.7 (VOICE) A waiting result disappears when its task gets a new number (parent edit) or is deleted; the message for it never appears. The same when she taps 放进备注 while a parent edit of that task is being saved: the note is not changed and the result is gone.
- [x] F164.8 (ASK) A double tap on 放进日记 starts a new recording (1280 and 820 wide).
- [x] F164.9 (ASK) The microphone can stay on with nothing on screen: day change, 收起, 修改.
- [x] F164.10 (ASK) 正在听 is shown before the microphone is open, so the first words are lost and the time already runs.
- [x] F164.11 Three tests named in `qa/evidence/T164.yaml` do not exist under those names; H1 is missing there and in `qa/evidence/T162.yaml`; `npm run feature-map` was not run after the last change of J26.
- [x] F164.12 Tests missing (10 of 34 faults were not caught): save on day change, on `pagehide` and on hiding; no half-composed text; microphone off on hiding, on leaving, and when it is allowed after stop; missing task or full note is not "put in"; late answer of a dropped recording. The random tests must use the real page store with two devices and compare whole texts.

### Can wait

- [ ] F164.13 Diary saves have no time limit (same as F162.8).
- [x] F164.14 Keyboard focus is lost after 说日记, 说完了, 放进日记 and 取消; `useVoiceFocus` now moves focus to the next sensible control of the same panel on every transition.
- [x] F164.15 After leaving 今天 while a week loads, that week can stay at 正在加载. (fixed with T165 F165.3; confirmed by B12 test R392.31)
- [ ] F164.16 When two devices type on the same day at the same time, an earlier part of a text can appear twice (nothing is lost).
- [x] F164.17 A finished voice text that was not put anywhere is gone after the app is closed. (accepted by the parent on 2026-12-29, together with text that could not be saved; see "Data safety" in the spec)
- [x] F164.18 (B4) Merging or containing identical paragraphs guessed ownership via `safeBoundaryOther` and deleted the other device's paragraph; server now returns exact `other` on every merge and client keeps its newest text plus `other` unless already contained. (R392.26, R392.27)
- [x] F164.19 (B1) An ordinary diary save in flight used `keepalive: false` and was cancelled by a reload; small diary writes now always use `keepalive`, and larger bodies resend on hiding. (R392.28)
- [x] F164.20 (B9) Text over 20,000 characters said 已保存 without sending; it now stays uncut, shows `太长了，请删短一点再保存。`, and counts as unsaved everywhere including notices. (R392.29)
- [x] F164.21 (B10) After `too_long`, shortening text returned early and never sent; edits now clear `too_long` and schedule saving again. (R392.30, R392.33)
- [x] F164.22 (B6) A task renamed or deleted while waiting for the speech reply restored the stale task id; completion now keeps `r.get().target` and syncs `missingTask` immediately on entering `result`. (R392.34)
- [x] F164.23 (B7) A task card disappearing during recording left the mic live; `VoiceBox` unmount now stops the mic immediately via `leaveIfTarget` and handles what was said until then. (R392.35, R392.43)
- [x] F164.24 (B11) Cancelling while `openMic` was initializing waited for setup to finish and had no deadline; `openMic` now accepts `AbortSignal` to stop tracks at once and setup times out after 10 s. (R392.36)
- [x] F164.25 (B8) `说日记` stayed enabled when the diary day failed to load; it is now disabled like the textarea. (R392.37)
- [x] F164.26 Deletion-only corrections said `改好的字用黄色标出来了` with nothing yellow; now says `去掉了重复的字。`. (R392.39)
- [x] F164.27 Both the banner and switch prompt showed `去放好` and `不要了` together; `ActiveVoiceBanner` now hides while `SwitchPrompt` is visible. (R392.40)
- [x] F164.28 Route comment and R392.2 test title clarified that 409 `too_long` returns stored text on purpose while no text enters logs, usage, traces or spans.
- [x] F164.29 Strengthened `diary-sync` (identical paragraphs, writer deletions, mid-save reload, strict settled invariants) and added fault checks for 1:59 recording, nonzero PCM frames, day-change stop, append refusal, and non-fixed date. (R392.25, R392.32, R392.41–R392.44)
- [x] F164.30 Added real-page J26 step `voice-focus-stays-in-diary-1280` on `2027-05-10` confirming a slow task-note speech reply arriving while typing in the diary keeps focus in the diary box (next typed letters land there) while the result stays offered in the note's panel.
- [x] F164.31 After `重说` setup timed out at 10 s, the aborted `openMic` rejection ran `fail()` again without `keptResult` and emptied the panel; a late settlement also cleared the next session's timeout and abort controller. `onOpenTimeout` now bumps `r.session` before aborting, and `onMicOpened` and the rejection handler clear the timer and abort controller only while the session is still current (while still stopping any late microphone). (R392.45–R392.48)
- [x] F164.32 After a failed diary save whose outcome is unknown (every error except 409 `too_long` carrying the stored text), undoing back to `serverText` looked saved and sent nothing, leaving the other text on the server. `DiaryDayState` now tracks `unsure` through a shared `differsFromServer` helper across `logic.ts` and `store-flight.ts`, cleared only by a successful PUT, applied merge, or fresh week read replacing the text. (R392.49–R392.54; J26 `diary-undo-after-lost-save-1280`)
- [x] F164.33 A merge held back during a syllable cleared `unsure` when it was joined, although a later save was lost. Only a fresh answer clears it now. (R392.55)
- [ ] F164.34 A short text that also occurs inside the other device's text (我 in 我玩了很久) is not kept as its own paragraph; if the longer text is deleted later, both go (`mergeDiaryText` in `backend/src/diary/store.ts`). Rare. (Claude review of 8b4d8719)
- [ ] F164.35 Text typed while an earlier save waits for its answer is lost by a reload in three cases: the second save already failed while the first is open; she went back to the last saved text while its replacement is on its way (`finalizeTyped` sees no difference, so hiding sends nothing); the day changed with a syllable open. The page said 正在保存… or 没保存。. Falls under the reload loss the parent accepted. Rare. (Claude review of 7ba24cc9)
- [ ] F164.36 When the page is reloaded while a save is on its way, it can show the older text until the next refresh. The server has the new one. Rare. (Claude review of 8b4d8719)
- [ ] F164.37 A voice result that waits for a task note says 这个任务不在了。 when the task got a new number (这天和以后) while the page was on another tab. The text stays and can be copied (`useSyncTodayToDictation`). Rare. (Claude review of 8b4d8719)
- [ ] F164.38 Tests missing: dropping all but the last waiting merge; and for the doubt after a lost save: a fresh merge that keeps it, an answer with a held-back merge that clears it, the 没保存。 label of a parked text and the status during a syllable that ignore it. (Claude review of 7ba24cc9)
- [x] F164.39 `放进日记` refuses a merged diary above 5,000 characters although typing allows 20,000 there (`dictation/insert.ts`, `diary/store.ts` `appendDiary`). Fixed: both now share `diaryMaxLength(current) ?? MAX_DIARY_LENGTH` so speaking matches typing up to 20,000 on merged diaries and keeps spoken text in the box when refused. (R397.40)

## T165 日 周 月 and the first page (Codex review of 98ba2343, 2026-12-29)

One cause for F165.2, .5, .6, .8 and .9: 周 and 月 take the task and diary cards off the page, and with them the open form, the recording, the notices and the guard of 检查这张, while the store still believes that the day is on screen. Repair that once: the cards stay mounted but hidden, or their state lives above them, and "the day is shown" is only true in 日.

### Must fix before merging

- [x] F165.1 (ZOOM) After adding or changing a repeating task, 月 shows wrong totals until a reload: weeks loaded before stay as they were (0/3 instead of 0/20).
- [x] F165.2 (NOW) An open parent form loses its text when 周 or 月 is tapped; a refused save is then not reported there.
- [x] F165.3 (ZOOM) 后一月 and back while the diary loads leaves the month and that day's diary at 正在加载 for ever. Same cause as F164.15.
- [x] F165.4 (ZOOM) After hours away only the week of the chosen day and of today are loaded again; other weeks in 月 miss the changes of another device.
- [x] F165.5 (NOW) The microphone stays on in 周 and 月 without 正在听 or 说完了. Same class as F164.9.
- [x] F165.6 (NOW) A failed photo is not named in 周 and 月.
- [x] F165.7 (NOW) In 日 the day buttons say 任务 0/0 to a screen reader while the week is loading or could not be loaded.
- [x] F165.8 (NOW) A done mark refused while 周 or 月 is shown disappears without a word there.
- [x] F165.9 (OPEN) 检查这张, then 月 and back, then another photo: the first photo can replace the second one later.
- [x] F165.10 (ZOOM) A page left open over midnight keeps yesterday as today, now also in the totals. This closes F162.9 as well.
- [x] F165.11 The OPEN lines in `qa/evidence/T165.yaml` are not valid proof: a page criterion needs a journey step (`journey: J27 :: 1 open-root-1280`). Look at T162, T163 and T164 for the same mistake.
- [x] F165.12 Tests missing: ＋ from 月 goes to 周, a parent form over a view change, other weeks after a parent save, a mounted page over midnight. The comparison with the database must keep one store over many steps instead of a new one for each range.
- [x] F165.16 (NOW) Changing the day (in 日 or 月, or via 去看看) drops a half-filled parent form without a word; now it uses the same notice function as the automatic day change (with 新任务 for a blank title) and closes unchanged forms without a notice. This closes F162.7 as well.
- [x] F165.17 (ZOOM) The midnight check moves the page to the new day while she is typing or composing; now interval and `focus` wait 60 s after the last `input` or `compositionupdate` (while `show` on return still advances immediately), keeping both today and diary in sync.
- [x] F165.18 (NOW, review2 B1) Leaving 今天 for another tab discarded a changed or refused parent form; unmount now runs the same `leaveEditor` path as day changes and midnight (keeping the refused draft when `reportDraft` was not updated). (R396.23, R387.18, R387.25; J27 `tab-keeps-form-1280`, `tab-keeps-form-390`)
- [x] F165.19 (NOW, review2 B2) A changed or refused parent form open in 周 or 月 is now derived directly from the open editor and deduplicated by key against `store.parentNotices`; 打开 returns to 日 with the exact form and error intact, and 不要了 dismisses it. (R396.24; J27 `refused-form-across-zoom-1280`)
- [x] F165.20 (ZOOM/NOW, review2 B3) The cat bubble now speaks about tasks only when today's week `load === 'ready'`, keeps its last sentence while reloading or failed, and says nothing about tasks on first load. (R396.29; J27 `greeting-not-zero-on-rename-1280`)
- [x] F165.21 (ZOOM, review2 B4) One waiting diary entry no longer blocks its whole week from refreshing on `show()`; `shouldLoadDiaryWeek` always reloads on forced refresh and `mergeLoadedWeek` keeps the waiting entry. (R396.30, R396.34)
- [x] F165.22 (ZOOM, review2 B5) Every week entering the screen reloads for both tasks and diary and counts as loading until answered, while weeks that stay on screen are not reloaded by `watchWeeks` (keeping `select`'s existing reload on week switch for R391.6). (R396.31, R396.34; J27 `revisit-month-fresh-820`)
- [x] F165.23 (NOW, review2 B6) Unsavable minutes (`601`, open syllable / parked invalid) are now named in notices as `「...」的用时还没保存。` whenever their card is not on screen, and collapsed cards in 日 show `用时还没保存。`. (R396.25; J27 `invalid-minutes-notice-1280`)
- [x] F165.24 (OPEN/NOW, review2 B7) Delayed 检查这张 over 月→日 roundtrip was already prevented by T163's `cancelCheck` token; added unit and J27 browser regression tests. (R396.26; J27 `slow-check-over-month-1280`)
- [x] F165.25 (NOW, review2 B8) `409 too_many_photos` arriving in 月 was already listed by T163's notice builder; added unit and J27 browser regression tests with 知道了. (R396.27; J27 `too-many-photos-month-1280`)
- [x] F165.26 (NOW, review2 N2) When a diary refresh fails with cached text on screen, `DiarySection` now shows `日记没有加载出来。` with `再试一次` while keeping the textarea editable. (R396.32; J27 `diary-failed-cache-usable-1280`)
- [x] F165.27 (NOW, review2 N3) `还有 N 条` is now a button that expands to show all notices (resetting when count drops to 3 or fewer). (R396.28; J27 `expand-more-notices-1280`)
- [x] F165.28 (DOCS, review2 N4) Updated `.claude/skills/verify-tutor/features/j27-calendar.md` so viewport abort coverage matches the spec, and added device-date test at 07:30 `Asia/Singapore` plus real-page checks for hidden cards, mic shutdown on zoom, and 820 px layouts. (R396.33; J27 `day-820`, `week-820`, `month-820`, `mic-stops-on-month-1280`)

### Can wait

- [x] F165.13 Keyboard focus is lost after opening a day from 月 and after ＋ from 周.
- [ ] F165.14 In 周 the name for screen readers leaves out the tasks and the start of the diary, as in the prototype.
- [x] F165.15 The feature file names ＋ and dates that J27 does not use.
- [ ] F165.29 Test missing: the cat's greeting before the week has loaded. (Claude review of 8b4d8719)
- [ ] F165.30 `verify:checks` assumes that every `viewportStep` runs at 1280 and 390. A test that runs at one width passes it and fails only in the final report of a full run (happened on bd80bd1d). Check it in the short run too.
- [x] F165.31 (NOW) A changed title is stored but its answer is lost, the old title is typed back, then 打开 is tapped on another notice: the form closes without a notice and the server keeps the changed title, because `openNoticeEditor` does not call `leaveEditor`. Rare. Deferred by the parent on 2026-12-29 to the next small PR. (Claude review of df34357b) Fixed after #61: 打开 on another notice now leaves the open form as a notice first. (R397.33)
- [x] F165.32 周 or 月 opened while a Chinese syllable is still being composed in the diary and the browser sends no `compositionend`: no notice for it (`calendar/useTodayView.ts` `onZoom` flushes without park). Fixed: `diary.store.flush` accepts an optional `park` flag and `onZoom` now calls `diary.store.flush(day, true)` so open syllables are parked and named in notices without saving a normal `compositionend` twice. (R397.41)
- [x] F165.33 Test gap: unit test in `web/src/calendar/totals.test.ts` for a week whose diary failed to load while its tasks loaded (must fail when `failedDiaryWeeks` is dropped in `rangeLoadStatus`). Fixed: added a test with ready tasks and failed diary week that fails if `failedDiaryWeeks` is dropped from `rangeLoadStatus`. (R397.42)
- [x] F165.34 (Codex review of 39f47cd3) Rest of F165.31: after a lost-answer title change, `改好了`, reopening the failed notice, typing the original title back and leaving (`打开` on another notice, `修改` on another task, another day, `周`, another tab or `改好了`), `editorNotice` drops the reverted draft because `isFormDirty` is false and the notice keeps the old changed title. Fixed: `editorNotice` now keeps a form when it is dirty, differs from `lastSubmitted` or was changed after opening a notice, replacing the stored notice with the screen draft while leaving untouched notices intact and `取消` discarding. (R397.44)

## Verification rules (asked for by the parent on 2026-12-29)

- [ ] FQA.1 A last commit that only changes `qa/evidence/logs/` may keep the full verify run and the independent grade of its parent commit. Today the grade request, `verify:done`, the pre-push hook, `grade-tutor` and `merge:safe` all bind to the exact commit, so a new speech measurement (T160) meant repeating about 37 minutes of checks and the grade. The rule must still demand: the parent commit has a full passing run and a passing grade, nothing outside `qa/evidence/logs/` differs, and the new log was made on that parent commit. This changes the gate, so the parent commits it (`QA_APPROVED_GATE_CHANGE=1`).
- [ ] FQA.2 `full-check.sh` and the grade request notice stale evidence only after the long run. Check it first.
- [ ] FQA.3 (merge gate, the parent commits it): the push hook, grade-tutor and merge:safe ask for a grade of every task named at the start of a commit title, also for notes and merges of a task that is already on main.
- [ ] FQA.4 `qa/src/verify.ts` calls `process.exit` right after writing the report, so a piped output (GitHub's log) stops at 64 KB and the failed journey is not shown. Print failures first and let the write finish. (Seen on PR 61, 2026-12-30.)
- [ ] FQA.5 The offline step (`qa/src/offline.ts`) compares the shape of each eval report, but only the full check runs it. Give it a command of its own, so a changed eval shows a mismatch in minutes (found in T177).

## T159 question list (independent review of part 1, 2026-12-30)

- [ ] F159.1 Two sections with the same numbers (1, 2, 1, 2): an unreadable question can be shown in the first section instead of the second, because its place is found by number only (`web/src/reading/question-list.ts`).
