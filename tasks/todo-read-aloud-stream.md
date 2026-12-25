# T125 read-aloud plays while it is being made

Spec: `docs/SPEC-read-aloud-stream.md`. Criteria: `tasks/acceptance.yaml` T125. The parent replied "agree, start the read-aloud fix" on 2026-12-25.

- [ ] **T125 Read-aloud starts early, is never cut off by its length and never leaves the button stuck**
  - Accept: START the first audio reaches the page and plays while the clip is still being made (unit); LONG a clip whose audio takes longer than 20 s to arrive is heard to the end, and only silence times out (unit); ONCE each clip is paid for, recorded and cached once, also after a stop, a closed page or a second request in progress, and an incomplete clip is not cached (unit); FAIL every failure ends the line, and the button can be used again (unit); STOP a stop, a new line or the talk page silences the old line at once (unit); PAGE in the browser a slow line starts before it is complete, and ends normally (ui); H1 the parent agreed to this fix, with hearing it on the iPad as the open task below (human).
- [x] Server: stream, silence limits, join in progress, cache and usage once
- [x] Page: play while loading, iPad rules, never stuck
- [x] Journey step, feature files, feature map, D20 in `docs/SPEC.md`
- [ ] Review, full verify, independent grade, PR
- [ ] After the merge: the parent hears a long line on the iPad start within a few seconds and play to the end, also with the silent switch on
