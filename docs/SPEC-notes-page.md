# Notes-only worksheet page (T143)

## Problem
On multi-page printed practice worksheets, page 1 can be a full page of "Key Points" study notes with no questions.
Previously, a sharp photo of that page failed across 拍照读题, 聊一聊 and 检查:
- `reading-parse.ts` threw `No readable questions` and retried, sometimes inventing fake questions.
- `reading-prompt.ts` told the model to return `{"unreadable":true}` when there was no complete question.
- `repairPoints` clamped `text` to 400 chars and `explain` to 200 chars, truncating full-page notes.
- `grade.ts` raised `no_items` when there were no questions, breaking 聊一聊 and 检查.

## Behaviour
1. **READ**: A page with at least one usable `point` and an honestly empty `questions: []` (and absent or empty `visibleLabels`) is a valid lesson with one model call and no retry. Non-empty `visibleLabels`, corrupt `questions` entries, or empty `points` + `questions` still fail and retry as before.
2. **LONG**: `repairPoints` raises bounded limits to `text: 1500`, `explain: 500`, `max: 8` (`POINT_TEXT_MAX`, `POINT_EXPLAIN_MAX`, `POINT_LIMIT`) so a full notes page (~700–1200 chars, explain up to 400) arrives intact.
3. **PROMPT**: `readPrompt` and `gradePrompt` accept a notes-only page (`points` filled, `questions`/`items` `[]`), forbid inventing questions from notes, split multi-section boxes into one point per section, and ignore neighbouring sheets at the photo edge. The reading prompt returns `unreadable` only when neither questions nor notes can be read. The grading prompt never offers `unreadable`, so the prompt never invites refusing a readable page.
4. **PAGE**: `ReadAlong` renders a dedicated `NotesOnly` component when `lesson.questions.length === 0`, stepping through points with `读原文` / `听讲解`, `上一步` / `下一个知识点`, and a friendly end line. No question card, answer box, `下一题`, or `0 / 0`. `readSteps` retains points on a notes-only math page; `questionOf` returns `-1` when there are no questions.
5. **ASK**: `findQuestion` returns undefined on a notes-only page, and `kitFor` gives voice a kit that grades, moves and saves nothing. Server routes (`/api/read/ask`, `/api/read/review`), `askLesson`, `recordTurn`, and `readingMethod` handle notes-only lessons without crashing or returning 500.
6. **TALK / CHECK**: `GradeReply` / `GradeResult` / `SheetInput` / `voiceSheetOf` carry structured `points?: StudyPoint[]` while preserving `notes?: string[]` verbatim instructions/boxes. `gradePhoto` succeeds for a notes-only page (`items: []`, `points` non-empty, no omitted items/matching). `no_items` remains when both are empty or any question/matching entry was unreadable. In 聊一聊, `runner.ts` accepts notes-only sheets, `sheetForVoice` / `sheetOpener` / `sheetText` instruct the tutor to teach points one at a time ending with a short question (English first for English notes), without mentioning answers, scores, or question 1, and save no attempts. In 检查, `NotesResult` displays the notes with a line saying there is nothing to check and saves no attempts.
7. Pages with questions behave unchanged, including points followed by questions. When a first reply showed a question, a notes-only retry never replaces it. When the first reply only named questions, the notes are shown with those questions in `skipped`.
8. **MISSING LIST**: a reply with usable `points` that leaves `questions` / `items` out counts as an empty list (`withQuestionList`). A malformed list, unusable points or listed `visibleLabels` still fail and retry.

9. **CUT**: when the model lists `skipped` questions on a page of notes, no screen or voice line says the page has no questions. 聊一聊 and 检查 show the notes, name what was cut off and ask for a new photo. 拍照读题 ends such a page by asking for a closer photo. A checked notes page with a cut-off question is not cached. Blank `skipped` entries are ignored.

## Live check (2026-12-26, parent-approved)
Three real photos of a notes-only page, both prompts, two runs each: 12 calls to `qwen3.8-flash` (Singapore), about ¥0.09 at the ledger's prices, 10 to 18 s per call. All 12 replies had notes, no invented questions and no `unreadable`. One grading reply left `items` out, which led to rule 8. One grading reply dropped a heading line from the notes. All 12 pass the parsers after rule 8. The photos and replies stay in the git-ignored `qa/evals/private/notes-page/`; the committed look-alike is `qa/fixtures/images/notes-page.png` with its scripted reply.
