# Spec: 喵老师 v0.6.5 — every sub-question saved under its own stem; 拍照读题 goes question by question and checks her answer

Status: **Approved by the parent 2026-12-15 ("agree", live budget about ¥0.10). T95–T100 done; T101 release prepared. T102 (D71) approved
2026-12-15 ("agree, start T102 in the same PR") after the live read.**
Base: `main` @ c7fc654 (0.6.4 merged); branch `snowshine0216/v0.6.5-reading-next`. `docs/SPEC-v0.6.4.md` still applies.

## 1. Objective

| # | Report (parent, 2026-12-15) | Done means |
|---|---|---|
| J1 | 语文 第七单元提优练习: 学习情况 saved 2(2)'s wrong 第五笔 (she wrote 一, right is 竖) under 2(1)'s stem "“我”字共__笔", and 4(1)'s shí间 (right 太阳) under 4(2)'s stem "妈、姐、妹…" | Each sub-question (1)(2)(3) of a numbered question is its own record, with its own stem, answer and mark |
| J2a | 拍照读题 on a 5-question English sheet only ever reads question 1; there is no way to reach question 2 | One photo gives every complete question on it. A 下一题 button is on screen whenever a next question exists |
| J2b | After the knowledge boxes, question 1 shows its options but never reads them | Opening a question reads the question and every option aloud, English in English |
| J2c | In 语音追问 she asked "is grandfather right?" and the tutor said nothing | The tutor checks her answer by code, says right or wrong and why; when wrong it explains why hers does not fit, why the right one does, and every option. English by default for an English question, Chinese when she says she does not understand |
| J2e | Live read 2026-12-15: the 语文 sheet's sub-questions came back packed as the options of questions 2 and 4, each with one key for its first blank (4 → 时间; the teacher marked 太阳) | Each sub-question is its own question, so 下一题 stops at 2(2). Code checks only a choose-one answer or calculator maths; a fill-in, a 连线 or a several-part question is explained but never marked, so a teacher-right 太阳 is never called wrong |
| J2d | (same report) the voice chat went silent with no message | A silent voice chat in 拍照读题 shows "喵老师没听到，再说一次好吗？" and reconnects, like 聊一聊 (R71) |

## 2. Diagnosis (evidence)

- J1: `shared/src/problems.ts` `groupSteps` joined every item with a `part` and the same `n` into one problem (meant for 算式 / 答).
  Question 2 has three sub-questions with two blanks each, so all six blanks became one record. The record then showed the
  longest stem (2(1)'s, the first of equal length) next to the only wrong blank (2(2) 第二空). Question 4 broke the same way.
  `questionScore` and the voice tool `problemsOf` share the grouping. The model's reading was right; the code's grouping was not.
- J2a: `readLesson` asks for one question ("读指定的题（未指定则读最清楚的第一道完整题）"), and the page has no way to ask for another.
- J2b: the page's steps are knowledge boxes → key words → meaning. The options sit in a closed 「右边的选项」 list and are read only one tap at a time.
- J2c: the reading persona and the text follow-up both say "不判分，不给出答案 / 不要告诉她选哪一个". The reading session has no tools, so it cannot
  check an answer, and the lesson does not hold the right answer. Whether the silence itself was the R71 stall or the model holding back
  cannot be told without the family server's `voice …` log lines (0.6.4 I2).
- J2d: `FollowUp` uses `useVoiceChat`, so the 0.6.4 watchdog already reconnects in 拍照读题, but the page never shows `chat.notice`.

## 3. Decisions

| Id | Decision |
|---|---|
| D65 (J1) | `groupSteps` keeps one number's steps together until the sub-question label at the start of `part` changes ("(1)第二空" → "(2)第一空") or a step name repeats (a second 第一空). Question text is not used: a 答 step often has its own short sentence (the Benny test in `web/src/check/view.test.ts`). |
| D66 (J2a) | One read returns every complete question: `Lesson = { id, subject, points, questions: LessonQuestion[] }` with `LessonQuestion = { n, sentence, options, keywords, meaning, prompt, answer, check }`, at most 10. `answer` is one printed option verbatim when there are options. For an arith or compare check, `verify.ts` computes the answer and replaces the model's. The 想看哪一题 box picks the starting question. One paid call per photo, not one per question, so 下一题 needs no network. |
| D67 (J2a, J2b) | Steps: knowledge boxes, then for each question: the question (sentence and every option shown open), key words, meaning. A tap that opens a question reads the sentence and all options aloud in one go, in English for an English question. 「读题目和选项」 reads them again. 「下一题」 shows on every step of a question that has a next one, with 第 k / N 题. The first question after a fresh photo is not read by itself: iPad Safari blocks audio not started by a tap. |
| D68 (J2c) | Pure `shared/src/reading-check.ts`. `answerIn(question, said)`: her answer is the single printed option named in what she said (whole words; one inside another named option does not count, so "apple pie" ≠ "apple"), or for maths a lone number or > < =. A help question ("what does grandfather mean?", D29 `isHelpQuestion`) is no answer. `judgeReading(question, answer)`: right or wrong against the key (`optionIndex` for options, `rightAnswer` for maths, `answerKeyMatch` for text), never from a model; no key → no verdict. |
| D69 (J2c) | Text 提问: `/api/read/ask` carries the question number; when `judgeReading` finds an answer, the prompt gets the verdict and the explain rule (right: why; wrong: why hers does not fit, why the right one does, then every option one sentence each). Voice: reading sessions get one tool, `check_answer {n, answer}`, run by the server with `judgeReading`; its `next` holds the same rule. In both, an English question is explained in simple English, and in Chinese once she says she does not understand. The reading persona drops "不判分". 聊一聊's rule (wrong → do not say the answer, try again) is unchanged. Answers checked here are not saved to 学习情况 (help mode). |
| D70 (J2b, J2d) | 语音追问 opens at the question on screen (`&q=n`); the session knows every question. Tapping 下一题 while the voice chat is live sends the next question and its options to the voice tutor to read (`say`), instead of browser speech, so the two never talk at once. `FollowUp` shows `chat.notice`. |
| D71 (J2e) | Questions gain `label` (the paper's number, "3" or "2(2)") and a server-only `kind`: choose (pick one printed option, including a Fill in the blank with options under it), match (连线), fill (she writes it), many (several things to answer in one question). `n` is now the position, 1…N, so every sub-question has its own id for 下一题, `/api/read/ask` and `check_answer`; the label falls back to the model's `n`, then the position. Each (1)(2)(3) sub-question is its own question, its sentence led by the shared stem. Up to 15 questions. The answer key is kept only for calculator maths (arith / compare) or a choose question whose key is exactly one of its options; anything else has no key, so no verdict, in text and voice alike (stricter than the T102 proposal, which kept one-blank fill-ins: the live read keyed 4(1) 时间 against the teacher's 太阳). The card shows the label next to 第 k / N 题; the voice says "第 2 题第 2 小题" / "Question 2, part 2"; 想看哪一题 matches "2(2)" or the leading number. |

## 4. Tests and evals

- Unit: `problems.test.ts` R72 (J1, done). `reading-check.test.ts` (D68). `reading.test.ts`: parse of `questions`, the calculator replaces a wrong
  maths answer, the follow-up prompt holds the verdict only when an answer was found (D66, D69). Reading tools runner (`check_answer`), persona test
  (no 不判分, verdict rule), `steps.test.ts` for the question steps and the next index (D67).
- E2E: J11 extended. A 3-question fake lesson: the knowledge box → question 1 with its options read → typed "grandfather 对吗？" gets the verdict
  → 下一题 → question 2 → voice opens with `q=2`. Feature file `j11-reading.md`, README, `npm run feature-map`.
- Eval: no suite covers 拍照读题 prompts. Free: the prompt tests above. **Live (needs the parent's budget, about ¥0.10):** one read each of the two
  private originals (`qa/evals/private/worksheet-tutor/2026-12-13-english-family-5-questions.jpg`, the 语文 sheet) to see all questions and right answers,
  plus one voice "is grandfather right?" try.
- D71 (T102): `reading.test.ts` R76 (labels, positions, the key rule), `tools/reading.test.ts` R76 (a 语文 fill-in "太阳" is never marked),
  `steps.test.ts` (label in the voice line and in 想看哪一题), persona test (label), J11 (the label on the card). Live, about ¥0.01 (parent):
  the same two photos again; expect 7 语文 questions with labels 1, 2(1)–2(3), 3, 4(1)–4(2), keys only on the English ones.
- J1 needs no synthetic grading case: the eval scores the model's items, and the items were right; the bug was in the grouping after them.
  The original photo is in the ignored `qa/evals/private/grading/`.

## 5. Boundaries

- Always: the calculator decides maths; a question is read before it is checked; English read in English first; the chat never stops silently.
- Ask first: live spend, the merge if `merge:safe` refuses, the family server restart.
- Never: save 拍照读题 checks as homework; make one paid read per 下一题.
