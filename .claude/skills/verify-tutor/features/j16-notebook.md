# J16 Backfill and practise knowledge

## Sub-features

- `j16-lesson` checks a long note with line breaks and emoji, the backfilled day and search after refresh.
- `j16-links` follows the mistake count to the dashboard and removes and restores its link.
- `j16-selection` selects three topics across three pages, then resizes to a phone.
- `j16-worksheet` configures a 12-question math worksheet and an 8-question English custom-prompt worksheet; checks the introduction, topic IDs, submitted answer, no per-question topic subtitles on all subjects, zero Chinese characters and mixed open-ended/choice formats on English sheets, and A4 PDFs.

## How to get to it (user POV)

家长 → 知识库. Save a dated lesson and open 关联错题. Return to the list, tick topics, open 设置练习单, and select 生成练习单.

## Driving it with Playwright

Use `npm run verify:e2e -- --grep 'J16 '` on an isolated instance. Seed a matching historical mistake and 44 dated topics, then enter the final record through the parent form.

## Gotchas

Keep all three selections in the same subject. The generated PDF needs Poppler. The test creates a past-dated lesson to distinguish learning and edit dates.
