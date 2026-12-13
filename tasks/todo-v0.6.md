# v0.6 tasks

[Spec](../docs/SPEC-v0.6.md) · approved 2026-12-13 · branch `snowshine0216/v0.6-bilingual-video-voice` from `main`.
Each task starts with a failing test, ends with `npm test` and `npm run typecheck`, and adds a row to the correction ledger when it fixes a parent-reported bug.

## Phase A: instructions (no product change)

- [x] **T60 Ledger and layout (I1, D43, D44).** The ledger is in `docs/qa/corrections.md` (committed by the parent with `QA_APPROVED_GATE_CHANGE=1`, guard S4); `./CLAUDE.md` is 53 lines. Move the Rules and enforcers table to `docs/qa/corrections.md`. Point C5, C8, the review prompt and the playbook link there. Move the parent-learning plan and checklist to `tasks/`. Rewrite `./CLAUDE.md` with a folder rule and the "which check when" table (spec §4).
  - Accept: C5 fails when the ledger loses an enforcer, using the new path (unit). `npm run verify:checks` green (api). `./CLAUDE.md` ≤ 80 lines (api).
- [x] **T61 Global contract (I1).** Replace `~/.claude/CLAUDE.md` with the slim version (scratchpad draft). Keep a backup at `~/Archive/claude/CLAUDE.md.2026-12-13`.
  - Accept: the parent reads the diff (human).

## Phase B: grading and sheet context

- [x] **T62 Bilingual equivalents (B1, D35).** Add `accepted_answers` to type and parser, and give `answerKeyMatch` the accepted list. Grade and regrade prompt rules. Confirm, voice `remark` and `record_attempt` use it.
  - Accept: 大小 with key size and accepted [大小] is right in confirm, regrade merge and voice (unit). A wrong 颜色 stays wrong (unit). Prompt test names the rule (unit).
- [x] **T63 Sheet context (B3, D37).** Add per-item `options` and sheet `instructions` / `notes` to prompt, parser, types and `sheetForVoice`.
  - Accept: a reply with options and boxes keeps them through `parse` and `sheetForVoice` (unit). Extra fields stay short (prompt test).
- [ ] **T64 Eval cases for B1 and B3.** Sheets, truth and tests done (e078ff8); live replies wait for the parent (guard G5), and the original photo goes in `qa/evals/private/`. Synthetic sheets: the bilingual blank answered 大小, and an English multiple-choice sheet with knowledge boxes. Truth files, the private original, live replies recorded with the parent's budget.
  - Accept: replay scores both. The 大小 item is not a wrong mark (eval). Options extracted verbatim (eval).

## Phase C: voice tutor

- [x] **T65 `read_sheet_text` tool (B3, D38).** Replaces `read_options`. Covers per-question options, instruction and notes.
  - Accept: question 1 options come back verbatim (unit). The persona forbids "can't see" when the tool has text (prompt test). J4 gets an English multiple-choice step (ui).
- [x] **T66 English-first and continue prompt (B4, B5a, D39, D40).** Persona and tool `next` texts. `hint_en` for English. Homework verdicts carry `next`.
  - Accept: an English sheet result starts with the verbatim English question (unit). Every verdict has a continue question (unit). The persona test pins both rules (unit).
- [x] **T67 Wrong-answer feedback (B5b, D41).** Voice: why, what to watch, "Do you understand?", Chinese after no. `EXPLAIN_RULES` gains the why/watch-for sentence.
  - Accept: first-miss `next` asks for reason and watch point and forbids a plain re-read (unit). Explain prompt test (unit). Live explain replay shows the sentence (eval, parent's budget).

## Phase D: video and worksheet eval

- [x] **T68 Video in teaching (B2, D36).** Setting 视频小演示 (default off). When on, `VideoHelp` appears under 检查作业 explanations, 练一练 hints and 拍照读题. Voice tool `make_video(topic)` generates on request in 聊一聊 and shows the clip.
  - Accept: off → no button and no tool, no `/api/video` POST (unit, ui). On → the button in all three places, and no POST before a tap (ui). `make_video` is declared only when on and calls the provider once per request (unit). The features README and `feature-map` are updated (api).
- [x] **T69 Worksheet eval (I3, D42).** Code 9e913c6, 9627682; the parent's live run on 146d7fb (¥0.11) is committed in `qa/evals/worksheet/replies.json` and replays free. Full request in eval sources. Worksheet-level job and `checkWorksheet`. Fix the example leak and the `useMethods` default, test-first.
  - Accept: replay of a 12-question, 3-topic progressive fixture reports count, coverage and level spread (unit). An example that solves a printed question is flagged and removed (unit). The live run on four cases stays within budget (eval, parent's budget).

## Phase E: release

- [ ] **T70 Verify and release 0.6.0.** `npm run verify` on the committed tree. Fresh-context review. Version, CHANGELOG, PR. Merge and family restart only on the parent's go-ahead.
