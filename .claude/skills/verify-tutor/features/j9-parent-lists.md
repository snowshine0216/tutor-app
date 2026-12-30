# J9 Parent lists: 费用, 调用记录, 学习情况

The parent's three lists share one filter bar and pager. Filters and the page number live in the URL, so a reload or
the back button keeps them. Changing a filter goes back to page 1, 清除筛选 resets everything, and an empty result says
so. The pages stay usable on a phone (no sideways scroll at 390 px).

## Sub-features

- `j9-costs` shows 费用 totals (孩子使用 / 每张作业 / 识别测试), and the 调用明细 list with filters (从 / 到 / 用途 / 模型 / 类型 / 结果) and paging.
- `j9-trace` is 调用记录: the same list, newest first, 20 per page, filter and page in the URL, plus the Phoenix sync status (`已全部发送`, `N 条待发送`, `Phoenix 待清除`, `Phoenix 已清除`, and 14-day server / 90-day text / 35-day photo backup wording), and call detail HTTP attempt summaries (`共请求 2 次：第 1 次 60 秒超时，第 2 次 12 秒成功`) with inline provider host.
- `j9-html-tabs` covers named single-file uploads in 设置, opening isolated HTML at `/html?id=…` from the top navigation, replacement and confirmed deletion.
- `j9-offsite` shows 异地备份 in 设置 (`未设置`, Singapore dates, 48 h / 8 day warnings in error style, and `读不到备份状态` when the status request fails) across 1280 and 390 px.
- `j9-dashboard` is 学习情况: KPIs (做过的题 …), with date and subject filters for both KPIs and history. 来源, 对错, 知识点 and 移多补少变式 filter history only. J12 covers selection by variant.
- `j9-empty` shows `没有符合条件的调用记录。` / `没有符合条件的记录。` with `共 0 条`.
- `j9-phone` keeps the parent pages without sideways scroll at 390 px.
- 费用 and 调用记录 also list 拍照读题, 读题追问 and estimated video usage. Video filtering has route coverage.
- Not driven yet: date filters, the 今天 / 最近 7 天 / 本月 tabs, replay, and the budget banner.

## How to get to it (user POV)

- 家长 → 费用 / 调用记录 / 学习情况, then the 筛选 bar above each list and the 翻页 bar below it.

## Driving it with Playwright

Preconditions:

- A fake-mode instance. The seed has 24 model calls (more than one page), 12 attempts and child `测试宝贝`. Earlier journeys
  in the same run add more, so expected numbers come from the API (`/api/usage/calls`, `/api/summary`), not from the seed.
- Mac viewport, then 390×844. Spec: `qa/e2e/journeys/j9-parent-lists.spec.ts`. Run: `npm run verify:e2e -- --grep J9`.

- **费用.** `/parent/costs`: the first `.stat .k` is `孩子使用`, and `翻页` reads `第 1 / N 页 · 共 T 条` with T from the API (T > 20).
- **Filter in the URL.** In `筛选`, set `用途` to `出练习题`. The URL has `purpose=practice`, and the count matches the API. After a reload the select still reads `practice`.
- **Empty.** Also set `结果` to `失败`. The page shows `没有符合条件的调用记录。` and `共 0 条`. `清除筛选` returns to `/parent/costs` with the full count.
- **Paging.** `/parent/trace`, then `下一页`. The URL has `page=2`, the page reads `第 2 / N 页`, and the rows are `T − 20` (at most 20). After a reload it is still page 2. Choosing a 模型 drops `page=2`, and `qwen3.8-flash` gives `第 1 / 1 页 · 共 3 条`.
- **学习情况.** `做过的题` equals `/api/summary` total. `科目` = `语文` adds `subject=chinese`, and the KPI equals the API's 语文 total (it stays after a reload). Then `来源` = `练习` shows `没有符合条件的记录。`.
- **Phone.** At 390×844, `/parent/costs`, `/parent/trace`, `/parent/dashboard`, `/parent/settings` and `/parent/lab` have `scrollWidth ≤ clientWidth`.
- **Phoenix sync status and call attempts.** A private QA server pointed at a local fake Phoenix verifies `/parent/trace` shows `已全部发送`, opens a recorded voice row (`她` / `猫老师`, no replay button, no `提示词已清除`), waits for it to send, then shows `1 条待发送` with `暂时不可用` while Phoenix is down, `Phoenix 待清除` (never `Phoenix 已清除` early) after clearing while down, and `已全部发送` + `Phoenix 已清除` once Phoenix recovers, with no sideways scroll at 1280 and 390 px. It then opens a retried brain row (`共请求 2 次：第 1 次 60 秒超时，第 2 次 12 秒成功`, inline `dashscope.aliyuncs.com`) and a single successful brain row (no extra `请求` line).
- **Offsite backup status.** On `/parent/settings`, `异地备份` shows `未设置` when unset, Singapore-time dates plus `48 小时` / `8 天` warnings when stale (no sideways scroll at 1280 and 390 px), and `读不到备份状态` when `/api/offsite/status` fails without breaking the rest of 设置; `/parent/trace` states 14-day server, 90-day text and 35-day photo limits and says offsite backups require server setup.

- **自定义标签.** In 家长 → 设置 add 字卡 and 口算 one file at a time. Open 字卡 and reload. The inline script runs in a sandbox without parent document access. At 390 px replace 字卡, open both tabs and check that only 字卡 changed. Cancel deletion, then confirm and reload to verify removal.

## Gotchas

- The page uses Google Fonts. Navigating away cancels font requests (`net::ERR_ABORTED`), which the journey helper ignores. Any other failed request still fails the journey.
- Two `孩子使用` texts exist (the stat and a breakdown label), so use `.stat .k`.
- Seeded rows have no stored prompt or reply, so do not open their detail. Drive a trace detail with a call made in the journey.
- The page size is 20, server side (`size` default in `backend/src/routes/usage.ts` and `memory.ts`).
