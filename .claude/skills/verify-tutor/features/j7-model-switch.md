# J7 Parent switches the grading model

In 设置, the parent chooses which model reads the worksheet photos (批改作业) and which one makes practice and
explanations (出题和讲解), each with a thinking level. A change saves itself and applies to the very next request,
without a restart. 调用记录 shows which model handled each call.

## Sub-features

- `j7-switch` saves the 批改作业 model at once (`PUT /api/settings`, status `已保存，马上生效`) and keeps it after a reload.
- `j7-next-grade` grades the next check with the new model: the call ledger's newest `grade` row names it.
- `j7-record` shows the model per call in 调用记录, newest first, filterable by 用途 (`?purpose=grade`).
- Not driven yet: the 出题和讲解 slot, 思考 (effort), 测试 (ping), and the voice and other settings.

## How to get to it (user POV)

- 家长 → 设置 → 模型 → 批改作业（看照片） → 模型 dropdown.
- Then 检查作业 with a new photo; afterwards 家长 → 调用记录.

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance (grading starts at the default, Qwen). `npm run qa:serve` and the Playwright `webServer` start with
  `PLACEHOLDER_KEYS` (values `fake-…`), so both models are selectable. Every provider is injected, so the placeholders are never sent.
- Mac viewport (`test.use(MAC)`). Spec: `qa/e2e/journeys/j7-model-switch.spec.ts`. Run: `npm run verify:e2e -- --grep J7`.

- **Before.** `checkSheet(page, 'sheet-1.png')`. The newest `GET /api/usage/calls?purpose=grade` row has model `fake-qwen`.
- **Switch.** On `/parent/settings`, in the group `批改作业（看照片）`, select `DeepSeek Flash` in `模型`. The PUT body is `{ grading: { provider: 'deepseek', effort: 'low' } }`, and `已保存，马上生效` shows. After a reload the select still reads `deepseek`.
- **After.** `checkSheet(page, 'sheet-2.png')`. The page shows `答对 3 / 5 题`, and the newest grade row is `fake-deepseek`.
- **Record.** `/parent/trace?purpose=grade`: row 1 shows `fake-deepseek` and `批改作业`, and row 2 shows `fake-qwen`.

## Gotchas

- The grading cache is off by default (`cacheGrading`), so the same photo would call the model again; a different sheet after the
  switch keeps the two checks apart in the ledger. Find this journey's grade by `ts`, not by "newest row" (J6 grades on the same server).
- The setting persists in the instance. J7 on a reused instance (`QA_REUSE=1`) starts at DeepSeek and fails its first check, so start fresh.
- Fake models are named `fake-qwen` / `fake-deepseek` in records, while the dropdown shows the real labels.
- Red check done: grading hard-wired to Qwen in `backend/src/settings/brain.ts` makes J7 fail at step 4.
