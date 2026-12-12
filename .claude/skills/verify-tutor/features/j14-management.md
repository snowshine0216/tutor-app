# J14 Manage answer history

## Sub-features

- `j14-edit` corrects an arithmetic answer and date, checks the new result, then reloads.
- `j14-single` cancels a deletion before confirming it.
- `j14-bulk` selects the remaining page at 390 px, checks the confirmation count and verifies the filtered list is empty.

## How to get to it (user POV)

家长 → 学习情况 → 对错 → 全部. Use 编辑, 删除 or 全选本页 and 批量删除 in 答题记录.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J14 '` on a fresh fake server. Seed three synthetic practice answers, select all results for their skill, and verify the visible rows and API after changes.

## Gotchas

Use a fresh server. The skill filter applies to history, while the overall summaries cover the day range and subject. The browser confirmation reports the selected count.
