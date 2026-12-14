# Tasks: v0.6.4 (spec `docs/SPEC-v0.6.4.md`)

- [ ] **T92 The server logs every voice session (I2, D63, R71).** `VoiceEvents.log`, provider and relay events, `/ws/voice` → `req.log`.
  - Accept: provider logs `voice connected` with the log id, `voice reconnect` on a 5xx and `voice failed` on a 4xx (unit, fake Seeduplex);
    the relay logs `voice session ready` and `voice session ended` with the session id, and no logged field holds a transcript, a reply or the sheet (unit).
- [ ] **T93 A silent chat says so and reconnects (I1, D61 D62, R71).** `web/src/talk/watchdog.ts`, `useVoiceChat`, Talk notice.
  - Accept: `stalled` true only 8 s after her line with nothing since (unit); J18 runs a photo → a stall with an unfinished caption → the notice →
    a new session about the same photo → "是十三" → "对啦" (e2e); feature file, README and feature map updated.
- [ ] **T94 Verify and release 0.6.4.** `npm run verify` on the committed tree; version, CHANGELOG, release note, PR.
  - Open (parent): the merge, the family server restart, then a live 聊一聊 try on the iPad.
