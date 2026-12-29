# J27 Calendar views and first page

The app opens directly on 今天 with 今天 as the first tab (unknown addresses also redirect to 今天, verified by unit test `web/src/nav.test.ts`). The child can switch between 日, 周 and 月 (or zoom with － and ＋), read accurate totals up to today, see 📔 on days with a diary, tap any day to return to 日 with keyboard focus restored on the heading, retry any week that fails to load without counting it as zero, keep an open parent form, failed photo notice and unsaved diary text across view changes, and see updated month totals right after adding a repeating task.

## Sub-features

- `j27-first-page` opens the root path on 今天 with 今天 as the first tab and the cat greeting visible.
- `j27-week-month` zooms out with － (disabled at 月), shows 周 and 月 totals up to today, shows 还没到呢。 for a wholly future month, and remembers the view while visiting another tab.
- `j27-sync-and-tap` marks a task done with time in 日, sees it immediately in 周 and 月 with no sideways scroll and 44 px tap targets at 390 px, and taps a day in 月 to open it in 日.
- `j27-load-and-unsaved` shows 有几天没加载好。 with 再试一次 and no total line when a week fails to load, then retries cleanly; keeps unsaved diary text and shows the failed-save notice when switching to 月 and back to 日.
- `j27-form-and-plus` keeps an unsent parent form mounted across 日 → 周 → 月 → 日, turns a changed form into a notice when browsing to another month (and reopens it with 打开 at 390 px), zooms back with ＋ from 月 → 周 → 日 with focus kept on ＋ until it disables (then on the day heading), and moves focus to the day heading when opening a day from 月 with Enter.
- `j27-photo-and-repeat` names a failed photo upload in 月 (at 1280 and 390 px) and marks loaded month weeks stale after adding a repeating task so 月 immediately reloads and shows the new total.
- `j27-review2-safety` keeps a changed parent form across tab switches (1280 and 390 px), derives a refused parent form notice when switching to 周/月 and restores it with 打开, names 601 minutes in 周/月, expands 还有 1 条 to show all 4 notices, updates a revisited month after another device edits it (while confirming day cards stay hidden in 周/月 and checking 820 px layouts), keeps the cat greeting off 今天没有任务。 while a renamed task week reloads or fails, shows 日记没有加载出来。 with 再试一次 while keeping cached text editable, drops a slow 检查这张 across 月→日 without discarding a new draft, shows 最多放 6 张。 in 月 with 知道了, and stops the diary mic on zoom.

## How to get to it (user POV)

1. Open `/` to land on 今天.
2. Tap － or 周 / 月 to see the whole week or month with totals up to today; tap ＋ or a day to return to 日.
3. Use 前一天/后一天, 前一周/后一周 or 前一月/后一月 to move, and 回到今天 to jump back to today.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J27`. The spec uses isolated weeks in April, June, July, October, November and December 2027 plus January, June, July, August, September and October 2028 in Singapore time at 1280, 820 and 390 px, verifies `scrollWidth <= 390` and 44 px tap targets on calendar controls, checks keyboard focus after ＋ and opening a day from 月, aborts one week GET and one diary PUT at 1280 px only, aborts one photo POST at both 1280 and 390 px, and runs the review2 regression checks at 1280, 820 and 390 px (with fake media stream flags for the mic-stop check).

## Gotchas

- `J27 shows retry without zeros on a failed week and keeps unsaved diary across month view` aborts one `/api/tasks` GET and one `/api/diary` PUT at 1280 px and expects those two `net::ERR_FAILED` pairs.
- `J27 names a failed photo in month and refreshes month total after adding a repeating task at 1280px` and `J27 preserves form, names failed photo, refreshes repeating total and restores focus at 390px` each abort one photo POST and expect one `net::ERR_FAILED` pair.
- `J27 keeps refused form across zoom, names 601 minutes and expands more notices` aborts one task POST and expects one `net::ERR_FAILED` pair.
- `J27 keeps greeting off zero on failed rename and shows cached diary retry banner` aborts one diary GET and one task GET and expects two `net::ERR_FAILED` pairs.
- `J27 cancels slow check over month, shows 6-photo limit in month and stops mic on zoom` returns one HTTP 409 `too_many_photos` on photo POST and expects that browser error pair.
