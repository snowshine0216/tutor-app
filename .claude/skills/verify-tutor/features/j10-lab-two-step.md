# J10 识别测试 with word problems: one row, standard answer and mark per step

A word problem has two steps under one question number: 算式 (the formula she wrote) and 答 (the answer). The Lab
compares, labels and scores each step on its own (T51b). Before, the two steps collapsed into one row, correcting one
step's answer overwrote the other, and both were scored against the last step's reading.

## Sub-features

- `j10-rows` 逐题对比 gives each step its own row, named by a step tag (算式 / 答).
- `j10-truth` 保存为标准答案 has one box per step (`第 1 题（答）孩子写的答案`); editing one leaves the other alone, and the saved label keeps the step names.
- `j10-score` 用所选模型再测 scores each step against its own standard answer (`80%（4/5）`).
- Not driven yet: an older label without step names (paired by order; unit-tested in `shared/src/items.test.ts`).

## How to get to it (user POV)

- 家长 → 识别测试 → 从相册选 a sheet with word problems → 开始识别 → 保存为标准答案 → fix one step → 保存标准答案 → 用所选模型再测.

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance with placeholder keys and no standard answers (`标准答案（0）`).
- Mac viewport. Spec: `qa/e2e/journeys/j10-lab-two-step.spec.ts`. Run: `npm run verify:e2e -- --grep J10`.

- **Rows.** Pick `sheet-5.png` and click `开始识别`. 逐题对比 has 5 rows; the first two are question 1's `算式` (`15-6=9`) and `答` (`读作 8`).
- **Standard answer.** Open `保存为标准答案`. Change `第 1 题（答）孩子写的答案` from `8` to `9`; `第 1 题（算式）孩子写的答案` stays `15-6=9`. Save: `标准答案（1）`, `数学 · 5 题`, and `/api/lab/fixtures` returns the step names.
- **Accuracy.** Click `用所选模型再测`. The summary shows `80%（4/5）`, and the 标准答案 column shows `15-6=9` and `9` on the two step rows.

## Gotchas

- sheet-5 is scripted to 80%, the same as J8's sheet: 准确率汇总 averages every re-run on the server, so a different figure would make J8's check depend on which journey ran first.
- The journey deletes its standard answer afterwards (through the API), as J8 does.
