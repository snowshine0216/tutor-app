# J27 Calendar views and first page

The app opens directly on 今天 with 今天 as the first tab (unknown addresses also redirect to 今天, verified by unit test `web/src/nav.test.ts`). The child can switch between 日, 周 and 月 (or zoom with － and ＋), read accurate totals up to today, see 📔 on days with a diary, tap any day to return to 日, retry any week that fails to load without counting it as zero, and keep unsaved diary text and notices across view changes.

## Sub-features

- `j27-first-page` opens the root path on 今天 with 今天 as the first tab and the cat greeting visible.
- `j27-week-month` zooms out with － and back with ＋ (disabled at both ends), shows 周 and 月 totals up to today, shows 还没到呢。 for a wholly future month, and remembers the view while visiting another tab.
- `j27-sync-and-tap` marks a task done with time in 日, sees it immediately in 周 and 月 with no sideways scroll and 44 px tap targets at 390 px, and taps a day in 月 to open it in 日.
- `j27-load-and-unsaved` shows 有几天没加载好。 with 再试一次 and no total line when a week fails to load, then retries cleanly; keeps unsaved diary text and shows the failed-save notice when switching to 月 and back to 日.

## How to get to it (user POV)

1. Open `/` to land on 今天.
2. Tap － or 周 / 月 to see the whole week or month with totals up to today; tap ＋ or a day to return to 日.
3. Use 前一天/后一天, 前一周/后一周 or 前一月/后一月 to move, and 回到今天 to jump back to today.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J27`. The spec uses isolated weeks in April–June 2027 in Singapore time at 1280 and 390 px, verifies `scrollWidth <= 390` and 44 px tap targets on calendar controls, and aborts one week GET and one diary PUT in the last case to test loading failure and unsaved notices.

## Gotchas

`J27 shows retry without zeros on a failed week and keeps unsaved diary across month view` aborts one `/api/tasks` GET and one `/api/diary` PUT and expects those two `net::ERR_FAILED` pairs.
