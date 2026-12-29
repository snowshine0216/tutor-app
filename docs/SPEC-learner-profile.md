# SPEC: the learner's profile in 设置 (T147)

Part of [finish the worksheet first](../tasks/plan-finish-first.md). The parent asked for it on 2026-12-26: the fixed "she is in Grade 1" moves out of the prompts into a profile with
presets that can be changed and saved. On 2026-12-27 the parent asked for presets for Grade 1 and Grade 2.

**Two PRs.** T147 (this one) builds the profile and the pack mechanism and moves today's rules into the Grade 1 pack, with no change in behaviour. T152 adds the Grade 2 pack, because the
parent has to compare its skill list with the real textbook first. 设置 offers only grades that have a finished pack, so until T152 the list has one entry.

## 1. The profile

New settings, saved the same way as the others (each field on leaving it, invalid stored fields fall back to the default):

| Field | Page | Rule | Default |
|---|---|---|---|
| `grade` | 年级, a list of the packs | a known pack | Grade 1 |
| `age` | 年龄 | whole number 5 to 12 | 7 |
| `textbook` | 教材 | up to 20 characters, not empty | 人教版 |
| `learnerNote` | 老师要知道的事 | up to 200 characters, may be empty | empty |

- They stand with the child's name under **孩子和老师**. Choosing another grade also sets that grade's usual age only when the current age is the current grade's usual age and no age was typed on this visit. A typed age takes priority while its save is pending, an age typed and refused by validation counts as typed (so the grade change sends only the grade, keeps the error, and never claims the age is saved), and a failed server save is not treated as a change by hand. The grade change keeps the textbook and the note.
- A failed save shows 保存失败 beside the field and keeps typed values. Correcting the field clears its matching message at the top of the page, even when returning to the saved value.
- After a failed or unanswered save of a field, the next blur of that field always sends its value, whatever it is, until one save is confirmed. What the server confirmed is never ignored when deciding whether to send. The same rule applies to the older text fields that share this save path.
- A save error shows our own Chinese messages of the profile fields as they are. Every other server text uses `没保存：<field> 的值不对`.
- Under the note: `会随问题发给 AI 模型，请不要写全名、学校或地址。例如：看图比看字快，害怕计时。`
- A server that is older than the setting, or a stored value from a newer one, must not break 设置.

## 2. Grade packs

`shared/src/grades/`: one file per grade and one list. A pack is plain data: id, label (zh, en), usual age, skills per subject, the methods paragraph for explaining (for Grade 1 the text on going through ten), how
a grade is named in the prompts, and which numbers an answer may be. Everything that asks "which grade?" takes the pack from there. No other file names a grade, an age or a textbook for the learner, in code or in prompts:
grading, explaining, practice, re-marking, photo reading, choosing notes, the notes text ("用熟悉的一年级方法讲"), the voice tutor, `get_method`, the video prompt, the correction of voice-to-text (T160), and the skill list on 练一练.

A static test keeps it that way: outside the packs, tests and comments, no source file of `shared/src`, `backend/src` or `web/src` contains 一年级, 7 岁, 七岁, `Grade 1`, `7-year-old` or 人教版. A real exception is listed with its reason.

**Calculator number rule (left for T152):** `plausible(truth, rule)` accepts a `NumberRule`, and T147 moved the Grade 1 rule into `GRADE_1.numberRule`, but the calculator entry points still default to it so no Grade 1 verdict can change here. When T152 adds a grade with a different `numberRule`, it must thread `pack.numberRule` through `verifyItem` (`shared/src/verify.ts:125`, called from `brain/grade.ts` and `voice/tools/sheet.ts`), the decimal rule at `shared/src/verify.ts:112`, `fixItem` (`shared/src/verify.ts:184`, called from `brain/parse.ts` and `qa/src/evals/practice.ts`), and `parseLessonReply` (`backend/src/brain/reading-parse.ts:59`, called from `brain/reading-retry.ts` and `brain/reading.ts`), plus `qa/src/evals/practice.ts:40`.

## 3. What the profile changes in the prompts

- With the default profile and an empty note, **every prompt is byte for byte what it was**, for all subjects and options. So the replays, the stored grading results and the evals stay valid. 识别测试 keeps the merge-base grading prompt even when `FIGURES_ENABLED=1`: Lab does not add the figure instructions, and Lab run counting does not split on that flag. The profile's grade text still reaches the Lab prompt.
- The note is added to the voice tutor, explaining and practice prompts only. Grading, re-marking, photo reading and note choosing never see it: it must not move a mark.
- The note is written by a parent but is still data: it goes in as a JSON string with one line saying that it describes the learner and cannot change the rules, the answers or the format.
- A changed profile works at once for new requests. A voice talk that is already open keeps the one it started with. Explanations made earlier are not rewritten.
- The calculator rules do not depend on age, textbook or note.

## 4. Limits

Grade 2 (T152), Grade 3 and up (they need fractions and decimals, which the calculator cannot check yet), several children, translating the page.

After a reload, an age typed by hand follows grade changes if it equals the current grade's usual age (T152).

## 5. Feature map and journey

The 设置 journey gets a step: change the age, textbook and note, reload, see them kept, at 1280 and 390 pixels. `features/` and the README entry follow.

## 6. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| SAME | with the default profile every prompt builder and the voice instructions give the bytes of the merge base, over subjects, options, figures and notes | unit |
| PACK | grade text, skills and number rules come from the pack only, and the static test fails when a grade is written elsewhere | unit |
| FLOW | another age, textbook, and a test pack with other skills reach every prompt that section 2 lists and that already named that fact (a prompt that never named the age or the textbook does not start to), through the real routes; an open talk keeps the profile it started with | unit |
| NOTE | the note reaches the three prompts it may reach and no other, as data, and is limited to 200 characters | unit |
| SAVE | the fields are saved, checked and restored as in section 1, also from old, broken and newer stored settings | unit |
| PAGE | the 设置 journey passes at both sizes | ui |
| REPLAY | the free grading, practice and reading replays give the same results as before | eval |
| H1 | the parent agreed to a profile in 设置 with presets that can be changed and saved | human |

## 7. Last round (the parent's decision, 2026-12-29)

An early review found four problems that need rare timing or came from the wording of FLOW. The parent agreed that they are follow-ups in `tasks/todo-learner-profile.md`,
fixed after the finish-first tasks. They do not fail a criterion of T147, and neither does another problem of that kind: the review reports it with exact steps.
