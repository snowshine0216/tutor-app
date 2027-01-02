# J16 Backfill and practise knowledge

## Sub-features

- `j16-lesson` checks a long note with line breaks and emoji, the backfilled day and search after refresh.
- `j16-links` follows the mistake count to the dashboard and removes and restores its link.
- `j16-selection` selects three topics across three pages, then resizes to a phone.
- `j16-terms` checks the default `一年级` + `上半学期` selects, saving and editing separate `年级` and `学期` (`全部`, `上半学期`, `下半学期`), preserving untouched `grade`/`semester` on stale edits and quick `已学会` across reload, filtering via `筛选年级` (whole grade including `全部`) and `筛选学期` (exact semester excluding `全部`) and combined, `清除筛选`, and interactive 390 px phone layout.
- `j16-worksheet` configures a 12-question math worksheet and an 8-question English worksheet. It checks topic IDs, submitted answers, hidden topic subtitles and A4 PDFs. The English sheet mixes open-ended and choice formats with no Chinese text. Its first Key Points section keeps safe vocabulary from four selected topics, excludes answer words and an unselected topic, and retains that coverage after regeneration and in the PDF.

## How to get to it (user POV)

家长 → 知识库. Save a dated lesson and open 关联错题. Return to the list, tick topics, open 设置练习单, and select 生成练习单.

## Driving it with Playwright

Use `npm run verify:e2e -- --grep 'J16 '` on an isolated instance. Seed a matching historical mistake and 44 dated topics, then enter the final record through the parent form.

## Gotchas

Keep all three selections in the same subject. The generated PDF needs Poppler. The test creates a past-dated lesson to distinguish learning and edit dates.
