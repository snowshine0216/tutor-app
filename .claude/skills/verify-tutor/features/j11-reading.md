# J11 拍照读题 and the family knowledge notebook

The child opens a photo without starting a chat. Every complete question on the photo is read (D67); she goes question by question with 下一题. For each question she hears it with every option, then works through English keywords before the whole sentence, can ask for help, and can save a word for later review. Her parent can update the record and use it to make a worksheet.

## Sub-features

- `j11-full-passage` checks all of Q10 including its opening, spoken “blank” and options. Keep the printed underscores on screen.
- `j11-progressive-math` starts with a Chinese translation. Meaning and confusion do not unlock hints. Each method request unlocks one new step.
- `j11-first-answer` keeps the first answer and the available key in 学习情况 across corrections.
- `j11-pending` shows reading progress and prevents duplicate requests on desktop and phone.

See the [reading eval guide](../reading-eval.md) for model and voice evidence beyond the scripted journey.

- `j11-photo` starts reading as soon as a photo is picked. 重新识别 reuses it; a question number in 想看哪一题 puts that question first.
- `j11-questions` (D67) shows 第 k / N 题 with the question and every option open. A tap that opens a question reads it and all its options
  aloud (English in English); 读题目和选项 reads them again. 下一题 is on every step of a question that has a next one. Each sub-question
  (1)(2)(3) is its own question (D71): the card adds the paper's number ("第 2 / 2 题 · 纸上第 2(1) 题"), and 想看哪一题 accepts "2(2)".
- `j11-points` (F4, R61) teaches the page's knowledge boxes (知识点总结, 解题方法提示) first, like a teacher: each box as printed, its
  explanation, 读原文 / 听讲解, then 学会了，看题目. Math skips these boxes until she asks for a method. The reading voice persona also teaches `points` first.
- `j11-meaning` pauses at each keyword. The sentence appears after the child continues.
- `j11-follow-up` offers typed questions and a voice session tied to this reading, about the question on screen. When she gives an answer
  ("cat 对吗？"), code checks it against the key the read kept on the server and the tutor explains: right → why; wrong → why hers does not fit,
  why the right one does, every option (D69). English questions are explained in simple English, Chinese once she does not understand. The voice
  session's only tool is `check_answer`. Help questions ("what does uncle mean?") are never judged. Only a choose-one question or calculator
  maths is marked (D71, R76): a fill-in, a 连线 or a several-part question is explained but never called right or wrong.
- `j11-voice-question` (D70) 语音追问 opens at the question on screen (`&q=n`). 下一题 while the chat is live hands the next question to the voice
  tutor (`say`, numbers spelled) instead of the page's speech. A silent chat shows 喵老师没听到，再说一次好吗？ and reconnects (R71 watchdog, R75).
- `j11-notebook` saves a word as 还不认识, persists 已学会 after reload and passes the topic to practice.
- `j11-teaching-context` The tutor consults the learning records before explaining. Route tests check the teaching notes in the model context.
- `j11-video` The optional demonstration button is hidden while the parent's 视频小演示 setting is off (J17 turns it on).
- The parent can also enter a method or edit notes directly. Help and wrong answers save the question in 学习情况 with the first answer. 记为待复习题 also saves it there. English math starts with the translation and waits for a method request.

## How to get to it (user POV)

Open 拍照读题 → 从相册选. Learn each 知识点 and tap 学会了，看题目: question 1 is read with its options. Tap 看关键词, 下一个词, then 记为生词. Continue to 听懂了，看整句. Type a question or use 语音追问. Tap 下一题 for the next question. For review, open 家长 → 知识库, find the word and choose 已学会 or 生成练习单.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J11 '` with the synthetic seed and injected mic. See `qa/e2e/journeys/j11-reading.spec.ts`.

1. Pick `sheet-7.png` (two questions). Check that 先学知识点 and the box's explanation come first; tap 学会了，看题目. Check 第 1 / 2 题, the open
   option `b. a fruit` and the bubble reading the question and both options. Tap 看关键词: 画一条线 appears before 整句的意思, and no video button is shown (视频小演示 is off).
2. Save the second keyword, `each`. Check the 知识库 confirmation.
3. Open the sentence, ask “each 是什么意思？”. Check the reply, the unanswered 学习情况 record and the manual save confirmation.
4. Tap 下一题: 第 2 / 2 题 · 纸上第 2(1) 题, only question 2 on screen, the bubble reads "Which one is a pet? cat. apple.", and no 下一题 on the last question.
   Type "cat 对吗？": the request carries n 2 and the code-checked reply (fixture `read-ask-checked.json`) shows.
5. Start voice on question 2, check that the socket URL carries the reading ID and `q=2`, and wait for 我在听，你说吧。 End voice.
6. At 390 × 844 enter 第2题 and retry without picking a new file. Question 2 comes first. Start voice and tap 下一题: the voice caption reads
   "Question one. Draw a line…" and the bubble keeps question 2 (no page speech). End voice; 看关键词 → question 1's keyword. Verify the page width.
7. In 知识库 change the word from 还不认识 to 已学会. Reload to confirm persistence.
8. Generate practice. Check the English focus `each · 每一个`, six printable questions and the phrase `Each child`.

## Gotchas

- Start fresh. Reusing an already learned word preserves its status.
- The socket test verifies session startup. The route tests check that the voice provider receives the text, choices and teaching notes. No live voice or paid video runs here.
- The optional HappyWan clip is five seconds at 480P. Creation and polling have separate mocked route tests. See `docs/video-demonstrations.md`.
- The private worksheet eval runs separately. Keep family photos out of browser fixtures.

Read buttons show 正在准备朗读… while audio is loading. Other read buttons wait with 请稍等… and a spinner. Typed questions show 正在处理，请稍等… and cannot be sent twice. A failed request explicitly asks to check the connection and retry. J11 also holds the speech response on desktop and phone to verify these states.
