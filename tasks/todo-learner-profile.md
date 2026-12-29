# T147 The learner's profile in 设置

Spec: [SPEC-learner-profile](../docs/SPEC-learner-profile.md).

- [ ] **T147 The learner's profile and the Grade 1 pack**
  - Accept: SAME with the default profile every prompt and the voice instructions are the bytes of the merge base (unit); PACK grade text, skills and number rules come from the pack only, and a static test keeps it so (unit); FLOW another age, textbook and a test pack reach every prompt of section 2 through the real routes; an open talk keeps the profile it started with (unit); NOTE the note reaches only its three prompts, as data, at most 200 characters (unit); SAVE the fields are saved, checked and restored, also from old, broken and newer settings (unit); PAGE the 设置 journey passes at both sizes (ui); REPLAY the free replays give the same results as before (eval); H1 the parent agreed to the profile (human).
- [x] The merge base's prompts recorded as a fixture, before any change
- [x] Grade 1 pack, and every use of a grade reads it
- [x] Settings fields, checks and 设置 page
- [x] Note for the learner in the voice, explaining and practice prompts
- [x] Static test for grade text outside the packs
- [x] Journey step, `features/` file, README entry, feature map
- [ ] Review, full verify, independent grade

Follow-ups (the parent's decision, 2026-12-29), fixed after the finish-first tasks:

- [ ] Two saves of one field that reach the server in the wrong order leave the older value stored while the page shows the newer one
- [ ] A save that never gets an answer is not sent again when the field is left with the same value
- [ ] English practice does not get the age, and re-marking, photo reading, note choosing and the method help do not get age or textbook: decide whether they should
- [ ] A voice chat that is open while the profile changes on another device explains with the old profile, but a photo taken in it is graded with the new one
- [ ] Before a second grade pack (T152): skill names still written in the grading text, typing the usual age by hand does not count as typed, a refused grade choice jumps back and is not sent again
- [ ] An earlier reply can replace a newer draft of the child's name
- [ ] Tests: 设置 passes a new grade on to 练一练 (needed before T152), the grade in the parent-requirements line of a practice prompt, and the no-judging rule when a reading voice session moves to another question
- [ ] Once after the upgrade: the same video topic asked again within 24 hours makes a new clip (about ¥1.50) instead of reusing the old one, because the key now covers the whole prompt
- [ ] A textbook name with an apostrophe (`Oxford's English`) is refused (T147's grade)
- [ ] Tests: the voice-to-text correction does not send the age (T147's grade)
