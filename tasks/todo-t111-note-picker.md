# T111 (F08) The explaining model picks the knowledge notes: todo

Criteria: `tasks/acceptance.yaml` T111. Evidence: `qa/evidence/T111.yaml`.

- [ ] **T111 Note picker for explanations** · 听讲解 (`/api/explain`) and voice homework explanations only.
  - Accept: ORDER a sent knowledgeId, then pick, then keyword search on failure, else no notes; LIMITS one call per question without retry, six open at once, 10 s per call, nothing starts after 12 s; PRIVACY 易错点 never sent to the picker; COST recorded as note-pick; PHOTO photo pages unchanged (unit); J1 explanation with the picked note (ui); REPLAY the committed made-up recording meets the bar, gives each case its recorded notes and matches today's prompt (eval); H1 parent decisions (human).

## Known gaps

- The unseen test (run 20261222-111205-eb5b223, spent once) was **not passed**. Both sets together, per run: right notes
  16, 16 and 17 of 17; unrelated notes 1, 0 and 1; nothing when nothing fits 3, 4 and 3 of 4. Private case 78 is the one cause
  only when both sets are taken together; scored per set, the made-up half also missed the bar in run 1 (case 67).
- Private cases 48 and 36 miss in some runs. Made-up case 16 was missed in two of three recorded runs, within the bar.
- A saved link never reaches an explanation: `/api/explain` honours a knowledgeId when one is sent, but no page sends one
  yet. Keeping links is a separate later step.
- Live quality beyond the recorded runs is not claimed.
- Photo pages (拍照读题, its follow-up and its live voice chat) still get up to 20 notes of the subject, cut to 200 characters.
- One pick call can take over 10 s; it is aborted and that question uses the keyword search. An aborted call may still be
  billed, and its cost is unknown.
- With slow answers (3 s each) about 12 of 30 questions run out of time and use the keyword search.
- Six calls at once is per explain request; two requests at the same time can have twelve open.
- The replay gate does not check the time limits or that the app's routes use the picker; unit tests, route tests and J1 do.
- The parent has not yet reviewed the diff or the eval harness change.
- Merge, deploy and family-server restart are not included.
