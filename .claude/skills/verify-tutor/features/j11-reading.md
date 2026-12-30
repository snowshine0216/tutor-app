# J11 拍照读题 and the family knowledge notebook

The photo step checks that the lesson reports figures off by default.

The child opens a photo without starting a chat. Every complete question on the photo is read (D67); she goes question by question with 下一题. The inaccurate keywords section is removed. 读原文 and 语音追问 are highlighted, with an auto-mode toggle (auto-enabling 语音追问 after reading a question and auto-advancing on "yes") and an on-page video explanation toggle. The child can save a question to 学习情况 using 记为待复习题.

Typed follow-up, 语音追问 and 自动模式 require `TUTOR_FOLLOWUP_ENABLED=1`. The QA servers for J11 start with it on.

## Sub-features

- `j11-photo-resilience` shows progress as soon as she picks a photo and a timing hint after 15 seconds. A partial page shows `题目列表` with the usable questions and the unreadable label marked `没读清楚`, plus the banner asking for a closer photo; tapping row 1 opens the question. The browser journey captures `1 slow-full-page` and `2 partial-page`.
- `j11-notes-only` shows study notes one by one with 读原文 / 听讲解, 上一步 / 下一个知识点, and a friendly end line saying this page has only key points, with no question card, answer box, 下一题, or 0 / 0 text. The browser journey captures `1 notes-only-first` and `2 notes-only-nav`.

- `j11-full-passage` checks all of Q10 including its opening, spoken “blank” and options. Keep the printed underscores on screen.
- `j11-worksheet-6q` reads all knowledge boxes and all 6 numbered questions of a printed worksheet (regression look-alike `s18-printed-practice-6q`).
- `j11-progressive-math` starts with the printed English and 读题目和选项. The Chinese translation is not on the screen. Meaning and confusion do not unlock hints.
- `j11-concise-explain` keeps explanations interactive and concise (at most 2 short sentences per turn, checking understanding before moving on).
- `j11-first-answer` checks that different typed and spoken answers use the same acknowledgment and leave 学习情况 unchanged at 1280 and 390 px.
- `j11-pending` shows reading progress and prevents duplicate requests on desktop and phone.

See the [reading eval guide](../reading-eval.md) for model and voice evidence beyond the scripted journey.

- `j11-photo` starts reading as soon as a photo is picked. 重新识别 reuses it; a matching question number in 想看哪一题 opens that question directly (even with 知识点). Otherwise a page with 2+ rows opens `题目列表` first. Unclear snapshots and server connection failures show evident warning banners.
- `j11-questions` (D67) shows 第 k / N 题 with the question and every option open. A tap that opens a question reads it and all its options aloud (English in English); highlighted 读原文 / 读题目和选项 reads them again. 下一题 is on every step of a question that has a next one. Each sub-question (1)(2)(3) is its own question (D71): the card adds the paper's number ("第 2 / 2 题 · 纸上第 2(1) 题"), and 想看哪一题 accepts "2(2)".
- `j11-points` (F4, R61) teaches the page's knowledge boxes (知识点总结, 解题方法提示) first, like a teacher: each box as printed, its explanation, highlighted 读原文 / 听讲解, then 学会了，看题目. On multi-row pages `题目列表` appears under the knowledge box instead of the first question's card. Math skips these boxes until she asks for a method.
- `j11-meaning` opens 帮我读懂 from the question. The whole meaning stays hidden until the talk is done.
- `j11-follow-up` lets her type or speak an answer, ask “这个答案对吗”, or say or type 下一题. The tutor asks her to write her answer on paper, defers checking until the page is done, and keeps word, pronunciation, meaning and method help. The six steps run at 1280 and 390 px.
- `j11-auto-mode` persists 自动模式 and starts listening after a question is read. When there is another question, an answer gets a next-question invitation and 好 advances once.
- `j11-figure-race` (R196, T107 review #7; behind `FIGURES_ENABLED`, off by default, so this case runs on a private server with the flag explicitly on): with 自动模式 on and a diagram question whose crop is still uploading, the page reads the question but does not open the voice socket or mic; once the crop settles (staged, 先不放配图 or failed with 重试) it listens exactly once, still only for the question on screen. Journey: `J11 figure-race` (steps 1 no-mic-while-crop-uploads, 2 mic-once-after-crop-settles).
- `j11-audio-owner` makes manual Read stop any live or connecting voice chat without auto-reopening it afterward, and retires pending audio locks immediately when replacing photo A with photo B on the same mounted page (desktop, tablet, and 390 px phone).
- `j11-next-read-listen` (R183, `reading.next.listen`): with 自动模式 on, 下一题 then the first 读题目和选项 on the new question reads it and starts listening once on that question, whether the chat was idle (the page reads, then listens) or already live (the tap stops the voice tutor, retires the old mic, reads, then reopens one socket and mic), and also when tapped while the socket is still connecting or after the automatic narration finished; only 下一题 to a different question arms it, so 学会了，看题目 then Read during a live chat on a single-question page stops it and never reopens (`J11 next-read-same-question`). A spoken answer is acknowledged once for the new question and nothing is written to the previous one. Another move, a child turn, ending the voice, auto-off or a new photo spends the intent; option, meaning and hint reads never claim it. Journey: `J11 next-read-listen` (steps 1 idle-next-then-read, 2 live-next-then-read, 3 connecting-handoff, 4 read-after-narration, 5 spoken-answer-on-q2; every mic track generation is retired before the new playback and at most one is ever live).
- `j11-review-receipt` (R184, `reading.receipt.source`) shows **已手动加入学习情况** after a confirmed 记为待复习题. The receipt stays with that question through navigation. Failed saves show 没能记下来 and can be retried. Typed and spoken follow-ups leave attempts unchanged.
- `j11-turn-actions` verifies polite next confirmation and reread through the real voice route on desktop and phone, counts actual speaker-bound audio starts, compares complete saved-attempt rows (including repeat counts), and checks that a help invitation replaces an earlier next-question invitation.
- `j11-english-fills` acknowledges answers to English filling exercises and offers requested word meanings in context.
- `J11 letter-blank` speaks the same acknowledgment for different letters and leaves attempts unchanged.
- `j11-voice-question` (D70) 语音追问 opens at the question on screen (`&q=n`, plus `&auto=1` in auto mode). 下一题 while the chat is live hands the next question to the voice tutor (`say`, numbers spelled) instead of the page's speech. Unheard speech, ASR failures, stalls and disconnects show evident alert banners (R71, R75).
- `j11-notebook` saves a word as 还不认识, persists 已学会 after reload and passes the topic to practice.
- `j11-teaching-context` (T128) Photo reading, live-chat opening, new photos and question switches carry no saved notes and make no pick call. Typed follow-ups that explain one question and the `get_method` voice tool get at most two notes chosen for that question (cut at 1,500 / 300 chars in voice), picked once per lesson or chat with a 4 s limit. Journey: `J11 reading-notes` (steps 1 photo-no-note, 2 how-gets-note, including the note’s matching lesson question number in 调用记录).
- `j11-video` An on-page `开启视频讲解` toggle (synced with `/api/settings`) enables the 5-second demonstration button and `make_video` voice tool in 拍照读题; off by default (B2).

## How to get to it (user POV)

Open 拍照读题 → 从相册选. Learn each 知识点 with highlighted 读原文 and tap 学会了，看题目: question 1 is read with its options. Optionally enable 自动模式 or 开启视频讲解. Tap 帮我读懂, type a question or use highlighted 语音追问 (which disables itself while active), and ask for the help you need. Tap 下一题 (or say yes in auto mode) for the next question. For review, open 家长 → 知识库, find the word and choose 已学会 or 生成练习单.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J11 '` with the synthetic seed and injected mic. See `qa/e2e/journeys/j11-reading.spec.ts`.

1. Pick `sheet-7.png` (two questions). Check 先学知识点, highlighted 读原文, tap 学会了，看题目, verify 第 1 / 2 题, open options, no 看关键词 button, and test toggling 开启视频讲解 on and back off.
2. Tap 帮我读懂, ask “each 是什么意思？”. Check the reply, that the question stays out of 错题库 until saved, save `each` as 生词, click `记为待复习题` and check `已手动加入学习情况` while verifying the question never appears in `/api/knowledge`.
3. Tap 下一题: 第 2 / 2 题 · 纸上第 2(1) 题, only question 2 on screen, type "cat 对吗？" and check the invitation to finish the page first.
4. Enable 自动模式, check highlighted 语音追问, start voice on question 2 (verifying `&q=2&auto=1` and disabled 语音追问 button while active), then end voice and turn off 自动模式.
5. At 390 × 844 enter 第2题 and retry without picking a new file (question 2 opens directly). Start voice, tap 下一题, end voice, tap 帮我读懂, and verify no horizontal scroll.
6. In 知识库 change `each` from 还不认识 to 已学会. Reload to confirm persistence.
7. Generate practice for `each`. Check six printable questions and the phrase `Each child`.

## Gotchas

- Start fresh. Reusing an already learned word preserves its status.
- The socket test verifies session startup and auto-mode query param. Route and relay tests cover answer acknowledgment, auto-advance, `make_video` and ASR failures.
- The optional HappyWan clip is five seconds at 480P. Creation and polling have separate mocked route tests. See `docs/video-demonstrations.md`.
- The private worksheet eval runs separately. Keep family photos out of browser fixtures.

Read buttons show 正在准备朗读… while audio is loading. Other read buttons wait with 请稍等… and a spinner. Typed questions show 正在处理，请稍等… and cannot be sent twice. Failed connections and unclear photos render evident `.alert-banner` warnings.

### Answer, answer check and navigation

At 1280 and 390 px, open the page at question two with the follow-up switch on. Type an answer, “这个答案对吗”, then 下一题. Reopen question two and do the same by voice. Verify the acknowledgment, the answer-check deferral, the next question, and unchanged attempts. The browser captures six numbered steps per viewport.

### Action and audio regressions

The J11 F3/F4 action journeys upload the synthetic s19 worksheet through the real photo route and select question 4. Scripted final transcripts cover Orange → Yes, please; Repeat please before and after answering → Yes, next one; and Orange → before 是什么意思 → Yes → answer → next. Each controlled response starts exactly one speaker-bound Web Audio source. Navigation and reread preserve complete attempt rows; help clears the earlier invitation. Runs cover 1280 px and 390 px. The fake voice honors interruption; backend relay regressions separately exercise late provider events. This is not a measurement of physical speaker loudness or a live provider.
