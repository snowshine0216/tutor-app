# Changelog

All notable changes to 喵老师 (family homework tutor). Dates are local (Asia/Shanghai).

## [Unreleased]

### Added
- 调用记录 now stores each model call's ordered HTTP attempt timings (through body completion, plus optional `headersMs`), outcomes and provider host in `usage.meta` JSON (no migration) and shows retried or failed attempts in short Chinese on the call detail view (T142).
- 答题记录 shows each homework row's whole worksheet photo with zoom, full-size scroll, retry on load failure, and `配图` add/replace/remove controls in `编辑` (carried over on re-checks and kept apart from `trace/`, T127).
- VPS install files, systemd units and the parent SOP for Tutor and Phoenix. A merge to `main` now goes live, so only the parent merges.

### Fixed
- Multi-topic English worksheets no longer reject individual batches for missing a requested task type, count blanks in dialogues/readings and narrative stories with quoted speech toward their full task types, and still enforce every requested type across the whole sheet (T144).
- The worksheet replay in `npm run verify` now includes the two production runs that lost the sheet, `/api/practice` has a two-topic regression test, and the worksheet eval counts every form a question has (T144).
- Study-notes-only worksheet pages (no questions) now work cleanly in 拍照读题, 聊一聊 and 检查 without retrying or failing, preserve full-page notes up to 1,500 / 500 characters, teach English notes in English first, and save no attempts (T143).
- Worksheet photos keep readable questions through damaged matching rows and slow retries, and explain which questions need a closer photo. Rejected model replies appear as failed with their measured usage and cost (T141).
- Photo reading and live voice no longer inject 20 saved notes up front; explaining a question (typed follow-up, non-math wrong `check_answer`, wrong practice `record_attempt`, or `get_method`) fetches only that question's notes (at most two, 4 s limit, deleted `teachingContext`).
- 拍照读题 and 聊一聊 keep readable worksheet questions and identify the ones that need a closer photo. Both show progress immediately, give a timing hint after 15 seconds, and distinguish recognition, provider and timeout failures.
- `POST /api/practice` streams keep-alive whitespace every 15 s once generation passes 15 s so Cloudflare Tunnel does not drop long worksheets, returning late errors as `failedStatus` for the client to throw as `ApiError` (R343).
- Restore refuses a missing, empty or wrong-table backup before the service stops, writes the replacement before moving the live database, and keeps the live file if the copy fails.
- Automatic rollback that cannot restore the backup starts the old release on the database as it is. Recovery stops the app before moving `current`. A second rollback onto the blocked release is refused.
- A hard kill during git fetch no longer blocks later deploys. A truncated `state.json` is kept aside, rebuilt from `current`, and deploys pause.
- A failed restore retries while phase is `rolling-back`, even if `current` already names the live release. A healthy switch is never rolled back. An empty `state.json` pauses deploys. Restore-cli starts the app again if a restore fails after the stop.
- A completed database restore lets newer releases deploy even if the previous release stays unhealthy. Interrupted switches count once, and a failed first install leaves its candidate stopped.
- Git fetch failures include Git's diagnostic. A refused Tutor restore releases the deploy lock.
- The VPS SOP's database copy and restore blocks stop on a failed step and leave the operator's shell open. Tutor resumes only after a successful restore and any temporary-copy cleanup.
- Manual rollback requires an idle phase and an existing database. A paused Tutor can restore an older backup during `rolling-back` and keep its failure counts. Restore accepts the exact service names and their configured database paths.
- The VPS SOP separates SSH logins from commands to run on the server. Server updates stop at the first failure, and SSH commands with no input leave later pasted lines available to the Mac shell.
- Tutor startup and idle deploys require a database once history has been initialized. Restore and backup protect their staging writes from planted links, and preflight starts with a clean folder.
- The VPS SOP calls out the base-domain placeholder. The installer reports domain mismatches, refuses incomplete secrets, and publishes new secrets from private temporary files.
- The public Tutor host accepts only its exact HTTPS Origin when one is supplied. Deployer health checks time out while reading the response body as well as waiting for headers.
- Removed the generated Vitest report and ignored the local report directory.

## [0.6.12] - 2026-12-19

### Fixed
- Automatic conversation starts after a fresh question finishes reading, including a single question after reload. Manual interruptions still stop the microphone.
- Photo reading checks the visible question numbers against the transcribed passages and retries detected mismatches.
- English grading accepts supported dialogue replies, completed sentences and required lists. A correct first answer after help clears its mistake receipt and preserves earlier genuine misses.
- Multi-topic English worksheets keep safe vocabulary and notes in Key Points while filtering answers from the final worksheet.

### Verification
- Added synthetic photo replays, property and model tests, targeted mutation checks and browser coverage for reading, history, worksheet preview and printed PDFs.

## [0.6.11] - 2026-12-17

### Fixed
- English worksheet generation now strictly enforces **no Chinese** across questions, choices, answers, hints, intro sections, and printed A4 sheet chrome (headers, sections, footer, answer key, R94).
- Removed the hardcoded 3-choices-only rule for English and gave parent custom requirements explicit override precedence in `practicePrompt`, enabling open-ended (`choices: []`) questions alongside multiple-choice questions and genuine variety across fill-in-the-blank, dialogue, reading comprehension, and spelling.
- Coordinated task-type and open-ended quotas across multi-topic batches in `makeWorksheet` with whole-sheet compliance repair and template-repetition checks across emojis and missing-letter blanks.
- Stripped per-question knowledge-concept subtitles (`topic` and `qSub`) from both interactive practice and printable worksheets for **all subjects**, and stripped leaking vocabulary-list suffixes from intro headings.

### Verification
- Enhanced practice and worksheet evals (`no-chinese`, `diversity`, `requirement-options`, `requirement-types`), added committed custom-prompt case `english-custom-diverse-8`, verified live with `deepseek-flash` (¥0.2382, 5/5 clean on replay), and added J16 English custom-prompt A4 PDF E2E tests and ledger row `R94`.

See the [family upgrade and rollback guide](docs/qa/release-0.6.11.md).

## [0.6.10] - 2026-12-17

### Fixed
- Every incorrect question is now guaranteed to save strictly to 错题库 (`/api/attempts`, `is_right = 0`, visible on `/parent/dashboard`) and never to 知识库 (`/api/knowledge`, R93):
  - 拍照读题 voice (`onFinal`) records direct spoken wrong answers even when Doubao responds verbally without calling `check_answer`.
  - Clicking `记为待复习题` always ensures `is_right = 0` (even after a corrected answer with help) and surfaces the refreshed `错题本 · 第 N 次` count.
  - 练一练 saves wrong 1st-try answers immediately (preserving the actual wrong 1st answer) without creating duplicates on try 2.

### Verification
- Enhanced `.claude/skills/verify-tutor/SKILL.md`, feature map (`J3`, `J11`, `qa/feature-map.yaml`), and ledger (`R93`) with explicit 错题库 vs 知识库 routing checks; verified end-to-end with `npm run verify` and `prove.sh`.

See the [family upgrade and rollback guide](docs/qa/release-0.6.10.md).

## [0.6.9] - 2026-12-17

### Fixed
- 拍照读题 reads all knowledge boxes and all numbered questions on dense 6-question printed worksheets (restored configured effort, removed inaccurate keywords generation, raised photo upload resolution to 2048px, R88).
- Direct bare-option answers in 拍照读题 (e.g. "Yes, I am" without "对吗") are now always checked and answered via updated prompts, live focus sync (`session.update`), and a server-side silent-model fallback (R89).
- Explanations stay concise and interactive: at most 2 short sentences per turn, teaching one point at a time and checking understanding (`"Do you understand?"` / `"明白了吗？"`) before moving on (R90).
- Talking-mode ASR failures (`conversation.item.input_audio_transcription.failed`), unclear snapshots, and server connection errors now render evident high-contrast alert banners across 拍照读题 and 聊一聊 (R92).

### Added
- Removed the inaccurate 关键词 section from 拍照读题, highlighted 读原文 and 语音追问 (disabled automatically while talking), and added a persisted 自动模式 toggle that auto-starts 语音追问 after reading a question and auto-advances to the next question on "yes".
- Added an on-page 开启视频讲解 toggle in 拍照读题 (synced with 设置) and enabled the `make_video` voice tool inside 拍照读题 voice sessions.
- Auto-added mistakes in 拍照读题 with an evident on-screen hint banner; repeat misses refresh the date and increment `fail_count` (`attempt_stats`), displayed as `错 N 次` on 学习情况 (R91).
- Reusable saved custom worksheet prompt library (`/api/prompts`) shared across 学习情况 (`/parent/dashboard`) and 知识库 (`/parent/knowledge`).

### Verification
- Added synthetic 6-question worksheet `s18-printed-practice-6q` and concise ≤2-sentence explanation checks to the reading eval (scripted + live Qwen pass, ¥0.0206).
- Updated J11, J12, feature map (`qa/feature-map.yaml`), and corrections ledger (R88–R92).

See the [family upgrade and rollback guide](docs/qa/release-0.6.9.md).

## [0.6.8] - 2026-12-16

### Fixed
- 学习情况 opens the 知识库 worksheet settings for up to 50 selected mistakes in one subject.
- 各知识点正确率 follows confirmed topic links. A question counts once per linked topic and once overall.

### Verification
- J12 checks automatic accuracy updates, phone settings and an 11-question desktop worksheet.

## [0.6.7] - 2026-12-16

### Fixed
- 拍照读题 saves requests for help and missed answers in 学习情况. Corrections preserve the first answer. Saved words stay in 知识库.
- 拍照读题 and 聊一聊 keep multiline passages together and say “blank” for English answer lines.
- English math starts with the Chinese translation. Asking how to solve unlocks one hint at a time.
- Reading and voice controls show progress, block duplicate requests and warn about connection problems or unclear speech.
  A silent guided response retries once. Canceled replies no longer leave partial captions.

### Verification
- Added reading evaluations for both photo paths and six-turn text and voice checks.

See the [family upgrade and rollback guide](docs/qa/release-0.6.7.md).

## [0.6.6] - 2026-12-15

### Fixed
- In 拍照读题 each sub-question (1)(2)(3) is its own question, so 下一题 stops at 2(2); the card shows the paper's number
  ("纸上第 2(1) 题") and the voice says "第 2 题第 2 小题". Only a choose-one answer or calculator maths is marked: a fill-in,
  a 连线 or a several-part question is explained but never called right or wrong, so a teacher-right 太阳 is never marked
  wrong against the model's 时间 (R76).

See the [family upgrade and rollback guide](docs/qa/release-0.6.6.md).

## [0.6.5] - 2026-12-15

### Fixed
- 学习情况 saves each sub-question of a numbered question on its own. 语文 2(1)–2(3) used to be one record, so 2(2)'s wrong
  第五笔 showed under 2(1)'s "我" stem (R72). Word problems (算式 + 答) still count as one.
- 拍照读题 reads every complete question on the photo, not only the first. 下一题 is on screen whenever there is a next one, and
  想看哪一题 puts a chosen question first (R74).
- Opening a question reads it and every option aloud, English in English. The options are shown open (R74).
- Asked "is grandfather right?", the tutor checks her answer by code and explains it, by text or by voice. Right: why it fits.
  Wrong: why hers does not, why the right one does, then every option. English questions are explained in simple English,
  and in Chinese once she says she does not understand (R73). Questions she asks ("what does uncle mean?") are never judged.
- A silent 语音追问 now shows "喵老师没听到，再说一次好吗？" while it reconnects, like 聊一聊 (R75). The voice session starts
  at the question on screen, and 下一题 during a voice chat is read by the voice tutor so two voices never overlap.
See the [family upgrade and rollback guide](docs/qa/release-0.6.5.md).

## [0.6.4] - 2026-12-14

### Fixed
- A 聊一聊 that goes silent after her line no longer stays silent. If nothing comes for 8 s after she speaks, the page says
  "喵老师没听到，再说一次好吗？" and reconnects by itself, keeping the mic and the photo on screen. The new conversation is
  about the same photo, and the sheet still counts once in 学习情况.

### Added
- The family server's terminal logs each voice session: start, Doubao log id, reconnects, errors and end. Only ids and codes
  are logged, never what she or the tutor said.

See the [family upgrade and rollback guide](docs/qa/release-0.6.4.md).

## [0.6.3] - 2026-12-14

### Fixed
- Asked to read a question or what it is about, 聊一聊 and 拍照读题 only read it: maths written in English is read in English,
  then its meaning is said in Chinese in a sentence or two; an English question is read with all its options in English, with no
  explanation. Methods and tips come only when she asks how to do it. The 知识点 boxes are still taught first.
- Numbers inside English text are spoken in English ("8 cards" is "eight cards", not 八 cards).

See the [family upgrade and rollback guide](docs/qa/release-0.6.3.md).

## [0.6.2] - 2026-12-14

### Fixed
- A tick on one printed choice (读生字选一选, 叔叔(sū shū)) is read as that choice and checked against that one choice, not the
  word's whole pinyin. A reading that names several choices is confirmed first, never marked ✗.
- Correcting two readings of one question (叔叔 and 奶奶) re-marks each against its own question; before, the second took the
  first one's answer key.
- A 连一连 with no letters on the right (背一背，连一连, top row to bottom row) is read and marked line by line instead of
  showing 连线看不清, and each line is counted once even when the model lists it twice.
- The 田字格 boxes of one blank (前面[是][东]) are one answer with its own key, so the keys no longer shift from box to box.

### Changed
- Three new synthetic grading sheets (a ticked choice, character boxes, an unlettered 连一连); the synthetic baselines were
  re-recorded live with Qwen and DeepSeek at low effort.

See the [family upgrade and rollback guide](docs/qa/release-0.6.2.md).

## [0.6.1] - 2026-12-13

### Fixed
- 聊一聊 and 拍照读题 teach the page's 知识点总结 / 解题方法提示 boxes first, then the questions.
- After a wrong answer to an options question, 聊一聊 explains why each other option does not fit, not only the right one.
- Each new photo in 聊一聊 starts a clean conversation about that photo, with its sheet (notes and options) on top.
- An option she says as her answer ("Take a photo.") is taken as her answer, not as a command to photograph homework.
- 识别测试 and the real-set eval no longer score a correct reading as wrong when the model lists a question's two blanks
  in the other order or writes 9,10,11 for 9 10 11.

### Changed
- HANDOFF states the CLAUDE.md merge rule (`npm run merge:safe` for low-risk PRs).
- Grading latency was measured on the family's Lab photos (Qwen off / low / medium); the grading effort stays low.

## [0.6.0] - 2026-12-13

### Added
- 设置 → 视频小演示 (off by default). When on, a priced 5-second demonstration can be made with a tap under
  检查作业 explanations, 练一练 hints and 拍照读题, or by asking in 聊一聊 (voice tool `make_video`).
- 聊一聊 reads a photo's 知识点总结, 解题方法提示 and each question's printed options verbatim (`read_sheet_text`).
- `npm run eval -- worksheets` checks the 知识库 and 学习情况 worksheet options: several topics, count,
  difficulty, requirements, sections and selected mistakes. Two new synthetic grading sheets: a bilingual
  blank answered 大小, and an English options sheet with knowledge boxes.

### Fixed
- A bilingual blank answered in the other language (大小 for size) is right in grading, confirming, regrading and voice.
- The voice tutor reads English questions and options in English first, asks before the next question instead of
  stopping, and after a wrong answer says why and what to watch, asks "Do you understand?", and only then uses Chinese.
- Worksheet examples no longer solve a printed question, and 常用方法 is used unless the parent turns it off.

See the [family upgrade and rollback guide](docs/qa/release-0.6.0.md).

## [0.5.0] - 2026-12-13

### Added
- 家长 → 知识库 supports long multiline entries, learning dates, 易错点, search and pagination.
- Select topics across pages to make one printable worksheet with 1–50 questions, difficulty, custom
  requirements and optional summaries, hints and examples.
- 家长 → 学习情况 supports editing answers and removing individual or selected records. Knowledge links
  show related mistakes, with parent control over suggested and automatic matches.

### Fixed
- Unanswered photos and requests for help no longer count as submitted answers.
- Renaming a knowledge record preserves its ID. Editing or removing homework keeps older copies hidden.

See the [family upgrade and rollback guide](docs/qa/release-0.5.0.md).

## [0.4.0] - 2026-12-13

### Added
- 拍照读题 introduces keywords before sentence meaning and supports follow-up questions by text or voice.
  Families can reuse the same photo, save vocabulary and keep teaching methods in 家长 → 知识库.
- 家长 → 学习情况 filters 移多补少 variants and makes printable practice from selected mistakes.
- Optional five-second 480P HappyWan demonstrations require a Beijing workspace and an explicit paid action.
- The generated [feature map](qa/feature-map.yaml) covers 13 browser journeys. The private worksheet
  evaluation keeps family photos outside Git.

### Fixed
- 检查作业 checks the requested expression, predecessor and place value against the example. Matching
  rows survive grading and 聊一聊 can retrieve the printed choices in their original order.
- Explanations pause between steps. Practice requests a new set if the six questions lack variety.
- The notebook migration preserves saved entries when upgrading again after a rollback.

## [0.3.0] - 2026-12-12

### Added
- A local verification command runs repository checks, type checks, tests, mutation testing, the web build
  and ten browser journeys. Each journey records steps, screenshots, a trace and a video on synthetic data.
- Grading and practice evaluations can replay recorded replies without provider calls. Grading comparisons
  report silent misreads, incorrect marks, skipped questions and failed calls against the saved baselines.
- A [verification playbook](docs/qa/playbook.md), [coding agent scorecard](docs/qa/scorecard.md)
  and [task evidence guide](qa/README.md) document how to reproduce the results.

### Changed
- Grading asks the model to skip incomplete questions. Arithmetic explanations now ask for steps through
  ten using 凑十法 or 破十法. Practice checks explicit equations against the displayed question and filters
  hints that give away an answer.
- Automated checks use temporary data and scripted providers. Paid scripts require separate authorization.
  External code reviews are suspended pending stronger filesystem isolation.

### Fixed
- In 识别测试, editing a word problem's answer leaves its formula intact. The comparison table aligns
  reordered steps, repeated numbers and recognition scores with the correct standard answers.
- Interrupting read-aloud no longer revokes an audio clip while it is still loading.

## [0.2.0] - 2026-12-10

### Added
- **语文 on 检查作业:** subject 语文 (also auto-detected) with Grade 1 skills; handwritten pinyin and characters are copied
  exactly (a missing tone is never added) and confirmed before any mark. Every 语文 item has **怎么写** (stroke-order
  animation, replay or one stroke at a time) and **怎么拼** (声母 + 韵母 → 音节, tone and 标调 rules, read aloud).
  Pinyin typed as `shu4` / `lv4` counts the same as `shù` / `lǜ`. 练一练 also makes 3-choice 语文 practice.
- **聊一聊 help questions:** "这题什么意思？" gets the meaning (no answer), "apple 怎么读？" a slow reading sound by sound,
  "树木的树怎么写？" the character on screen with its stroke order (new tool `show_writing`). A question she asks is never
  recorded as an answer — a code check refuses it even if the voice model tries.
- **Parent lists:** 学习情况 (答题记录, mistakes by default), 费用 · 调用明细 and 调用记录 show 20 rows per page with a total
  and filter by day range, subject / 用途, model, kind, result and skill; 学习情况's day range and subject also drive the
  numbers and the skill table. Filters stay in the address, so refresh and back keep them.

### Changed
- **Faster grading:** the photo call returns readings and marks only; explanations come from a separate, text-only
  call for the wrong / blank items while she confirms her readings (also in 聊一聊). Real photos: median ≈ 29 s → ≈ 17.5 s.
  Explanation calls show as 讲解错题 in 费用 and count toward the cost per worksheet.
- **Listen buttons** show 准备中… while the voice is prepared and 正在讲… while it plays, and ignore further taps.
- A corrected reading that matches the answer key is marked right without another model call.

## [0.1.0] - 2026-12-10

First version for the family: a web app on the Mac and on the iPad (Safari over Tailscale HTTPS).

### Added
- **检查作业 (Check):** photograph a worksheet (camera or photo library); the reading is confirmed before any mark;
  every arithmetic and >/</= answer is re-checked by the calculator; explanations and hints per mistake; blank
  answers shown as "not written yet" with the solution.
- **练一练 (Practice):** six questions from easy to hard for a skill or a recent mistake, checked instantly, with a
  printable A4 sheet (tip box, answer key on page 2).
- **聊一聊 (Talk):** real-time voice chat with the cat tutor (Doubao realtime voice), interruptible, with captions.
  The tutor can check homework by voice (photo → marked sheet on screen → spoken explanation), make practice and
  read the learner summary; it confirms her reading before saying an answer is wrong.
- **学习情况 (Dashboard):** attempts per skill, recent mistakes, what to review first.
- **家长 (Parent):** Settings (model and effort per slot, voice and speed, names, grading cache), Costs (¥ and $ per
  call, by model / purpose / day, budget warning off by default), Lab (both models side by side on one photo, with
  ground truth and accuracy), 调用记录 (every model call's prompt, photo, reply, tokens and cost).
- Read-aloud of the cat's lines with the Doubao voice.
- iPad access over `tailscale serve` (README, "Use on the iPad").

### Security
- API keys live only in the backend's `.env`; a missing key turns off only that provider and names the variable.
- The server listens on 127.0.0.1 and refuses any request whose Host or Origin is not this Mac or the tailnet.
- The child's photos, handwriting and the database stay in the git-ignored `backend/data/`.

### Fixed (found in the iPad run and the release review)
- iPad could not pick a photo from the library; 聊一聊 had no photo button until the tutor asked.
- Voice sessions could be left open (and billed) after a slow start or an error; a hidden page now ends the chat.
- Some model formulas the calculator could not evaluate kept the model's verdict; now they ask a grown-up ("?").
- Qwen 3.8 Flash costs are logged in CNY (¥0.8 in / ¥0.1 cached / ¥2.7 out per 1M tokens).

### Known
- Grading takes 20–35 s on real photos (target < 20 s).
- English lessons, interrupting and voice / speed changes were checked by the parent only (not visible in logs).
