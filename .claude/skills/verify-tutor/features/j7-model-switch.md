# J7 Parent switches the grading model

In 设置, the parent chooses which model reads the worksheet photos (批改作业) and which one makes practice and
explanations (出题和讲解), each with a thinking level. A change saves itself and applies to the very next request,
without a restart. 调用记录 shows which model handled each call.

## Sub-features

- `j7-switch` saves the 批改作业 model at once (`PUT /api/settings`, status `已保存，马上生效`) and keeps it after a reload.
- `j7-next-grade` grades the next check with the new model: the call ledger's newest `grade` row names it.
- `j7-record` shows the model per call in 调用记录, newest first, filterable by 用途 (`?purpose=grade`).
- `j7-profile` saves the learner profile (`年级`, `年龄`, `教材`, `老师要知道的事`) under 孩子和老师 and keeps it after a reload at 1280 and 390 px, showing only the Grade 1 pack until more packs exist. Failed saves show `保存失败` beside the field and keep typed values. After a failed save, leaving the field again sends the value even when it matches the last value the page knew. Correcting a field clears its message at the top. A rejected save shows the profile field's own Chinese message, or `没保存：<field> 的值不对` for any other server text.
- Not driven yet: the 出题和讲解 slot, 思考 (effort), 测试 (ping), and the voice and other settings.

## How to get to it (user POV)

- 家长 → 设置 → 模型 → 批改作业（看照片） → 模型 dropdown.
- 家长 → 设置 → 孩子和老师 → 年级 / 年龄 / 教材 / 老师要知道的事.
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
- **Profile.** At 1280×844 and 390×844, open `/parent/settings`, check `年级` has only `一年级` (`g1`), `年龄` is `7`, `教材` is `人教版`, and the privacy hint under `老师要知道的事` is visible. At 390 px, enter invalid age `70` and blur: it stays `70`, marks `aria-invalid="true"`, shows `请输入 5 到 12 的整数` in the viewport tied via `aria-describedby`, and sends no PUT. Then change `年龄` to `8`, `教材` to `北师大版`, and `老师要知道的事` to `看图比看字快，害怕计时。`, check each `PUT /api/settings` and no horizontal overflow, then reload and confirm all three values are kept.
- **Grade and save errors.** With two test packs, switch grade while an age save is pending and check that the grade request leaves the age alone. A failed age save lets the next grade change use the grade's usual age. Reloading also lets the next grade change set the usual age when the saved age is the old grade's usual age. Simulated save failures show the error beside the affected field. Correcting the age clears its matching message, including when returning to the saved age, and preserves an error for the daily limit.
- **Overlapping profile saves.** Hold the save for `怕黑`, type `怕黑，喜欢恐龙`, and release the first reply. The newer text stays in the field and saves on blur. Repeat for age and textbook, then reload and check all three values. For age and grade, let a newer save succeed before releasing an older failure and check that the success message and valid field remain. When the daily limit shows `请输入数字`, a successful age save also shows `年龄已保存，马上生效`. Holding the server reply for `视频小演示` while saving `年龄` `9` (and the opposite order) keeps each newer value on screen. A refused age (`70`) followed by a grade change sends only `{ grade }`, keeps `70` and its inline error, and shows `年级已保存，马上生效` without claiming the age was saved. A failed `年级` save gives the `<select>` the same red border as an invalid `<input>`.

## Gotchas

- The grading cache is off by default (`cacheGrading`), so the same photo would call the model again; a different sheet after the
  switch keeps the two checks apart in the ledger. Find this journey's grade by `ts`, not by "newest row" (J6 grades on the same server).
- The setting persists in the instance. J7 on a reused instance (`QA_REUSE=1`) starts at DeepSeek and fails its first check, so start fresh.
- Fake models are named `fake-qwen` / `fake-deepseek` in records, while the dropdown shows the real labels.
- Red check done: grading hard-wired to Qwen in `backend/src/settings/brain.ts` makes J7 fail at step 4.
