# J8 识别测试 (Lab): compare models, save a standard answer, measure accuracy

The parent gives one worksheet photo to several models at once and compares their readings side by side (time, tokens,
cost, disagreements). Then they type what the child really wrote and save it as a standard answer (标准答案), so any
model can be re-tested on it later and scored for accuracy.

## Sub-features

- `j8-compare` runs the chosen models (default Qwen and DeepSeek at 低) on the photo: a summary row per model, and 逐题对比 marking disagreements.
- `j8-truth` saves a standard answer: 保存为标准答案, pre-filled from a model's reading, editable per item (`第 N 题孩子写的答案`).
- `j8-rerun` re-runs a saved standard answer with the selected models (用所选模型再测), with accuracy per model in the summary (`80%（4/5）`) and in 准确率汇总.
- Not driven yet: other effort levels, deleting a standard answer (`window.confirm`), and subject choice.

## How to get to it (user POV)

- 家长 → 识别测试 → 从相册选 (or 拍照) → 开始识别 → expand 保存为标准答案 → fix the answers → 保存标准答案 → 用所选模型再测.

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance with placeholder keys (both models selectable) and no standard answers (`标准答案（0）`).
- Mac viewport. Spec: `qa/e2e/journeys/j8-lab.spec.ts`. Run: `npm run verify:e2e -- --grep J8`.

- **Empty.** `/parent/lab` shows `标准答案（0）` and `还没有。识别一张照片后，在结果下面保存标准答案。`. `开始识别` is disabled.
- **Compare.** Pick `sheet-6.png` (preview `作业照片预览`) and click `开始识别`. The heading reads `逐题对比（全部一致）`, and the summary has 2 rows, each `5 题，1 题需确认`.
- **Standard answer.** Open `保存为标准答案`. `第 2 题孩子写的答案` is pre-filled `12`; change it to `13` and click `保存标准答案`. The page shows `标准答案（1）` and `数学 · 5 题`.
- **Accuracy.** Click `用所选模型再测`. The summary shows `80%（4/5）`, and 准确率汇总 has 2 rows at `80%`.

## Gotchas

- Both fake models return the same scripted reading, so a comparison is always `全部一致`. Accuracy comes only from the standard answer.
- 准确率汇总 shows the fake model ids (`fake-qwen`), because the label lookup uses the real model ids.
- Seen in the screenshots, not asserted: the 逐题对比 header columns do not line up with the body columns (an existing layout glitch).
- Standard answers and lab photos go into the instance's temp dataDir and disappear with it.
