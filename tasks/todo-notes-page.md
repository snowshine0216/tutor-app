# Notes-only worksheet page tasks

- [ ] **T143 A notes-only study sheet works cleanly across 拍照读题, 聊一聊 and 检查**
  - Accept: READ Honest notes-only page succeeds in one call while visibleLabels or corrupt questions still retry (unit); LONG Full-page notes up to ~1200 chars and explain up to 400 chars stay intact within bounded limits (unit); PROMPT Reading and grading prompts accept notes-only pages, forbid invented questions, split multi-section boxes, and ignore edge sheets (unit); PAGE ReadAlong renders NotesOnly without question UI and math notes-only keeps points (unit); ASK Routes and voice tools handle empty questions without 500 or crash (unit); TALK /api/grade, voice tools, Check and Talk views handle notes-only sheets, teach English notes in English first, and save no attempts (unit); JOURNEY J11 and J4 notes-only journey steps and feature map updated (ui); REPLAY Synthetic sideways notes-page fixture and offline replay pass with zero spend (eval); H1 Parent reviews and signs off after trying a real notes-only page on the iPad (human)
- [x] Failing-first unit, route, and web tests written (`R358.1`–`R358.9`)
- [x] Shared, backend reading/grading/voice, and web reading/check/talk changes implemented
- [x] Synthetic sideways fixture (`qa/fixtures/images/notes-page.png`) and `read-notes-page.json` added without touching existing baselines
- [x] J11 and J4 notes-only journey steps and feature docs updated; `npm run feature-map` regenerated
- [x] Permanent T143 mutants added to `qa/reading-mutants.mjs` (8 with the missing-list pair)
- [x] `docs/SPEC-notes-page.md`, `tasks/plan-notes-page.md`, `tasks/acceptance.yaml`, `qa/evidence/T143.yaml` (H1 open), and `CHANGELOG.md` updated
- [ ] Reviewer commits and runs clean committed verification (`npm run verify` + browser journeys)
- [ ] H1: parent tries a real notes-only worksheet page on the iPad in 拍照读题, 聊一聊 and 检查
