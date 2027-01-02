# J24 Today

The child can open 今天, pick a day and record which tasks she finished, how long they took, how hard they felt and what she wants to remember. 家长：添加和修改 opens the task editor.

## Sub-features

- `j24-day-view` opens `/check`, taps 今天, and shows a Monday-first strip across the year boundary. Last week and next week show separate daily records. 回到今天 returns to the device date.
- `j24-record-task` marks a one-off task done and records 20 分钟, 有点难 and a note. The strip updates, and the record survives reload and undo.
- `j24-retry-note` aborts one save, sees 没保存。 with the note still in the box, then retries and verifies the note after reload.
- `j24-switch-tabs` types a note and switches to 检查作业 immediately. The note is still there when she returns to 今天 and reloads.

- `j24-parent-add` adds a one-off and a weekly task on Monday and Wednesday with a last day. The same days show after a reload.
- `j24-parent-edit` edits just one day or this day onward and keeps earlier records. A note in flight is saved before the rename is sent.
- `j24-parent-delete` cancels a deletion, then deletes one occurrence, a repeating task onward and a one-off. Earlier records stay.
- `j24-parent-retry` keeps each field after a refused save and saves the same form on retry.
- `j24-parent-refresh` keeps the draft when a task is removed elsewhere, returns focus after the form closes, and waits for current week data before reopening 修改.
- `j24-sections-sort` orders active tasks alphabetically by default (`zh-CN` natural collation: Chinese pinyin before Latin, numeric order within both), lets users drag tasks with the `⋮⋮` handle (or `ArrowUp`/`ArrowDown`) within and across active sections (including empty custom sections) with persisted custom order across reloads and repeating days, groups completed tasks into a shared collapsed `已完成` section at the bottom (default collapsed on load and day change; unchecking returns a task to its original section), makes every section expandable/collapsible, and lets parents add, rename, and delete custom sections and add tasks directly inside any custom section (deleting a section returns its tasks to `待完成` without losing records).
- `j24-unsaved-notices` keeps later records when deleting a changed one-off task, saves chosen Chinese text while the next syllable stays open (tapping a button ends composition in the browser and saves what is in the box), keeps `没保存。` with `再试一次` when an open syllable follows a failed save, reopens kept edit drafts on fresh 修改 without replacing notices, keeps a notice whose save is still running across tabs as `正在保存…` with the submitted title and with 打开, 不要了 and 修改 disabled until it settles (bringing back the last sent text on failure and clearing on success), leaves the open form as a notice when 打开 opens another notice after reverting a lost-answer edit (and keeps a reverted draft on a reopened lost-answer notice when leaving by 打开, 修改, another day, 周, another tab or 改好了), carries unsavable minutes (`601`) and its current title to the task when `只改这一天` splits a repeating task or when a task is renamed without a split (clearing the notice when corrected or emptied), lets the family put away unsavable minutes with `不要了` (without `去看看`) when another device deletes the task, names a failed save or too-long note in the top notices while the parent form covers its card (with `去看看` uncovering the card without doubling when visible), keeps hidden/refused or dirty unsent parent forms as notices when the date moves on by itself (including manual day changes), when another form opens or when 改好了 is tapped, retries a failed save of the same task before saving 修改, ignores late writes from the same device across reload, merges competing notes from two devices with a notice, deduplicates retried adds and split edits by client UUID, and shows a top `role="status"` unsaved section across days and app tabs for refused parent saves left in flight, lost done/time/difficulty (including parked composing minutes) or notes from a removed task, and failed saves of another day with retry and view.

## How to get to it (user POV)

1. Tap 今天. Tap a day in the strip or use 前一天 and 后一天.
2. Tap the round button to mark a task done; it moves into the collapsed `已完成` section at the bottom. Tap `已完成` to expand it, or tap 记一记 before marking done to fill details first.
3. Choose a time and difficulty, then type in 备注. Tap the round button again to undo completion and return the task to its original section.
4. Drag the `⋮⋮` handle (or use `ArrowUp` / `ArrowDown` on the handle) to reorder active tasks within a section or drag across active sections.
5. Tap 家长：添加和修改. Use `＋ 添加分区`, `重命名`, and `删除` to manage custom sections, and choose `＋ 添加任务` inside `待完成` or any custom section (or choose `分区` in the form). For a repeating task, choose 只改这一天 or 这天和以后. 删除 asks for confirmation in the task editor.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J24`. The fake-mode server stores synthetic one-off and daily tasks created through the real API. The device clock is fixed to Monday 28 December 2026 in Singapore. The child steps capture 820 and 390 px. Parent steps run at both 1280 and 390 px in separate weeks.

## Gotchas

Journeys share the fake-mode database. Each case uses its own task titles. The child retry aborts one PUT. The parent retry returns one HTTP 500 per viewport. The journeys check those expected browser errors.
