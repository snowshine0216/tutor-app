# J11 拍照读题 and the family knowledge notebook

The photo step checks that the lesson reports figures off by default.

The child opens a photo without starting a chat. Every complete question on the photo is read (D67); she goes question by question with 下一题. The inaccurate keywords section is removed. 读原文 and 语音追问 are highlighted, with an auto-mode toggle (auto-enabling 语音追问 after reading a question and auto-advancing on "yes") and an on-page video explanation toggle. Help and wrong answers are auto-added to 学习情况 with a visible hint banner, date refresh and fail count.

## Sub-features

- `j11-full-passage` checks all of Q10 including its opening, spoken “blank” and options. Keep the printed underscores on screen.
- `j11-worksheet-6q` reads all knowledge boxes and all 6 numbered questions of a printed worksheet (regression look-alike `s18-printed-practice-6q`).
- `j11-progressive-math` starts with a Chinese translation. Meaning and confusion do not unlock hints. Each method request unlocks one new step.
- `j11-concise-explain` keeps explanations interactive and concise (at most 2 short sentences per turn, checking understanding before moving on).
- `j11-first-answer` keeps the first answer and the available key in 错题库 (`学习情况` / `/api/attempts`, never `/api/knowledge`) across typed answers, voice `check_answer`, direct spoken wrong answers even without tool calls, and explicit `记为待复习题` button clicks (which always ensure `is_right = 0`), refreshes the date and increments `fail_count` when the same wrong question recurs in a later session, and shows an on-screen auto-added hint.
- `j11-pending` shows reading progress and prevents duplicate requests on desktop and phone.

See the [reading eval guide](../reading-eval.md) for model and voice evidence beyond the scripted journey.

- `j11-photo` starts reading as soon as a photo is picked. 重新识别 reuses it; a question number in 想看哪一题 puts that question first. Unclear snapshots and server connection failures show evident warning banners.
- `j11-questions` (D67) shows 第 k / N 题 with the question and every option open. A tap that opens a question reads it and all its options aloud (English in English); highlighted 读原文 / 读题目和选项 reads them again. 下一题 is on every step of a question that has a next one. Each sub-question (1)(2)(3) is its own question (D71): the card adds the paper's number ("第 2 / 2 题 · 纸上第 2(1) 题"), and 想看哪一题 accepts "2(2)".
- `j11-points` (F4, R61) teaches the page's knowledge boxes (知识点总结, 解题方法提示) first, like a teacher: each box as printed, its explanation, highlighted 读原文 / 听讲解, then 学会了，看题目. Math skips these boxes until she asks for a method.
- `j11-meaning` goes straight from the question to 整句的意思 (no inaccurate 关键词 section).
- `j11-follow-up` offers typed questions and a highlighted 语音追问 session (disabled automatically while active) tied to this reading, about the question on screen. Direct bare option answers (e.g. "Yes, I am" without "对吗") and explicit checks are judged by code (`check_answer` plus server-side silent-model fallback) and explained interactively in at most 2 short sentences.
- `j11-auto-mode` persists an on-page toggle (`自动模式`) that auto-starts 语音追问 after reading a question and advances to the next question on final "yes" to either completion prompt (even when auto-start is off); a fresh Read starts listening once after playback even on a single question, and final questions never invite another.
- `j11-figure-race` (R196, T107 review #7; behind `FIGURES_ENABLED`, off by default, so this case runs on a private server with the flag explicitly on): with 自动模式 on and a diagram question whose crop is still uploading, the page reads the question but does not open the voice socket or mic; once the crop settles (staged, 先不放配图 or failed with 重试) it listens exactly once, still only for the question on screen. A voice or typed answer saved while the crop uploads is recorded as missing and is linked to the crop the moment that exact question's upload completes (server side; the browser link is not asserted). Journey: `J11 figure-race` (steps 1 no-mic-while-crop-uploads, 2 mic-once-after-crop-settles).
- `j11-audio-owner` makes manual Read stop any live or connecting voice chat without auto-reopening it afterward, and retires pending audio locks immediately when replacing photo A with photo B on the same mounted page (desktop, tablet, and 390 px phone).
- `j11-next-read-listen` (R183, `reading.next.listen`): with 自动模式 on, 下一题 then the first 读题目和选项 on the new question reads it and starts listening once on that question, whether the chat was idle (the page reads, then listens) or already live (the tap stops the voice tutor, retires the old mic, reads, then reopens one socket and mic), and also when tapped while the socket is still connecting or after the automatic narration finished; only 下一题 to a different question arms it, so 学会了，看题目 then Read during a live chat stops it and never reopens (`J11 next-read-same-question`). A spoken answer is acknowledged once for the new question and nothing is written to the previous one. Another move, a child turn, ending the voice, auto-off or a new photo spends the intent; option, meaning and hint reads never claim it. Journey: `J11 next-read-listen` (steps 1 idle-next-then-read, 2 live-next-then-read, 3 connecting-handoff, 4 read-after-narration, 5 spoken-answer-on-q2; every mic track generation is retired before the new playback and at most one is ever live).
- `j11-review-receipt` (R184, `reading.receipt.source`): one live region beside 记为待复习题 says who saved the question: **已手动加入学习情况** after the button, **已自动加入学习情况** after an automatic help or wrong save (a separate `（第 N 次）` count follows). A correct answer clears the automatic notice. The receipt comes only from a confirmed `/api/read/review` response for this lesson and question; a failed, expired, `409 not_recorded`, receipt-less or mismatched response shows 没能记下来 and can be retried. The receipt is kept per question, so 上一步 → 下一题 still says 手动, a late help request never overwrites it, and 生成练习单 stays after a manual save. `J11 manual-review-receipt` covers every route and checks one attempt, no extra failure count and no vocabulary write.
- `j11-turn-actions` verifies polite next confirmation and reread through the real voice route on desktop and phone, counts actual speaker-bound audio starts, compares complete saved-attempt rows (including repeat counts), and checks that a help invitation replaces an earlier next-question invitation.
- `j11-english-fills` validates constrained English fill-ins (polite dialogue, auxiliary, missing letters, passage words) while preserving R76 Chinese/ambiguous/multi-blank safeguards, explains explicit word-meaning requests (`before 是什么意思`) in context first, shows the server-confirmed save receipt beside controls and lower review area, and never implies success when a review save fails.
- In a missing-letter blank, no wrong mark is saved without her clear yes. A wrong letter, a word that fits the print with another letter, or a letter name heard as a word ("you" for u, "bee" for b, "oh" for o) is asked back as `The blank is the letter "O". Right?` (and `The blanks are the letters "P, P". Right?` for several missing letters). She may also use English or Chinese answer formats (`the blank is A`, `空格里填 A`, `the second blank is U`, `第二个空填 U`, `第二个是 U`), and `black`/`plank` count as `blank`. Saying no replies `Okay. Which letter goes in the blank?` (`Okay. What is the first missing letter?` for several) and saves nothing. Saying the same wrong letter again is not a yes: it is asked once more, then the tutor asks which letter is missing with nothing saved. Only a clear yes word confirms the open letter; a right letter or right answer (including repeated right forms) is praised at once, and photo reading stores mistakes only so a right first answer leaves no row in `/api/attempts`. Same-sounding words ("sea" for see) still ask which letter is missing. Unclear replies step through `Tell me like this: the blank is Z. ...`, then `可以这样说：空格里填 Z。...`, then `没关系，我们先做下一题，好吗？` (last question: `没关系，我们先做到这里，好吗？`; yes moves on or stops with nothing saved, no restarts at step 1, Q replaces Z if Z is in the answer). On a longer blank she can answer one letter at a time (`What is the first missing letter?`, `And the second one?`), place a letter by position (`the second blank is U`), or answer with a single letter name ("you", "pea") while one letter is asked. A typed letter, plain fitting word or statement (`the blank is O`, `the letter is O`) is marked at once; a typed question in the answer format (`the blank is O?`) and typed spoken letter names other than the right one are left ungraded. In a mixed Chinese and English reply only the English counts, and only agreeing Chinese lets it confirm a letter. While a letter question is open, a correction ("no, P") asks about the new letter, navigation words (next, go next, 继续, go on) move on without saving, and an unspaced `a` or `I` followed by three or more underscores counts as a letter blank when the key is a single letter or starts with that printed letter (`a____ apple`). Journey: `J11 letter-blank` (steps 1 ask-wrong-letter, 2 refuse-letter, 3 answer-right with empty English `/api/attempts`, 4 confirm-wrong-letter control saving one wrong row for `o`, 5 offer-after-three-unclear saving nothing). Also proved by the `letter-confirm`, `letter-steps`, `blank-format` and voice route tests.
- `j11-voice-question` (D70) 语音追问 opens at the question on screen (`&q=n`, plus `&auto=1` in auto mode). 下一题 while the chat is live hands the next question to the voice tutor (`say`, numbers spelled) instead of the page's speech. Unheard speech, ASR failures, stalls and disconnects show evident alert banners (R71, R75).
- `j11-notebook` saves a word as 还不认识, persists 已学会 after reload and passes the topic to practice.
- `j11-teaching-context` The tutor consults the learning records before explaining. Route tests check the teaching notes in the model context.
- `j11-video` An on-page `开启视频讲解` toggle (synced with `/api/settings`) enables the 5-second demonstration button and `make_video` voice tool in 拍照读题; off by default (B2).

## How to get to it (user POV)

Open 拍照读题 → 从相册选. Learn each 知识点 with highlighted 读原文 and tap 学会了，看题目: question 1 is read with its options. Optionally enable 自动模式 or 开启视频讲解. Tap 看整句意思, type a question or use highlighted 语音追问 (which disables itself while active), and see the auto-added mistake hint on help or wrong answers. Tap 下一题 (or say yes in auto mode) for the next question. For review, open 家长 → 知识库, find the word and choose 已学会 or 生成练习单.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J11 '` with the synthetic seed and injected mic. See `qa/e2e/journeys/j11-reading.spec.ts`.

1. Pick `sheet-7.png` (two questions). Check 先学知识点, highlighted 读原文, tap 学会了，看题目, verify 第 1 / 2 题, open options, no 看关键词 button, and test toggling 开启视频讲解 on and back off.
2. Tap 看整句意思, ask “each 是什么意思？”. Check the reply, the 已自动加入学习情况 receipt beside 记为待复习题, the 错题库 (`/api/attempts?result=wrong`) record, save `each` as 生词, click `记为待复习题` and check `已手动加入学习情况` while verifying the question never appears in `/api/knowledge`.
3. Tap 下一题: 第 2 / 2 题 · 纸上第 2(1) 题, only question 2 on screen, type "cat 对吗？" and check the code-checked reply.
4. Enable 自动模式, check highlighted 语音追问, start voice on question 2 (verifying `&q=2&auto=1` and disabled 语音追问 button while active), then end voice and turn off 自动模式.
5. At 390 × 844 enter 第2题 and retry without picking a new file. Start voice, tap 下一题, end voice, tap 看整句意思, and verify no horizontal scroll.
6. In 知识库 change `each` from 还不认识 to 已学会. Reload to confirm persistence.
7. Generate practice for `each`. Check six printable questions and the phrase `Each child`.

## Gotchas

- Start fresh. Reusing an already learned word preserves its status.
- The socket test verifies session startup and auto-mode query param. Route and relay tests cover direct bare-answer fallback, auto-advance, `make_video`, ASR failures, and mistake date refresh + `fail_count`.
- The optional HappyWan clip is five seconds at 480P. Creation and polling have separate mocked route tests. See `docs/video-demonstrations.md`.
- The private worksheet eval runs separately. Keep family photos out of browser fixtures.

Read buttons show 正在准备朗读… while audio is loading. Other read buttons wait with 请稍等… and a spinner. Typed questions show 正在处理，请稍等… and cannot be sent twice. Failed connections and unclear photos render evident `.alert-banner` warnings.

### First-answer persistence (B11–B12)

`J11 B12 photo and direct voice preserve first misses in the dashboard on desktop and phone` submits apple then cat to the same photo question. A new recognition repeats those answers through scripted final voice transcripts without a tool call. Desktop (1280 px) and phone (390 px) both show one dashboard row retaining apple, with exactly one additional failure per recognition. The question is absent from the knowledge store.

The persistence boundary uses a pure typed reading decision and a transactional session alias. Synthetic SQLite tests reopen the file, replay the same occurrence, upgrade schema 7, and verify rollback and foreign-key cleanup. Correct answers after help retain the existing historical behavior; an explicit review click restores the row to the mistake list. Paid provider behavior remains untested by these offline scenarios.

### Action and audio regressions

The J11 F3/F4 action journeys upload the synthetic s19 worksheet through the real photo route and select question 4. Scripted final transcripts cover Orange → Yes, please; Repeat please before and after answering → Yes, next one; and Orange → before 是什么意思 → Yes → retry → next. Each controlled response starts exactly one speaker-bound Web Audio source. Navigation and reread preserve complete attempt rows; help saves once and accepting its retry invitation keeps the same question. Runs cover 1280 px and 390 px. The fake voice honors interruption; backend relay regressions separately exercise late provider events. This is not a measurement of physical speaker loudness or a live provider.

## Known gaps

- `check_answer("no")` while letters are being collected clears them.
- An unclear `check_answer` after all letters were given can cost one more question.
- `"oh"` after a finished single-letter question can open it again, as on main.
