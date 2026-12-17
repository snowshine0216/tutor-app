# J15 Help questions and answer history

A parent or child can ask about a photo, or ask for a hint while practising, without adding an incorrect answer to the dashboard. Confirmed written homework answers and submitted practice answers still count.

## Sub-features

- `j15-unanswered` clears the five readings on a synthetic homework photo, confirms them, and checks there are no attempt writes or changes to the summary.
- `j15-typed-help` asks how to solve a practice question twice and sees help while the question remains unanswered.
- `j15-answer-after-help` submits the real answer and verifies it is saved as right on the first try.

## How to get to it (user POV)

Open 检查作业, choose a photo and clear the answers. Confirm the readings. In 练一练 ask for help before submitting an answer.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J15 '` on the isolated fake server. Each action is captured as a step screenshot, video and trace. The journey uses the real form controls, `/api/attempts` writes and `/api/summary` statistics. It collects console errors.

1. `unanswered-photo` uses sheet-1.png and removes the recognized answers through the visible confirmation fields.
2. `typed-help` opens practice and submits 这题怎么做？ twice without consuming a try.
3. `answer-after-help` submits 10 and checks a single correct practice attempt.

## Gotchas

Shared tests cover the screenshot's blank matching question, question-shaped answer keys, actual wrong answers and incomplete multi-step homework. Voice runner tests cover a question-only photo followed by a help request and session flush. J11 covers typed and direct voice follow-up from the photo reader; help and misses belong in the mistake history, while a first correct answer adds no row.

### First miss before leaving practice (B12)

`J15 B12 a first practice miss survives immediate exit and a correction without duplicate writes` submits 999, leaves at the first hint, and checks the persisted wrong row in the dashboard. Returning to practice and answering correctly keeps the first answer and writes no second row. Both desktop (1280 px) and phone (390 px) run the same scenario.
