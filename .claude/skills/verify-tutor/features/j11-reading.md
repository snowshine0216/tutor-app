# J11 拍照读题 and the family knowledge notebook

The child opens a photo without starting a chat. She works through English keywords before the whole sentence, can ask for help, and can save a word for later review. Her parent can update the record and use it to make a worksheet.

## Sub-features

- `j11-photo` starts reading as soon as a photo is picked. 重新识别 reuses it with a question number.
- `j11-points` (F4, R61) teaches the page's knowledge boxes (知识点总结, 解题方法提示) first, like a teacher: each box as printed, its
  explanation, 读原文 / 听讲解, then 学会了，看题目. Never skipped. The reading voice persona also teaches `points` first.
- `j11-meaning` pauses at each keyword. The sentence appears after the child continues.
- `j11-follow-up` offers typed questions, the original right-hand choices and a voice session tied to this reading.
- `j11-notebook` saves a word as 还不认识, persists 已学会 after reload and passes the topic to practice.
- `j11-teaching-context` The tutor consults the learning records before explaining. Route tests check the teaching notes in the model context.
- `j11-video` The optional demonstration button is hidden while the parent's 视频小演示 setting is off (J17 turns it on).
- The parent can also enter a method or edit notes directly. The child can save a whole question with 记为待复习题. These entry points are outside the scripted journey.

## How to get to it (user POV)

Open 拍照读题 → 从相册选. Learn each 知识点 and tap 学会了，看题目. Tap 下一个词, then 记为生词. Continue to 听懂了，看整句. Type a question or use 语音追问. For review, open 家长 → 知识库, find the word and choose 已学会 or 生成练习单.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J11 '` with the synthetic seed and injected mic. See `qa/e2e/journeys/j11-reading.spec.ts`.

1. Pick `sheet-7.png`. Check that 先学知识点 and the box's explanation come first; tap 学会了，看题目. Check that 画一条线 appears before 整句的意思 and that no video button is shown (视频小演示 is off).
2. Save the second keyword, `each`. Check the 知识库 confirmation.
3. Open the sentence, ask “each 是什么意思？” and expand 右边的选项. Check the reply, the save action and `b. a fruit`.
4. Start voice, check that the socket URL carries the reading ID and wait for 我在听，你说吧。 End voice.
5. At 390 × 844 enter 第1题 and retry without picking a new file. Verify the keyword and page width.
6. In 知识库 change the word from 还不认识 to 已学会. Reload to confirm persistence.
7. Generate practice. Check the English focus `each · 每一个`, six printable questions and the phrase `Each child`.

## Gotchas

- Start fresh. Reusing an already learned word preserves its status.
- The socket test verifies session startup. The route tests check that the voice provider receives the text, choices and teaching notes. No live voice or paid video runs here.
- The optional HappyWan clip is five seconds at 480P. Creation and polling have separate mocked route tests. See `docs/video-demonstrations.md`.
- The private worksheet eval runs separately. Keep family photos out of browser fixtures.
