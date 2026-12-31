# Plan: faster checks, clear error messages, saved worksheets (T180 to T187)

Status: accepted by the parent on 2026-12-31 (D1 to D4 and the mockup). Measured on main `9339a51a`. Tasks: [todo-checks-errors-worksheets](todo-checks-errors-worksheets.md).
Specs: [SPEC-trusted-checks](../docs/SPEC-trusted-checks.md), [SPEC-error-messages](../docs/SPEC-error-messages.md); the worksheet spec is written before T186 starts.
Gemini Helium (High, through agy) implements. Codex `gpt-6.3-astra` (medium) reviews and grades. The coordinating agent writes the briefs and judges the findings (the parent, 2026-12-31).

## 1. What the measurements say

### Local verification (requests 1, 1.1 and 3)

From the start of the run to the grade takes 38 minutes (median of the 16 grades T141 to T173). One full run, T174 on 2026-12-31:

| Step | Minutes |
|---|---|
| Static checks, type check, all unit tests, offline replay, build | 1.3 |
| Mutation tests of the app (reading, calculator, parser) | 4.8 |
| **Mutation tests of the QA harness itself** | **about 23** |
| Browser journeys, one worker | 5.5 |

T153 already works out the blast radius. It saves little, for two reasons:

1. **Almost every change counts as Large.** 21 of the last 22 merges did. Any file under `qa/` is Large, and our own rules make every page change add a journey step and regenerate `qa/feature-map.yaml`.
2. **Large runs every mutation set, touched or not.** 20 of those 22 merges touched no source or test of the harness sets; 19 of the 20 were Large, so the rule asks for all four sets anyway.

### GitHub (request 2)

The last 14 PR runs were all red, and all were merged. So a red check no longer tells us anything.

| Cause | PR runs (of 14) | Kind |
|---|---|---|
| `grade-tutor`: the grade is not in the branch when the PR opens, or a documents PR names no task | 13 | order of steps |
| `verify-tutor`: GitHub never gave us a Mac (cancelled after 15 minutes) | 6 | capacity |
| `verify-tutor`: a test demands 200 ms of wall-clock time (R399.7) and the runner is slower | at least 4 | bad test |
| `verify-tutor`: a browser journey failed | 3 | not yet diagnosed |

The nightly full run is the safety net for small changes. Its last three runs also failed: two got no Mac, one failed in the mutation step.
The hosted log ends with "missing or invalid verification level, commit, or report results", which hides the test that failed.

### Error messages (request 4)

- The server turns every provider failure (402, 401, 429, 500, no network) into one code, `provider_error`, and sends the provider's raw text along.
- 练一练 says 出了点问题，再试一次吧 for an empty balance. Trying again cannot help.
- Four places can show raw text: 检查作业 when marking (`Check.tsx:108`), 设置 → 试一下 (`BrainSlot.tsx:10`), video help (`VideoHelp.tsx:57`) and the 学习情况 forms (`attempt-api.ts:10`).
- When our own server is down or restarting, the answer has no text, so the 学习情况 forms can show "HTTP 502".

### Worksheets (request 5)

A generated worksheet lives only in the browser's memory. The server stores no worksheet, no selection and no PDF; 打印 opens the browser's print window.

## 2. Decisions for the parent

The parent accepted all four recommendations on 2026-12-31.

| | Question | Recommendation |
|---|---|---|
| D1 | May a Large PR skip mutation sets it does not touch? | **Yes.** The nightly run still does all of them. Reviewer, grade and your review stay as they are |
| D2 | Move the GitHub checks from Mac to Linux? | **Yes.** The live server is Linux too. Your Mac still runs the local check, including the Mac-only fonts test |
| D3 | How is the PDF made? | **On the server, with headless Chrome**, from the same print page as today. It adds Chrome and a Chinese font to the server. Without it we can save the contents and print again, but there is no PDF file |
| D4 | Which worksheets are saved? | **Those made from chosen knowledge points or wrong questions**, including 按刚才的错题出题. Quick practice on one skill or one question is not saved |

## 3. Design

### A. Checks follow the change (T180 to T183)

**Changed on 2026-12-31: speed first.** The parent wants the local check within 10 minutes before anything else in this plan. Measured in the last three full checks:

| | T174 | T174 | T179 |
|---|---|---|---|
| Mutation tests | 27.8 min | 29.6 min | 35.9 min |
| Browser journeys | 5.4 | 5.9 | 5.5 |
| Everything else | 1.2 | 1.2 | 1.5 |

About 31 of T179's 36 mutation minutes went to the files of the QA gate, and that set has no minimum score, so it cannot fail a run. 21 of the last 25 merges touched no mutated file.
So the local check mutates only the touched files, and GitHub runs every set of a Large PR, five parts side by side, before the merge. Expected locally: about 7 minutes for most changes and about 10 when one gate file changes.
Order now: T180, **T181 (ten minutes)**, T182, T183, then T184 and the worksheets. The tables below are the first version of the plan.

**What runs is separated from who reviews.** The level keeps deciding review and grade. The touched files decide the tests.

| Check | Today, Large | New |
|---|---|---|
| Static, types, all unit tests, offline, build | always | always (1.3 minutes, and the correction guards need them) |
| Browser journeys | all | all for Medium and Large; for Small those of the page, as today |
| App mutation sets | all | a set runs when its source file, a test that imports it, or its configuration changed |
| QA harness mutation sets | all | the same rule |
| Everything | nightly, currently broken | nightly on Linux, repaired first |

- Journey specs, their helpers, the feature map and the size lists become Medium. Removing or weakening a journey stays Large, as it already is for unit tests.
- Gate code, workflows, database, calculator, parser and providers stay Large. An unknown path still means Large and runs everything.
- On PRs the harness sets skip "static" mutants (14 % of the mutants, about 75 % of the time by Stryker's own estimate). The nightly run includes them. The app sets always run complete, because the parser's constants are static.
- `npm run check:changed` is the quick loop while coding: types, plus the unit tests that import the changed files.

**Expected time, run start to grade**

| | Today | After T181 | After T182 |
|---|---|---|---|
| Large, harness not touched | about 38 | about 12 + grade 5 = **17** | about 9 + 5 = **14** |
| Large, harness gate changed | about 38 | about 38 | about 15 + 5 = **20** |

The T181 figures come from the measured steps. The T182 figures assume that the journeys run in three groups in about half the time and that Stryker's estimate holds; T182 measures both first.
The grade's 5 minutes are an allowance: the reviewer reads the diff while the checks run, then only binds the result.
The machine had a load of 34 on 15 cores while I measured, so two full checks at the same time will miss the target. T182 adds a queue between worktrees.

**GitHub**

- A PR stays a draft until its grade is committed. Drafts run nothing; "ready" starts one run. This removes 13 of the 14 red results at their cause.
- A PR that needs no task (documents, agent instructions) passes the grade job with the reason shown.
- Wall-clock limits in unit tests are replaced by growth checks (double the input, compare the work), and a static check stops new ones.
- The summary starts with the names of the failed tests and journeys.
- A hosted journey may be retried once. It is then listed as **flaky** in the summary, never as a plain pass.
- When ten PR runs in a row are trustworthy, you can make the checks required on GitHub.

### B. Error messages (T184, T185)

The server names the reason; one shared function writes the text for the child or the parent. Provider text stays in 调用记录 only.

| Reason | She sees | The parent sees | Retry button |
|---|---|---|---|
| Balance empty (402, and Qwen's arrears code) | 喵老师现在出不了题，请爸爸妈妈来看一下。 | DeepSeek 余额不足。请充值，或在设置里换一个模型。 | no |
| Key refused (401, 403) | the same | DeepSeek 的密钥不能用了，请检查 DEEPSEEK_API_KEY。 | no |
| Too busy (429) | 喵老师有点忙，过一会儿再试。 | DeepSeek 请求太多，请过几分钟再试。 | yes |
| Provider down (5xx) or no connection | 喵老师这次没连上，过一会儿再试。 | DeepSeek 服务出错了，不是你的设置问题。 | yes |
| Too slow | 这次等得太久了，再试一次吧。 | the same, with the model's name | yes |
| Our server is down or restarting | 喵老师正在休息，过一分钟再试。 | 连不上喵老师的服务器，可能正在更新。 | yes |

- Each page says what is affected (出题, 看照片, 讲解). After a photo it adds 照片没问题.
- Balance and key problems also show a banner on all parent pages until a call to that provider succeeds. It is worked out from the recorded calls; no new table and no automatic switch of model, because a paid model stays your choice.
- A static check stops pages from showing a server's raw message.

### C. Saved worksheets (T186, T187)

**A new parent tab 练习单**, after 知识库:

- **Totals** for the current filter: 练习单 12 张 · 知识点 18 个 · 错题 31 道 · 收藏 4 道. Each point or question counts once, however often it was used.
- **Filters**: subject, 来源 (知识点 / 错题), month.
- **One card per worksheet**, newest first: subject, title, date, and its counts, for example 知识点 3 · 错题 5 · 共 10 题.
- **看看选了什么** opens the selection: the points, the wrong questions with her answer and the right one, and the settings used.
- **Buttons**: 打开 PDF, 再出一份 (opens the settings with the same selection), 删除.
- 练一练 shows 已保存到「练习单」 when a new worksheet is ready.

**What is stored.** The server saves the worksheet as soon as it is made, so a lost connection no longer loses it.
The selection is copied as it was that day; later edits or deletions do not change an old worksheet. Ticked photos are kept as references and may later be missing. Pictures uploaded only for one worksheet are not kept; their number is.

**The PDF** is made after saving, one at a time. If that fails the card says PDF 没有做好 with 再试一次, and the worksheet is still there. PDFs live in `worksheets/` in the data folder, which joins the off-server backup.

## 4. Order

```
T180 GitHub and nightly green ─► T181 select by touch ─► T182 faster run
          └────────────────────► T183 draft until graded
T184 error reasons and texts ─► T185 parent banner
T186 saved worksheets and page ─► T187 PDF files
```

T180 comes first: T181 leans on the nightly run, and that run is broken. T184 and T186 do not depend on the check tasks and can start at the same time.
Agents commit ordinary check code. A renamed or removed correction guard, a baseline or a `qa-allow` exception still needs your own commit (`QA_APPROVED_GATE_CHANGE=1`); T180 has two of those, because two guard titles name the Mac runner and the 200 ms.

**Checkpoints:** after T181, compare ten PRs with the old rule; after T182, measure against 20 minutes; T187 starts with a trial on the server before any page work.

## 5. Risks

| Risk | What we do |
|---|---|
| Fewer mutation tests per PR miss a weak test | The nightly run does all sets and names the merges since the last good run. The harness sets test our tools, not the app |
| Journeys or fonts behave differently on Linux | T180 compares three Linux runs with the local run on your Mac before it is called done |
| Journeys running in groups become unstable | Each group has its own server and database. If three runs in a row are not clean, we keep one worker; 17 minutes still holds |
| Chrome does not start under the server's locked-down service, or needs too much memory | Trial first in T187. If it fails, T186 stands on its own and printing works as today |
| T174 also adds a database change (number 23) | T186 takes the next free number when its branch starts |

## 6. Not in this plan

Selecting single unit tests for the final check (all of them take about a minute), caching mutation results between runs, and automatic switching to another model.
Building it needs no paid model calls: 402 and the other failures are played by a fake provider.
