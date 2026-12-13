# Spec: 喵老师 v0.6 — bilingual answers, video in teaching, photo context in 聊一聊, English-first voice, leaner instructions

Status: **Approved 2026-12-13.** D35, D43, D44 and a ¥2 live budget accepted as recommended. D36 changed by the parent: a toggle, video everywhere, generated on a tap or on request.
Base: `main` @ 905642c (v0.5.0). `docs/SPEC.md`, `docs/SPEC-v0.2.md` and `docs/SPEC-qa.md` still apply. This file adds D35–D44.

## 1. Objective

The parent's report from 2026-12-13, one row per item:

| # | Item | Done means |
|---|---|---|
| I1 | Simplify `~/.claude/CLAUDE.md` and `./CLAUDE.md` | The global file keeps only what the skills don't say. The project file links to the correction ledger instead of holding it, says where specs, plans and task lists go, and has a "which check when" table |
| I3 | Eval coverage of the worksheet options on 学习情况 and 知识库 | The gap is measured (§3), then closed by eval cases that exercise multi-selection and every customisation option |
| B1 | 大小 marked wrong because the key is "size" | A listed bilingual equivalent is accepted in grading, re-grading, confirm and voice. The case is in the unit tests and both eval sets |
| B2 | No video in teaching | A priced 5-second demonstration can be requested wherever the tutor explains a question, not only in 拍照读题 |
| B3 | 聊一聊 ignores knowledge boxes and options on a photo | Printed options per question, instructions and knowledge/method boxes survive grading and reach the voice tutor, which can read them back verbatim |
| B4 | English worksheet questions are translated first | The voice tutor reads English questions and options in English first |
| B5a | Reading one by one stops silently | After each question the tutor asks whether to continue ("Shall we do the next one?") instead of stopping |
| B5b | Wrong answer → the question is re-read | The tutor says why the answer is wrong and what to watch for, in English for English, asks whether she understood, and switches to Chinese only if she didn't |

Item 2 was not in the list; numbering follows the parent's message.

## 2. Root causes (from code reading, 2026-12-13)

- **B1.** An item has one `correct_answer` string (`shared/src/types.ts:14-32`). For non-math items the model's `is_correct` is final (`shared/src/verify.ts:136`). Every later check compares against that one string: confirm (`web/src/check/view.ts:38-52`), voice `remark` (`backend/src/voice/tools/sheet.ts:15-20`) and `record_attempt` (`runner.ts:105`), all through `answerKeyMatch` (`verify.ts:158`). The grade prompt has no English rule and does not copy the section instruction into `question` (`backend/src/brain/prompts.ts:12-20`). The regrade prompt receives no subject, instruction or key (`prompts.ts:75`).
- **B2.** `VideoHelp` is mounted only in `web/src/reading/ReadAlong.tsx:50`. The service is configured on the family server (`/api/video/status` → available). 检查作业, 练一练 and 聊一聊 have no entry point.
- **B3.** The voice model never sees the photo. It sees `sheetForVoice` text (`sheet.ts:31-43`), built from the grade JSON. That JSON has no field for per-question options, instructions or boxes (`prompts.ts:13`). The zod parser drops extra keys (`backend/src/brain/parse.ts:25-44`). `read_options` only knows one sheet-level `rightOptions` list described as the "right side" (`specs.ts:45`, `persona.ts:22`), so it answers "没有读到右栏".
- **B4.** The persona is Chinese-only and says "只讲题目在问什么，用她听得懂的话说" (`persona.ts:8,15,17`). The voice hint prefers `hint_zh` (`sheet.ts:28`).
- **B5a.** "一次只说一个步骤 … 停下来等孩子回应" (`persona.ts:9,17`). The homework verdict from `confirmReading` has no `next` instruction (`sheet.ts:65`).
- **B5b.** "不要直接说答案：先问她怎么想" (`persona.ts:10`) and "用提示引导她再想一次" (`practice.ts:47`) produce a re-ask. Nothing asks for the reason or the point to watch. `EXPLAIN_RULES` explains how to solve, not why her answer is wrong (`prompts.ts:7`).
- **I3.** All 22 practice eval cases send `{subject, skill}` only (`qa/src/evals/practice-cases.ts:58`). Replay keeps only prompts that start with `Make 6` and drops the options (`practice-cases.ts:17-20`). No eval exercises several mistakes, several topics, count ≠ 6, difficulty, free text, pitfalls/methods/mistakes, or summary/hints/examples. These are covered only by fake-provider tests (`worksheet.test.ts`, J12, J16). Found on the way: worksheet examples skip the answer-leak filter (`backend/src/brain/worksheet.ts:15`), and `useMethods` undefined means false in the prompt but true in the intro (`worksheet.ts:27,33,51`).

## 3. Decisions (D35–D44)

| Id | Decision | Recommendation |
|---|---|---|
| D35 | Equivalent answers | Add optional `accepted_answers: string[]` to `GradedItem`. The grade prompt fills it from the instruction's listed choices in both languages ('size' ↔ 大小). `answerKeyMatch(answer, key, accepted)` honours it everywhere. The regrade prompt receives subject, instruction, key and accepted answers. A bilingual instruction is copied into `question` |
| D36 | Video entry points | A parent setting **视频小演示** (off by default). When it is on, the priced `VideoHelp` button (¥1.50, 480P, 5 s) appears under every explanation: 检查作业, 练一练 hints and 拍照读题. In 聊一聊 a voice tool `make_video(topic)` generates when she or the parent asks for a video, and the clip shows on screen. When it is off, no button is shown and the tool is not declared, so nothing can spend |
| D37 | Sheet context | The grade JSON gains per-item `options: string[]` (verbatim, printed order) and sheet-level `instructions` / `notes` (instruction lines, 知识点 and 方法 boxes, verbatim). Parser and types keep them. `sheetForVoice` includes them |
| D38 | Voice reading tool | `read_options` becomes `read_sheet_text(n?)`. It returns the verbatim question, its options, the section instruction and the notes, and the matching right column as before. The persona says the photo text comes from this tool, never "I can't see it" when the tool has text |
| D39 | English first | For English sheets, read the question and options verbatim in English, then ask in English. Chinese only when she says she doesn't understand, asks, or misses the same question twice (CLAUDE.md non-negotiable). The voice hint picks `hint_en` for English |
| D40 | Continue prompt | After each question (homework walk-through and practice) the tool result carries `next: "ask whether to go on to question N"`. The persona says "never stop silently; ask 'Shall we do the next one?' / '要做下一题吗？'" |
| D41 | Wrong-answer feedback | First wrong answer: say what she wrote, why it doesn't fit, and one thing to watch, without giving the answer. Then ask "Do you understand?" in the sheet's language. Chinese only after "no". A second miss keeps the existing reveal path. Same rule for the 检查作业 explanation (`EXPLAIN_RULES` gains a "why it's wrong / watch for" sentence) |
| D42 | Worksheet eval | The eval carries the full request (count, difficulty, requirements, mistakes, focus, flags). It adds a worksheet-level job through `makeWorksheet` and `checkWorksheet`: exact count, ≥ 1 per topic, difficulty band or progressive spread, requirement ranges, no answer leak in summary, hints or examples, calculator agreement, R30 and R42 per batch. Report-only like the rest of the practice eval. Fix the two side bugs (example leak, `useMethods` default) test-first |
| D43 | Correction ledger location | Move the Rules and enforcers table to `docs/qa/corrections.md`. C5 and C8 read it there. The review prompt reads it there too. CLAUDE.md keeps one line pointing to it |
| D44 | Where documents go | Specs in `docs/SPEC-<version-or-topic>.md`. Plans and task lists in `tasks/plan-<topic>.md` and `tasks/todo-<topic>.md`. Durable how-to and evidence indexes in `docs/` and `docs/qa/`. Move `docs/plan-parent-learning.md` and `docs/todo-parent-learning.md` to `tasks/` and fix their links |

## 4. Verification ("which check when", goes into CLAUDE.md)

| Change touches | Required before commit |
|---|---|
| Any code | A failing test first, then `npm test` and `npm run typecheck` |
| A prompt, persona or tool `next` text | Prompt test plus the free replay (`npm run eval -- grading` or `-- practice --from …`). If the change targets model behaviour, add or extend an eval case. A live run needs the parent's budget |
| A bug seen on a real photo | A deterministic unit test, a synthetic look-alike in `qa/evals/grading/synthetic/` (generator plus truth), and the original in the ignored private set. Baselines change only with the parent's sign-off |
| `shared/src/verify.ts`, `parse.ts`, qa gate or guard files | `npm run mutate` and no new survivor without a reason in `docs/qa/verification.md` |
| A page, button, route or voice tool | A journey step in `qa/e2e/journeys/`, the features README entry, `npm run feature-map` in the same commit. The C6 check and the export test enforce this |
| A correction from the parent | A new row in `docs/qa/corrections.md` with a test that failed on the old code |
| Claiming done | `npm run verify` green on a committed tree; its `qa/runs/` report is the evidence |

## 5. Boundaries

- Always: calculator authority, confirm before marking wrong, no keys in the app or logs, the child's photos never in git (the 大小 original goes only to `qa/evals/private/`).
- Ask first: any live model or video call (estimate below), baseline changes, merge, restarting the family server.
- Never: generate video while the toggle is off, or unasked while it is on, translate English questions before reading them, mark 大小 wrong when the instruction lists it.

Live spend needed for evidence: grading synthetic B1/B3 cases with Qwen and DeepSeek (about ¥0.3), worksheet eval cases (about ¥1.5), no live video (fake replies only). Approved budget ¥2.
