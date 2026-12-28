# J5 Talk help questions

During a chat, she can ask how to write or read something. 怎么写 shows the stroke order on screen (`show_writing`).
A question she asks while an answer is expected ("这个字怎么读？") is recognised as a question, not an answer: the
tutor answers it, and nothing is marked or saved (D29).

聊一聊 requires `TUTOR_FOLLOWUP_ENABLED=1`. The shared QA server starts with it on.

## Sub-features

- `j5-write` handles `show_writing(text, kind: hanzi)`: `.talk-panel.writing` shows `怎么写 · 田` with the stroke animation.
- `j5-not-an-answer` handles `record_attempt` with a help question: the result is `not_an_answer`, so the tutor answers her question and nothing is marked.
- `j5-no-save`: when the chat ends, her question is not saved as the answer of the item that was waiting.
- Not driven yet: `show_writing(kind: word)` (an English word's spelling), and 怎么拼 by voice.

## How to get to it (user POV)

- 聊一聊 → 🎙️ 开始聊天 → ask "田字怎么写？" or "这个字怎么读？".

## Driving it with Playwright

Preconditions:

- A fake-mode instance. A session whose first line is shorter than 2.5 s runs the scripted `help` script: show_writing 田, then
  record_attempt with "这个字怎么读".
- `MIC_LAUNCH`, `injectMic(page)`, and `serveStrokeData(page)` (synthetic stroke data in place of jsDelivr). Lines: `qa/fixtures/audio/{tian,read}.wav`.
- Spec: `qa/e2e/journeys/j5-talk-help.spec.ts`. Run: `npm run verify:e2e -- --grep J5`.

- **Live.** On `/talk`, click `🎙️ 开始聊天`.
- **怎么写.** `sayLine(page, 'tian.wav')`. The captions show `田字怎么写？`, `.talk-panel.writing h3` reads `怎么写 · 田`, `“田”的笔顺` has an `svg`, and the tutor says `田字一共五笔…`.
- **Sheet.** `sayLine(page, 'check.wav')`, then `pickPhoto(page, 'sheet-1.png')`. There are 5 items, item 2 is unsure at `12`, and the tutor asks to confirm it.
- **怎么读.** `sayLine(page, 'read.wav')`, asked while item 2 waits for her answer. The captions show `这个字怎么读？` and `这个字读 tián…`, and item 2 is still unsure at `12`.
- **End.** Click `结束`. Exactly 4 attempts are saved (the settled items); item 2 (never confirmed) is not saved, and no row holds `怎么读`.

## Gotchas

- The save check is real only because a sheet is checked first: with the help-question check disabled in
  `backend/src/voice/tools/runner.ts`, her question becomes item 2's answer and a fifth row is saved (red check, P2 review #10).
- An unconfirmed reading is never saved; that is the "never mark before confirming" rule, not a lost row.
- The stroke data is synthetic (2 strokes); do not assert real stroke counts.
