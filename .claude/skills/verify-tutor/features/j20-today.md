# J20 Today

The child can open 今天, pick a day and record which tasks she finished, how long they took, how hard they felt and what she wants to remember.

## Sub-features

- `j20-day-view` opens 今天 from 检查作业 and shows a Monday-first strip across the year boundary. Last week and next week show separate daily records. 回到今天 returns to the device date.
- `j20-record-task` marks a one-off task done and records 20 分钟, 有点难 and a note. The strip updates, and the record survives reload and undo.
- `j20-retry-note` aborts one save, sees 没保存。 with the note still in the box, then retries and verifies the note after reload.
- `j20-switch-tabs` types a note and switches to 检查作业 immediately. The note is still there when she returns to 今天 and reloads.

## How to get to it (user POV)

1. Tap 今天. Tap a day in the strip or use 前一天 and 后一天.
2. Tap the round button to mark a task done and open its details. Tap 记一记 to open the details before marking it done.
3. Choose a time and difficulty, then type in 备注. Tap the round button again to undo completion.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J20`. The fake-mode server stores synthetic one-off and daily tasks created through the real API. The device clock is fixed to Monday 28 December 2026 in Singapore. Steps capture the iPad view and the 390 px view.

## Gotchas

Journeys share the fake-mode database. Each case uses its own task titles. The retry case deliberately aborts one PUT and checks for that browser error.
