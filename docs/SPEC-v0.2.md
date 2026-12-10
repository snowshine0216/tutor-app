# Spec: 喵老师 v0.2 — faster grading, help questions on 聊一聊, 语文, listen button, parent lists

Status: **Approved 2026-12-10 ("agree": Q1 hanzi-writer yes, Q2 ≈¥0.2 live spend yes, Q3 语文 practice yes, Q4 答题记录 replaces 最近错题 + filters drive KPIs).**
Base: `main` @ v0.1.0 (`docs/SPEC.md` D1–D26 still apply; this file adds D27–D34). Tech stack, commands, code style,
testing strategy and boundaries are unchanged from `docs/SPEC.md` §5–§10 unless noted here.

## 1. Objective

Five parent requests (2026-12-10), one checklist entry each:

| # | Request | What "done" means |
|---|---|---|
| R1 | Grading is faster | The marked items (✓/✗ readings) show much sooner; explanations arrive while she confirms her readings |
| R2 | 聊一聊 answers *help questions* | "这题什么意思？", "这个英语单词怎么读？", "树木的树怎么写？" get an explanation / pronunciation / writing guide, and are **never** recorded as wrong answers |
| R3 | 检查作业 supports 语文 | Subject 语文 on the Check page; marking of characters and pinyin; per item "怎么写" (stroke order) and "怎么拼" (pinyin breakdown) |
| R4 | Listen button UX | After a tap the button shows loading and ignores further taps until the line has finished |
| R5 | Parent lists | 学习情况, 调用记录 and 费用 lists are paginated and filterable (date range, type, model, …) |

Users: the child (7, Grade 1) for R1–R4; the parent for R5.

## 2. Measured baseline (live ledger, 2026-12-10, 19 real grading calls)

| Purpose | Model · effort | Avg | Min–max | Avg output tokens (of which reasoning) |
|---|---|---|---|---|
| grade | Qwen 3.8 Flash · low | **22.7 s** | 10.3–35.2 s | 1 793 (951; the 1 024 budget is usually used up) |
| lab | Qwen · off | 13.7 s | 9.0–18.5 s | 953 (0) |
| lab | DeepSeek · off | 2.7 s | 1.8–4.0 s | 588 (0) — but misread ">" as "<" once (D2) |

Output generation is ~80 tok/s, so time ≈ output tokens. Each item currently carries `explain_zh`, `explain_en`,
`hint_zh`, `hint_en` — **also for right answers and also English text for maths** — which is about half the visible
output. Input (3 000 tokens, photo at 1 600 px) is not the bottleneck.

## 3. Decisions (proposed)

| # | Decision | Why |
|---|---|---|
| D27 | **Two-step grading.** `/api/grade` asks only for readings and marks (no explanations, no hints): `n, part, question, student_answer, read_confidence, correct_answer, is_correct, check, skill, error_type`. A new `POST /api/explain` (practice slot model, text only, no photo) writes `explain_zh` (+ `explain_en` only for English items), `hint_zh` (+ `hint_en`) for the **wrong and blank** items, with the D19 explanation rules moved into its prompt. The Check page starts `/api/explain` as soon as the readings arrive (during the confirm step); an item whose reading she changes to a wrong one is explained when she taps 听讲解. Purpose `explain` in the ledger (child spend). Grading cache key changes automatically (prompt text is in the key). | Removes ~half of the output tokens from the slow vision call; the explanation call is text-only, smaller, runs in parallel with her confirming. Expected: grade ≈ 13–16 s at effort low (from 22.7 s), measured in T23. |
| D28 | **Voice path keeps explanations.** In a 聊一聊 homework check the relay starts the same explain call for wrong / blank items right after grading; `record_attempt` verdicts include `explain`/`hint` when ready, otherwise the voice model explains by itself (persona rules). | The voice flow confirms readings first (D26), which takes longer than the explain call. |
| D29 | **Help questions are not answers.** Persona gains three help modes: 讲题意 (say what the question asks, in her words, no answer, no verdict), 读音 (English word: say it slowly 2–3 times, then by sounds/syllables, Chinese help if she is stuck), 写法 (Chinese character: structure, radical, stroke order step by step, one 组词). A pure guard `isHelpQuestion(text)` (什么意思 / 怎么读 / 怎么写 / 怎么拼 / 为什么 / 是什么 / 吗？ / ? / what / how / mean / pronounce / spell …) makes `record_attempt` refuse such text with `{not_an_answer: true, next: …}` and save nothing. Tool descriptions repeat the rule. | R2: a question she asks must never land in 学习情况 as a mistake; the code guard catches it even when the voice model slips. |
| D30 | **New voice tool `show_writing(text, kind)`** (`kind` = `hanzi` or `word`, ≤ 4 characters / one word): the Talk page shows the character(s) with a stroke-order animation, or the English word in big letters with its syllables; result `{shown}` and a `next` (no pinyin lookup on the server — the voice model knows it) that tells the voice model to talk along with the screen. | "树木的树怎么写" is hard to follow by voice alone; LLM stroke-order descriptions are unreliable, so the animation (from a stroke dataset) is the truth. |
| D31 | **Subject 语文 (`chinese`)** across shared types, zod enums, skills, prompts, Check/Practice/Dashboard labels. Skills (人教版 一年级): 汉语拼音（声母韵母）, 拼读音节, 声调, 整体认读音节, 识字, 写字（笔画笔顺）, 偏旁部首, 组词, 反义词, 量词, 句子, 看图写话. Grading: answer key from the model with confirm-first; pinyin answers compared by a pure `samePinyin` (Unicode NFC, ü/v, tone marks vs tone numbers, spaces) instead of exact text. No calculator for 语文; `verified` tag stays maths-only. No DB migration (`subject` is TEXT). | R3. Keeps the CLAUDE.md "confirm before marking wrong" rule for non-maths items. |
| D32 | **"怎么写" / "怎么拼" on 语文 items** (Check page, wrong/blank items, and any item on tap): 怎么写 shows the correct character(s) with a stroke-order animation (replay, step-by-step) plus the explanation's structure line; 怎么拼 shows a pure syllable breakdown `sh + ù → shù`（声母 + 韵母 + 第四声）with the tone rule (标调: a o e i u ü order, i/u 并列标在后, ü 遇 j q x y 去点) and reads it aloud. Pinyin split and tone placement are pure functions, fully unit-tested. | R3 "how to write characters, how to use pinyin". |
| D33 | **Read-aloud state.** The reader reports `loading → playing → idle` (also `idle` when a newer line replaces it or it fails); the tutor context exposes it with the key of the line. Every 听讲解 / 听中文 / 怎么拼 button shows "准备中…" with a spinner while loading and "正在讲…" while playing, and is disabled in both states; other listen buttons are disabled too while a line is loading (one paid synthesis at a time). | R4: no double taps, no duplicate paid synthesis. |
| D34 | **Paginated, filtered parent lists.** One server query per list, page size 20, `{rows, total, page, size}`; filters live in the URL query so refresh/back keep them. (a) **费用 · 调用明细** and (b) **调用记录** share `GET /api/usage/calls?from&to&purpose&model&kind&ok&page&size` (SQL `LIMIT/OFFSET` + `COUNT`, index on `ts` exists) and `GET /api/usage/facets` (distinct models / purposes for the dropdowns). (c) **学习情况 · 答题记录**: `GET /api/attempts?from&to&subject&source&result&skill&page&size` (filtered and de-duplicated in memory — family scale), replacing the fixed "最近错题 (6)" with a paginated list that defaults to 只看错题. The date range and subject filter also apply to the KPIs and skill table; summary cards on 费用 keep their today / 7 天 / 本月 tabs. | R5. |

Rejected for R1: streaming items as they are generated (the first ~12 s are hidden reasoning anyway; much more code);
a smaller photo (input is not the bottleneck and handwriting legibility would suffer); switching the default to
DeepSeek off (fast but misread a comparison sign). Changing grading effort low → off stays a parent setting, informed
by the T23 measurement.

## 4. Requirements and acceptance criteria

### R1 Faster grading (D27, D28)
- AC1.1 Grade prompt has no explain/hint fields; parse accepts replies without them; old cached replies still parse.
- AC1.2 `POST /api/explain {worksheetId, subject, items:[{n?, part?, question, student, correct, error_type?}]}` → `{items:[{explain_zh, explain_en?, hint_zh, hint_en?}]}` in the same order; zod-validated, one retry, ledger purpose `explain`, `ref` = worksheetId. Empty list → 400.
- AC1.3 Check page: explanations are requested once per check in the background; 听讲解 on an item without an explanation waits for it (button loading per D33); a failed explain call shows the hint "再点一次试试" and never blocks marks.
- AC1.4 Voice: verdicts of wrong/blank homework items include `explain` when the background call has finished.
- AC1.5 **Measured**: the same 5 real photos (from 调用记录, replayed with the new prompt, Qwen low) — median grading time is reported before/after in `docs/v0.2-verification.md`. Target: median ≤ 16 s (from 22.7 s) with reading accuracy unchanged on the Lab fixtures.

### R2 Help questions on 聊一聊 (D29, D30)
- AC2.1 `isHelpQuestion` unit tests: true for "这题什么意思", "能给我讲讲吗", "apple 怎么读", "how do you say apple", "树木的树怎么写", "what does it mean?"; false for "7", "12", "对的", "是 7", "apple", "shù", ">".
- AC2.2 `record_attempt` with a help question returns `{not_an_answer: true, next}` and saves no attempt (runner test).
- AC2.3 Persona and tool descriptions contain the three help modes; persona test checks the key lines.
- AC2.4 `show_writing` tool: args validated (≤ 4 Hanzi or one English word of letters), page shows it, unknown/invalid → `{error}`.
- AC2.5 Live check by the parent on the Mac/iPad: the three example questions get an explanation, nothing new appears in 学习情况.

### R3 语文 on 检查作业 (D31, D32)
- AC3.1 Subject button 语文 on the Check page; `auto` may also detect `chinese`; Practice skill picker and Dashboard labels show 语文.
- AC3.2 `samePinyin` tests: `shù`=`shu4`=`shù `, `lǜ`=`lv4`=`lü4`, `shu`≠`shù`; Chinese items re-marked with it after a reading change.
- AC3.3 `splitPinyin` / `toneMarkPosition` tests: `shù → sh + u, 4`, `xué → x + üe (ü 去点), 2`, `guì → g + ui, 4` (i/u 并列标在后), `yī`, `zhī`（整体认读）.
- AC3.4 怎么写 shows a stroke-order animation for the correct character(s); 怎么拼 shows the breakdown and reads it aloud.
- AC3.5 Live check on one real 语文 sheet photo (parent provides): readings confirmed, marks and explanations sensible.

### R4 Listen button (D33)
- AC4.1 Reader unit tests: states for doubao success, server failure → browser voice, a newer line superseding a loading one (old key → idle), stop.
- AC4.2 Double tap during loading or playing does not start a second request (component test with a fake reader).

### R5 Parent lists (D34)
- AC5.1 `/api/usage/calls` route tests: each filter alone and combined, page 2 boundaries, `total` right, bad params → 400.
- AC5.2 `/api/attempts` route tests: date/subject/source/result/skill filters, de-dup rule of D18 kept, pagination.
- AC5.3 Pages: filter bar (日期 from–to, 用途/类型, 模型, 成功/失败; 学习情况: 科目, 来源, 对/错, 知识点), pager (上一页 / 第 x / y 页 / 下一页, total count), state in the URL; checked in the browser at iPad width.

## 5. Project structure (new / changed)
```
shared/src/pinyin.ts(+test)          samePinyin, splitPinyin, toneMarkPosition (pure)
shared/src/help.ts(+test)            isHelpQuestion (pure)
shared/src/skills.ts, types.ts       chinese subject + skills
backend/src/brain/prompts.ts         compact grade prompt, explainPrompt, chinese rules
backend/src/brain/explain.ts(+test)  explain service; routes/explain.ts(+test)
backend/src/usage/calls.ts(+test)    filtered/paged ledger query + facets; routes/usage.ts
backend/src/memory/history.ts(+test) filtered/paged attempts; routes/memory.ts
backend/src/voice/{persona,tools/specs,tools/runner,tools/sheet}.ts  help modes, guard, show_writing, explain in verdicts
web/src/voice/reader.ts, tutor.tsx   read-aloud state
web/src/components/{ListenButton,Pager,Filters,Strokes,PinyinBreakdown}.tsx
web/src/pages/{Check,Dashboard,Costs,Trace,Talk}.tsx
docs/v0.2-verification.md
```

## 6. Boundaries (additions)
- **Ask first (open questions below):** the stroke-order dependency; live API spend for the T23 measurement.
- **Never:** let a help question or a 语文 model verdict skip the confirm step; mark 语文 items as "calculator checked".

## 7. Open questions (need the parent)
- Q1 Stroke order (D30, D32): add `hanzi-writer` (MIT, npm) with its stroke data loaded from jsDelivr on demand
  (needs internet on the iPad; data is Arphic-licensed, fine for family use)? Alternative: no animation, text-only
  explanation from the model (cheaper, but LLM stroke orders are often wrong).
- Q2 Live spend for the speed measurement: ≈ 10 grading + 5 explain calls on real photos, ≈ ¥0.2 total.
- Q3 语文 practice (练一练 from a 语文 mistake, 3-choice questions like English): include now, or Check-only for v0.2?
- Q4 学习情况: replace the fixed "最近错题" with the paginated 答题记录 (default 只看错题), and let the date/subject filter
  also drive the KPIs and skill table?

## 8. Success criteria (v0.2 done)
1. `npm test`, `npm run typecheck`, `npm run build` pass.
2. AC1.5 measured and written down; marks appear before explanations; no regression in Lab fixture accuracy.
3. The three R2 example questions on 聊一聊 never create an attempt (test + live check).
4. A 语文 sheet can be checked with 怎么写 / 怎么拼 working.
5. Listen buttons cannot be double-triggered.
6. The three parent lists page and filter, verified in the browser at iPad width.
