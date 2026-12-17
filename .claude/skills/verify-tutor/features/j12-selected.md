# J12 Practice selected mistakes by variant

The parent filters 移多补少 mistakes by what the child needs to find and selects the individual questions to practise. The worksheet mixes different forms of the same skill.

## Sub-features

- `j12-variant` filters the history before paging and stores the filter in the URL.
- `j12-select` keeps the chosen mistake when the viewport changes.
- `j12-saved-prompts` saves, applies, and deletes reusable custom worksheet prompts in SQLite across `/parent/dashboard` and `/parent/knowledge`.
- `j12-practice` sends the original question, the child's answer and the correction to 练一练 and renders six printable questions.

## How to get to it (user POV)

Open 家长 → 学习情况 → 移多补少变式. Choose 求原来相差, tick a mistake under 答题记录 and press 用选中的错题出练习. Customize the worksheet and press 生成练习单. Use 打印练习卷 to print a copy.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J12 '`. The spec `qa/e2e/journeys/j12-selected.spec.ts` adds one synthetic incorrect attempt through the fake server.

1. At 1440 × 900 filter for 求原来相差. Check the URL and select the question about giving away three items. The selection count should be one.
2. At 390 × 844 confirm the action is still enabled, save a custom prompt (`保存自定义要求`), re-apply it from the saved chip, and verify the page has no sideways scroll.
3. Link a mistake and check the topic appears automatically in accuracy. Set parent requirements and generate practice. Check that the request contains that question, student answer 3 and correct answer 6. Verify 打印练习卷, six question cards and an original-difference question.
4. On desktop select 11 mistakes, delete the saved prompt chip (`DELETE /api/prompts/:id`), and generate 11 basic questions with additional prior mistakes disabled.

## Gotchas

- Selection allows up to 50 mistakes in one subject. The variant comes from the wording. Unrecognized forms appear under 其他移多补少.
- The scripted reply is `practice-balance.json`. Shared tests cover number swaps and the three-variant minimum. J3 checks the printed A4 pages.
