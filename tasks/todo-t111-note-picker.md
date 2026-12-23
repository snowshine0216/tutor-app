# T111 (F08) The explaining model picks the knowledge notes: todo

Criteria: `tasks/acceptance.yaml` T111. Evidence: `qa/evidence/T111.yaml`.

- [ ] **T111 Note picker for explanations** · 听讲解 (`/api/explain`) and voice homework explanations only.
  - Accept: ORDER a sent knowledgeId, then pick, then keyword search on failure, else no notes; LIMITS one call per question without retry, six open at once, 10 s per call, no question is started once 12 s have passed (checked before its prompt is built); PRIVACY 易错点 never sent to the picker; COST recorded as note-pick; PHOTO photo pages unchanged (unit); J1 one pick before the tap and the explanation with the picked note (ui); J1NOTE the keyword search would choose the other note (unit); REPLAY the committed made-up recording replays and meets the bar (eval); GATE what makes the offline retrieval gate and the proof check fail, as stated under Known gaps (unit); H1 parent decisions (human).

## Known gaps

- The unseen test (run 20261222-111205-eb5b223, spent once) was **not passed**. Both sets together, per run: right notes
  16, 16 and 17 of 17; unrelated notes 1, 0 and 1; nothing when nothing fits 3, 4 and 3 of 4. Private case 78 is the one cause
  only when both sets are taken together; scored per set, the made-up half also missed the bar in run 1 (case 67).
  Private case 81 missed in run 2, within the bar.
- One explain request carries at most 24,000 characters of note text. Beyond that a picked note is left out without a message:
  three questions with a different 9,000-character note each send only the first two notes.
- The pick is made with the explanation, as soon as the photo is graded, while she still confirms the readings:
  every wrong or blank question is paid for even if 听讲解 is never tapped. A corrected reading asks and pays again. So does a
  question whose explanation request failed, at the confirmation or a tap on 听讲解, and every wrong or blank question when a photo
  is graded again, also the same one.
- Private cases 48 and 36 miss in some runs. Made-up case 16 was missed in two of three recorded runs, within the bar.
- A saved link never reaches an explanation: `/api/explain` honours a knowledgeId when one is sent, but no page sends one
  yet. Keeping links is a separate later step.
- Live quality beyond the recorded runs is not claimed.
- Photo pages (拍照读题, its follow-up and its live voice chat) still get up to 20 notes of the subject, cut to 200 characters.
- One pick call can take over 10 s; it is aborted and that question uses the keyword search. An aborted call may still be
  billed, and its cost is unknown.
- With slow answers (3 s each) about 12 of 30 questions run out of time and use the keyword search.
- Six calls at once is per explain request; two requests at the same time can have twelve open.
- The offline retrieval gate fails when the committed recording is absent or has no made-up records; it lacks one of the 3 repeats, or in a repeat a record or a case that has a recorded prompt; a case with a recorded prompt is no longer asked; it holds a record no case uses (labelled other than made-up, of a removed case or one not asked, a second one for the same case and repeat, or a repeat other than 1 to 3) or a record without exactly one call; it misses the bar; a made-up case did not use its recorded pick (fallback or not asked) or did not get the notes its reply names; today's pick prompt differs from the recorded one; or a scripted pick of none, or of two notes in a given order, does not give exactly those notes. It does not check the app's time limits (only a recorded reply slower than the 10 s call limit fails it) or that the app's routes use the picker: unit tests, route tests and J1 do. It does not check a used record's model name or extra fields, or what its reply holds beyond the first answer. It compares the committed files with each other, so a deliberate edit that keeps them consistent still passes and shows only in the diff, for example a case removed with its records and hash, a repeat copied over another, a reply changed to a right answer, two records with their case numbers swapped, or a case listed twice.
- The 12 s limit is checked before a question's prompt is built, so a call can start a few milliseconds late (building
  one prompt took 0.8 ms over 40 long notes, and about 12 ms over 40 notes of the longest allowed size).
- A paid retrieval run does not count failed or aborted calls against its budget: their cost is unknown. The grading and
  practice evals still check only what is already spent, so their last call can pass the budget (as on main).
- Calls cut off at the 12 s limit show cost 0 in the ledger and may still be billed.
- 易错点 typed into the first 120 characters of a note body would be sent to the picker.
- The parent has not yet reviewed the diff or the eval harness change.
- Merge, deploy and family-server restart are not included.
