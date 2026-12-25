# J14 Manage answer history

## Sub-features

- `j14-edit` corrects an arithmetic answer and date, checks the new result, then reloads. It also sets 错误类型 to `review` and changes it to `wrong`, checking each saved value after reload.
- `j14-single` cancels a deletion before confirming it.
- `j14-bulk` selects the remaining page at 390 px, checks the confirmation count and verifies the filtered list is empty.
- `j14-figure-history` (behind `FIGURES_ENABLED`, off by default; its private server sets the flag on) checks six synthetic sheets (three with the same stem 数一数，有几个正方体？ and different solids, one clipped, one text-only, one with two sections that both print question 1): crop preview, 调整配图, save, 学习情况 thumbnail and zoom at 1280 and 390 px, a backend restart, 补充原图 for 配图缺失, clearing traces, deleting one row, and two same-numbered questions on one sheet each keeping their own figure state (a staged crop and a 配图缺失 gap) because a figure belongs to the occurrence id the server stamped, not to the printed number, and a figure file removed from the data folder while its link remains (step 9: 配图缺失 · 请补充原图 with a working reattachment instead of a broken picture; the server checks the file when it lists the history and the stored hash when it serves it). Deleting a record revokes the crop for every superseded save of the same item (source photo, occurrence id, figure hash), not just one figure row.
- `j14-worksheet-photo` (always on, `FIGURES_ENABLED` off) checks `sheet-4.png` through `/check`: both wrong rows share the uploaded page bytes in `答题记录` after `DELETE /api/trace`; the zoom dialog opens (screenshot), zooms to full size (`放大`), scrolls, shrinks (`缩小`) and closes on Escape at 1280 and 390 px without sideways scroll; `编辑` runs at 1280 px (adds a picture to a practice row with cancel keeping none and save adding it, screenshot of chosen picture, hidden 1×1 file input with keyboard focus shown on its button, replaces only one checked row's picture, removes it and verifies the removal survives reload and re-checking the same sheet per rule P4) and at 390 px without sideways scroll (adds with chosen-picture screenshot, changes and removes the picture on a maths help row with blank answers); a 503 picture load at 1280 and 390 px shows `图片暂时打不开` (screenshot) and `重试` recovers it without sideways scroll; a failed `PUT` shows `图片没保存` (screenshot) with working retry and cancel refreshing saved text; deleting one of two sharing rows keeps the picture while deleting the second returns 404.

## How to get to it (user POV)

家长 → 学习情况 → 对错 → 全部. Use 编辑, 删除 or 全选本页 and 批量删除 in 答题记录.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J14 '` on a fresh fake server. Seed three synthetic practice answers, select all results for their skill, and verify the visible rows and API after changes.

**Figure history (T107 C).** The case `J14 figure-history` starts its own server (`qa/e2e/figure-server.ts` with `FIGURES_ENABLED=1` set explicitly by `qa/e2e/figure-world.ts`; the shared instance leaves it off, so `POST /api/figures` and `/api/attempts/:id/figure` are 404 there; an OS-assigned port (`QA_FIGURE_PORT` overrides), temp database) so it can restart the backend on the same data and does not touch the shared instance. Sheets are generated in `qa/e2e/figure-sheets.ts` (no fonts, no deps); rows are told apart by the answer shown (应该是 2, 4, 3, 6, 7, and 8 and 9 for the two-section sheet E, step 8). `/api/grade` stamps every item with an occurrence id (`occ`) and records the sheet's occurrence list; `POST /api/figures` stages a crop for a recorded `{ scope, occ }`, and a save names `figure: { ref, occ }` or `{ missing: true, occ }` whose question text must be one the server read for that `occ` (`figure_occurrence_unknown`, `figure_occurrence_mismatch`). Each served image is decoded in the page and its landmark pixels are compared with independent expected positions (`qa/e2e/figure-probe.ts`). Run: `npm run verify:e2e -- --grep 'J14.figure-history'`. Rotated pages are covered; a multi-question page, live localization and a real photo are not.

**Worksheet photo (T127).** The case `J14 worksheet photo` runs on the shared fake server (`FIGURES_ENABLED` off). Helpers live in `qa/e2e/journeys/row-photo-journey.ts`, `qa/e2e/journeys/row-photo-edit.ts` and `qa/e2e/journeys/row-photo-checks.ts`; run `npm run verify:e2e -- --grep 'J14 worksheet photo'`. It uses synthetic sheets from `qa/fixtures/images/` (`sheet-4.png` for checking and re-checking, `sheet-2.png`, `sheet-3.png`, `sheet-5.png`, `sheet-6.png`, `sheet-7.png` and `sheet-8.png` for `编辑` uploads).

## Gotchas

Use a fresh server. The skill filter applies to history, while the overall summaries cover the day range and subject. The browser confirmation reports the selected count.
