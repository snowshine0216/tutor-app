# Tasks: v0.6.4 (spec `docs/SPEC-v0.6.4.md`)

- [x] **T92 The server logs every voice session (I2, D63, R71).** `VoiceEvents.log`, provider and relay events, `/ws/voice` → `req.log`.
  - Accept: provider logs `voice connected` with the log id, `voice reconnect` on a 5xx and `voice failed` on a 4xx (unit, fake Seeduplex);
    the relay logs `voice session ready` and `voice session ended` with the session id, and no logged field holds a transcript, a reply or the sheet (unit).
  - Done: 7b379a0. The 4 new tests were red before the change and green after.
- [x] **T93 A silent chat says so and reconnects (I1, D61 D62, R71).** `web/src/talk/watchdog.ts`, `useVoiceChat`, Talk notice.
  - Accept: `stalled` true only 8 s after her line with nothing since (unit); J18 runs a photo → a stall with an unfinished caption → the notice →
    a new session about the same photo → "是十三" → "对啦" (e2e); feature file, README and feature map updated.
  - Done: `watchdog.test.ts` red without the module, green after. J18 (photo-stall fake script) passes with J4, J5 and J11. The notice clears when she speaks again,
    because clearing on the tutor's line hid it within milliseconds (J18 caught it). A per-chat save dedup (D64) was tried and dropped, because 学习情况 already counts
    only the latest check of a sheet (D18), and the dedup hid 4 answers (J18 caught it).
- [ ] **T94 Verify and release 0.6.4.** `npm run verify` on the committed tree; version, CHANGELOG, release note, PR.
  - Done: version 0.6.4, CHANGELOG, `docs/qa/release-0.6.4.md`.
  - Done: `npm run verify` PASS on 1c27374 (`qa/runs/20261214-124734-1c27374/report.md`): checks, typecheck, 1,831 tests, mutate, build, e2e J1–J18.
  - Open (parent): the merge, the family server restart, then a live 聊一聊 try on the iPad.
