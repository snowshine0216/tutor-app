# T111 (F08) The explaining model picks the knowledge notes: todo

Criteria: `tasks/acceptance.yaml` T111. Evidence: `qa/evidence/T111.yaml`.

- [ ] **T111 Note picker for explanations** · 听讲解 (`/api/explain`) and voice homework explanations only.
  - Accept: ORDER saved link, then pick, then keyword search on failure, else no notes; LIMITS one call per question, six at once, 10 s per call, 12 s in total; PRIVACY 易错点 never sent to the picker; COST recorded as note-pick; PHOTO photo pages unchanged (unit); J1 explanation with the picked note (ui); REPLAY the committed made-up recording meets the bar (eval); H1 parent decisions (human).

## Known gaps

- The unseen test (run 20261222-111205-eb5b223, spent once) was **not passed**. Both sets together, per run: right notes
  16, 16 and 17 of 17; unrelated notes 1, 0 and 1; nothing when nothing fits 3, 4 and 3 of 4. The one cause is private case 78.
- Private cases 48 and 36 miss in some runs.
- Live quality beyond the recorded runs is not claimed.
- Photo pages (拍照读题, its follow-up and its live voice chat) still get up to 20 notes of the subject, cut to 200 characters.
- One pick call can take over 10 s; that question then uses the keyword search.
- The keyword search alone meets the bar on the made-up cases, so the replay gate checks that recorded picks were used, not
  that they beat the fallback. Code that asked and then ignored the answer is caught by the unit tests, not by this gate.
- The parent has not yet reviewed the diff or the eval harness change.
- Merge, deploy and family-server restart are not included.
