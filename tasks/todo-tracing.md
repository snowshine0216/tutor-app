# T124 traces in Phoenix: todo

Spec: `docs/SPEC-tracing.md`. Criteria: `tasks/acceptance.yaml` T124.

- [ ] **T124 Tutor's model calls and voice text reach Phoenix, and the clear button removes them**
  - Accept: ROWS every new usage row appears in Phoenix exactly once, including failures, after a retry and after a restart (unit); VOICE each final sentence from the child and the tutor is stored once, also in an interrupted turn, no audio is stored, and voice rows offer no replay (unit); DOWN with Phoenix refusing, hanging or failing, grading and voice give the same result without waiting and the rows arrive later (unit); SECRET planted fake keys appear in no request body, log or stored span (unit); CLEAR clearing removes Phoenix data, also when Phoenix was down or a send was running, and never reports it early (unit); OFF without the settings nothing is sent and nothing else changes, and tests never read the real settings (unit); PAGE the trace page shows the sent, waiting and 待清除 states, voice text and correct wording (ui); H1 the parent sees one real worksheet and one voice chat in Phoenix, clears them, and they are gone (human).
- [x] Step 1 backend: settings, migration, recording, sender, redaction, clearing, status route
- [x] Step 2 page, journey, feature map, SOP section 14 and 15, `tutor.env.example`, `.env.example`, D17
- [x] Step 3 test against a throwaway Phoenix 23.2.0 with made-up data
- [ ] Step 4 full verify once, independent grade, PR
- [ ] After the merge: the parent creates the Phoenix key, switches tracing on ([SOP](../docs/SOP-deploy.md) section 14), sees one real worksheet and one voice chat in Phoenix, clears them and sees that they are gone
