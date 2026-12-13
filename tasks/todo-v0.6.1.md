# Tasks: v0.6.1 (spec `docs/SPEC-v0.6.1.md`)

- [x] **T71 HANDOFF merge wording (F1, D52).**
  - Accept: HANDOFF has no "merge only on the parent's go-ahead" without the `merge:safe` rule (manual).
- [x] **T72 An option is an answer, not a command (F7, D46).** Relay keeps her last final sentence; runner refuses `check_homework` on an option match.
  - Accept: "Take a photo." during a practice set with that choice → no photo request, result says record_attempt (unit, R58). Persona and tool description (prompt test).
- [x] **T73 Every option explained (F5, D49).** Explain input options, explain prompt, turns texts, practice reveal choices.
  - Accept: explain prompt lists options and asks why each other option does not fit (prompt test, R59). First-miss and settled `next` for an options item (unit). Free replay `npm run eval -- practice`.
- [x] **T74 Knowledge boxes first in 聊一聊 (F4, D47).** `teach_first`, `next`, persona.
  - Accept: a sheet with notes → `teach_first` and `next` teaches them before the questions; no notes → no `teach_first` (unit, R60).
- [x] **T75 Knowledge boxes first in 拍照读题 (F4, D48).** Lesson `points`, read prompt, ReadAlong steps, reading persona.
  - Accept: points parsed and optional (unit). ReadAlong shows the first point before the key words (ui J11). Reading persona rule (prompt test, R61).
- [x] **T76 One photo = one conversation (F6, D45).** `sheet` client message, relay session reset, `reset` to the page, captions cleared, sheet panel on top with notes and options.
  - Accept: second sheet → old attempts saved, old session closed, new session's instructions hold only the new sheet, page gets `reset` (unit, R62). Page clears captions on reset (unit). J4 step (ui).
- [ ] **T77 Grading latency (F2, D50).** Ledger analysis in the spec (done); live A/B on the real set staged for the parent (≈ ¥0.5).
  - Accept: the parent picks an effort from the A/B report (human, parent's budget).
- [x] **T78 Settings switch and Lab on the iPad (F3, D51).** Ledger: 34 Lab runs, effort low → medium on 2026-12-11. J7/J8 at 820 × 1180 passed (`qa/runs/20261213-102517-6932542-e2e`).
  - Accept: ledger evidence in the spec; J7/J8 at iPad size (ui). Open: the parent glances at both on the real iPad (human).
- [x] **T79 Verify.** `npm run verify` PASS on f220da7 (`qa/runs/20261213-102733-f220da7/report.md`): 1760 tests, mutate, 17 journeys.
