# J3 Practice from the last mistakes, and print

After a check with mistakes, 练一练 makes six questions on the same ideas, from level 1 (easiest) to level 6 (hardest).
She answers one at a time. A first wrong answer gets a hint, a second one shows the answer, and the set ends with her
first-try score. 打印练习卷 prints a two-page A4 sheet: the tip and questions, then the answer key for the parent.

## Sub-features

- `j3-from-sheet` makes a set from the mistakes of the latest checked sheet automatically when she opens 练一练 (`根据刚才作业里的 N 道错题`).
- `j3-ladder` shows six questions with levels 1–6 that never go down (`难度 N` and six dots).
- `j3-hint` gives `差一点点！提示：…` after a first wrong answer, saves that missed question immediately to 错题库 (`/api/attempts`, `right: false`, never `/api/knowledge`) with her wrong 1st-try answer without duplicating on try 2, and gives `没关系，正确答案是 …` after a second wrong try.
- `j3-score` ends with `这一组做完啦！` and the first-try score; a full score also shows the stamp.
- `j3-print` prints questions (with the child's name, date and tip) on one A4 page and the answer key on the next.
- Also reachable but not driven here: 练一练 on a single wrong item (Check page) and the skill picker (`选一个知识点练习`).

## How to get to it (user POV)

- 检查作业 → confirm a sheet with a mistake → tap the 练一练 tab.
- On a red item in the results, tap its 练一练 button (one mistake).
- On 练一练 with nothing checked yet, open 选一个知识点练习 and pick a skill.

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance. `qa/fixtures/replies/practice.json` answers the J3 practice prompt with 20以内的进位加法,
  levels 1–6, answers `10 10 13 13 16 14`.
- Spec: `qa/e2e/journeys/j3-practice.spec.ts`. Run: `npm run verify:e2e -- --grep J3`.

- **Check a sheet.** Pick `sheet-1.png`, click `开始检查`, then `都对，开始批改`. The page shows `答对 4 / 5 题`.
- **Open practice.** Click the tab `练一练` (role `tab`). The `/api/practice` request carries `mistakes: [{ question: '7 + 6 =', student: '12' }]`. The page shows `根据刚才作业里的 1 道错题`, `难度 1` and six dots.
- **Wrong once.** Answer levels 1 and 2. At `难度 3`, fill `在这里写答案` with `12` and click `检查` (exact). `.fb.bad` shows `差一点点！提示：7 还差几个凑成 10？`. Immediately verify `/api/attempts?result=wrong` already contains the level-3 mistake (`student: '12', right: false`) and `/api/knowledge` does not.
- **Finish.** Answer `13`, then levels 4–6 with `下一题` between them. Verify no duplicate attempt was created for the level-3 question. The page shows `这一组做完啦！` and `答对 5 / 6 题`.
- **Print.** Replace `window.print` with a counter, then click `打印练习卷`; the counter reads 1. `.print-sheet` has 6 `.qcard`, `姓名：测试宝贝` and 6 `.key li`. `page.pdf({ format: 'A4', preferCSSPageSize: true })` has exactly 2 pages, saved as `practice-sheet.pdf`.

## Gotchas

- The nav tabs are `role="tab"`, not links. Each result item also has a `练一练` button.
- `window.print()` opens the OS dialog. Never let a journey call the real one.
- The PDF page count depends on `web/src/print.css` (`.key{break-before:page}`). Removing that rule drops the PDF to 1
  page, and J3 goes red; this was checked on purpose.
- The default fixture mixes sums, missing addends and stories. J11 uses `practice-each.json` and J12 uses
  `practice-balance.json`. The diversity tests reject repeated number swaps and require three distinct unknowns for 移多补少.
