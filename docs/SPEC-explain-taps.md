# SPEC: remember which questions she needed explained (T146)

Part of [finish the worksheet first](../tasks/plan-finish-first.md). The parent asked for it on 2026-12-26 and agreed on 2026-12-27 that it is counted apart from mistakes.

**Why.** When she taps a button in 拍照读题 to have a question explained, that is useful to know: she could not read or start it alone. Today only help requests,
wrong answers and 记为待复习题 leave a trace. It is not a mistake, so it must never lower her accuracy.

## 1. What counts

| Tap in 拍照读题 | Counts |
|---|---|
| 看整句意思 (the step opens) | yes |
| 听讲解 inside that step | yes, for the same question |
| 听中文题意 on a maths question printed in English | no. That is how such a question is read to her today |
| 读题目和选项, reading one option, 听讲解 on a knowledge point, 下一题 | no |

- **One question counts at most once per photo reading**, however often she taps. The same question on a new reading counts once more. This is how repeated misses are counted
  today, and replaying the sound does not inflate the number.
- Going back with 上一步 to a meaning step already counted adds nothing.
- The page sends the tap and carries on. Reading aloud and the next step never wait for it, and a failure shows nothing to her. After a failure the next tap on that question tries again.

## 2. What is stored

A new table by a new migration (append only, safe to run again after a downgrade): one row per question with subject, question text, times explained, first and last time, and a second
table of the readings already counted, so that a repeated request (or two tabs, or a restart in between) cannot count twice. **Nothing is written to `attempts`** or its statistics.

- The same explained question is recognised with its own rule: the wording may differ a little, the numbers may not. Numbers inside brackets with words (`（每个3元）`) and written-out numbers, Chinese and English, count. Editorial notes in brackets (`（第3题）`, `（5分）`, a page number) do not split the same question, and neither do harmless words such as 一共, 一样, 一边 and "one of". Different minus, times and equals signs count as the same sign, also in a very short question. The place of a blank and of brackets in a calculation counts: `9－（ ）＝4` is not `（ ）－9＝4`. In 语文 and English a word in brackets counts, because it is often the exercise itself (`给（木）字组词`). A question with a picture is the same only on the same photo
  or figure, as for mistakes. 语文 and English explained questions match only when the cleaned text is equal, while mistakes still use the older `sameItem` rule.
- When a question is counted, every position on that reading's page that holds the same question is recorded, so a late request for another position of the same question cannot bring a deleted row back or add to a newer row.
  **Limit while figures are off** (`FIGURES_ENABLED`, off today): the app is then not told that a question has a picture, so two pictures under the same or nearly the same sentence count as one question,
  as they already do for mistakes. The parent accepted this on 2026-12-27. It ends when the parent turns figures on.
- `POST /api/read/explained` `{ id, n }` → `{ saved: true, count }`. An unknown or expired reading gives 404 `expired`; a question that is not on the page gives 404, a page without questions
  422 `no_questions`, as `/api/read/review` does. The question text comes from the server's own copy of the page, never from the browser. It works with the follow-up switch on or off and makes no
  model call.
- Only the text is stored, no photo and no answer key.

## 3. What the parent sees in 学习情况

- An answer record of the same question shows the tag **听过讲解 N 次** beside 错 N 次. It is found when the list is read, so a question explained on Monday and checked on Tuesday gets it.
- A new part below 答题记录, **听过讲解的题**: question, subject, last day, times, newest first, with the subject and date filters of the page and its own pages of 20. The page number stays in the address after a reload (`explainedPage`), as the other parent lists do, without changing the page number of 答题记录. Each row has 生成练习单 (the same
  practice start as 记为待复习题 uses) and 删除 with the same confirmation style. Empty: `还没有听过讲解的题。`
- 学习情况 must show this part even when there are no answer records yet.
- `做过的题`, `正确率`, `近 14 天学习天数`, `最需要练`, the weakest skills, and what the voice tutor is told about her stay exactly as they were.
- Deleting an answer record keeps the explained question, and the other way round.

## 4. Later tasks

T151 will replace 看整句意思 with a short talk. It will call the same endpoint, so the count goes on. Do not prepare anything else for it.

## 5. Feature map and journey

A new journey **J20 explain taps** with its `features/` file and README entry, at 1280 and 390 pixels: read a photo, tap 看整句意思 and 听讲解 twice, see one count in 学习情况; read the
photo again, tap again, see 2; the accuracy numbers do not change; 生成练习单 opens practice for it; 删除 removes it. No console errors.

## 6. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| COUNT | each row of section 1 behaves as written, once per question and reading, also for repeated, parallel and late requests | unit |
| APART | no tap changes `attempts`, its statistics, the summary, or the learner text given to a model | unit |
| SAME | reworded text is the same question, other numbers or another picture is not | unit |
| ROUTE | the errors, the server-side text and the switch behave as in section 2 | unit |
| STORE | the migration runs on an existing database, twice, and keeps all rows | unit |
| QUIET | a slow or failing request neither delays nor changes what she sees and hears | unit |
| SHOW | the tag, the list, its filters, pages, 生成练习单, 删除 and the empty text work as in section 3 | unit |
| PAGE | J20 passes at both sizes | ui |
| H1 | the parent agreed that explain taps are recorded and counted apart from mistakes | human |
