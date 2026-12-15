# Tasks: v0.6.5 (spec `docs/SPEC-v0.6.5.md`)

- [x] **T95 Each sub-question is its own record (J1, D65, R72).** `shared/src/problems.ts` `groupSteps`.
  - Accept: 2(1)–2(3) and 4(1)–4(2) of the 语文 sheet give 4 records, the two wrong ones under their own stems; a shared heading still splits by (k);
    unlabelled blanks split where a name repeats; a 算式 / 答 pair stays one problem, even when 答 has its own sentence (unit).
  - Done: three R72 tests red on the old code, green after; the 算式 / 答 tests green both times. `npm test` and `npm run typecheck` green.
- [x] **T96 One read gives every question, with a calculator-checked answer (J2a, D66).** `backend/src/brain/reading.ts`, `shared` `Lesson`, fake brain.
  - Accept: parse keeps up to 10 questions; an arith answer the model got wrong is replaced by `verify.ts` (unit); prompt test.
  - Done: `reading.test.ts` (8 tests) red before, green after. The answer key stays on the server: `/api/read` and the voice page get
    `publicLesson` (unit, `learning.test.ts`, `voice.test.ts`). A flat one-question reply still parses as question 1, so `sheet-7` and J11 are
    unchanged; the page shows question 1 until T98. `npm test`, typecheck, J11 and J13 green.
- [x] **T97 `answerIn` and `judgeReading` (J2c, D68).** `shared/src/reading-check.ts`.
  - Accept: grandfather vs grandmother, "dining room", a number, two options named → no answer, nothing named → no answer (unit).
  - Done: 9 tests. Written before the module but first run after it, so three hand mutations stood in for red: dropping the
    containment rule, the whole-word rule or the help-question rule each fails a test (the first two survived until the
    "apple pie" and "I think on" cases were added).
- [x] **T98 The page goes question by question and reads options (J2a J2b, D67).** `web/src/reading/steps.ts`, `ReadAlong`.
  - Accept: steps per question and the next-question index (unit); J11: question 1's options read on the tap, 下一题 → question 2.
  - Done: `steps.test.ts` (7 tests) red before, green after. J11 now runs a 2-question `sheet-7`: open options, the bubble reads the question and
    options on the tap, 下一题 → only question 2 on screen, 想看哪一题 第2题 puts it first. The J11 screenshot caught question 1 left on screen
    (two siblings shared a React key); the new "question 1 is gone" check failed before the key fix. Feature file, README, feature map updated.
- [x] **T99 Text and voice check her answer (J2c, D69).** `askLesson`, `/api/read/ask`, reading tool `check_answer`, relay tool kit, persona.
  - Accept: the follow-up prompt holds the verdict when found (unit); `check_answer` right / wrong / no answer (unit); persona has no 不判分 in
    reading mode (unit); J11: typed "grandfather 对吗？" gets the verdict.
  - Done: red before, green after: `verdictRule` and `askLesson` (6 in `reading.test.ts`), `readingKit` (4, new file), the relay kit test, the
    persona D69 test, and two route tests (`learning.test.ts`, also red with the wiring removed). The relay runs a `ToolKit` when there are no Talk
    tools. J11 types "cat 对吗？" on question 2: the request carries n 2 and the code-checked reply shows. Ledger R73, R74. No free replay covers
    the reading or voice prompts; the live check in T101 does.
- [x] **T100 Voice follows the page and never goes silent unseen (J2b J2d, D70).** `FollowUp`, `useVoiceChat`, voice route `q`.
  - Accept: J11: voice opens with `q=2`; 下一题 while live sends `say`; the notice shows on a stall (unit or J18-style fake script).
  - Done: red before, green after: `voicePath`, `voiceNext`, relay `say` spells numbers, `readingFor` `at`, persona `at`, `VoiceBar` notice (component
    test, chosen over a second 8 s stall journey). The chat moved from `FollowUp` up to `ReadAlong`. J11: `q=2` in the socket URL; 下一题 while
    live → the voice caption "Question one. Draw a line…", the bubble unchanged. J4, J5, J13, J18 still pass. Ledger R75.
- [x] **T102 (ships as 0.6.6) Sub-questions are their own questions; only a choose-one or maths answer is marked (J2e, D71, R76).** `backend/src/brain/reading.ts`,
  `shared` `LessonQuestion.label`, `web/src/reading/steps.ts` and `ReadAlong.tsx`, persona, `check_answer` text, J11.
  - Accept: a 语文-like reply gives one question per sub-question with labels and positions; a fill-in, 连线, many-part or off-option key is
    dropped, maths keeps the calculator's (unit); voice "太阳" on 4(1) gives `checked: false` (unit, red on the old code); the voice line and
    想看哪一题 use the label (unit); the card shows the label (J11). Then the full verify and a live read by the parent (about ¥0.01).
  - Done: 8 backend + 3 web tests and the J11 label step red before, green after. The persona and `check_answer` text say n is the position
    and label the paper's number; a not-marked answer gets "不要说对或错…怎么想". `npm run verify` PASS on c8424eb
    (`qa/runs/20261215-041039-c8424eb/report.md`, 1,886 tests). Free replay `npm run eval -- grading` ran. Live re-read by the parent PASS, ¥0.0094 (`qa/runs/20261215-t102-live-read.json`).
- [ ] **T101 Verify and release 0.6.5.** `npm run verify`, version, CHANGELOG, release note, PR. Live checks wait for the parent's budget.
  - Done: review fix (an odd answer key no longer fails the read, test red first); version 0.6.5, CHANGELOG, `docs/qa/release-0.6.5.md`.
  - Done: `npm run verify` PASS on 591d7c1 (`qa/runs/20261215-012612-591d7c1/report.md`): checks, typecheck, 1,875 tests, mutate, build, e2e J1–J18.
  - Done: live read by the parent, ¥0.0088 (`qa/runs/20261215-t96-live-read.json`): English 5/5 keys right; 语文 sub-questions packed as
    options, one key per multi-blank question (4 → 时间, the teacher marked 太阳). Details in the release note; fix proposed as T102.
  - Open (parent): the merge, the family server restart, the iPad smoke test, one live voice "is grandfather right?".
    Total live spend on 0.6.5: ¥0.0181 of the ¥0.10 budget.
