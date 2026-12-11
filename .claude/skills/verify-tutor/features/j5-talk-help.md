# J5 Talk help questions

During a chat, she can ask how to write or read something. 怎么写 shows the stroke order on screen (`show_writing`).
A question she asks while an answer is expected ("这个字怎么读？") is recognised as a question, not an answer: the
tutor answers it, and nothing is marked or saved (D29).

## Sub-features

- `j5-write` handles `show_writing(text, kind: hanzi)`: `.talk-panel.writing` shows `怎么写 · 田` with the stroke animation.
- `j5-not-an-answer` handles `record_attempt` with a help question: the result is `not_an_answer`, so the tutor answers her question and nothing is marked.
- `j5-no-save` saves no attempt when the chat ends.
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
- **怎么读.** `sayLine(page, 'read.wav')`. The captions show `这个字怎么读？` and `这个字读 tián…`, and there is no `.talk-list` (nothing marked).
- **End.** Click `结束`. No attempt has a `ts` after the start.

## Gotchas

- The "no attempt saved" check is weak on its own (no sheet was checked in this chat). The real check is the reply: the scripted
  tutor says `这个字读 tián` only when the tool returned `not_an_answer`. Red check done: with the help-question test disabled in
  `backend/src/voice/tools/runner.ts`, the reply is `我们先把题目读一读。` and J5 fails at step 3.
- The stroke data is synthetic (2 strokes); do not assert real stroke counts.
