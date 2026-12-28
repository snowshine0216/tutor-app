# Follow-ups: own questions (T157) and snapshots (T158)

The parent decided on 2026-12-29 that review findings are written here and fixed after the feature tasks. A task with a finding under "Must fix before merging" is not merged until it is fixed. The list for the 今天 tab is `followups-today-and-worksheets.md` on its own branch.

## T157 add a question by hand (independent review of 4aced2c1, 2026-12-29)

### Must fix before merging

- [ ] F157.1 `tsc` fails in `web/src/dashboard/TopicTagPicker.tsx` (page can be undefined).
- [ ] F157.2 `qa/evidence/T157.yaml` has no H1 entry, so `evidence-files.test.ts` fails.
- [ ] F157.3 (STATS) A worksheet from two 只是收藏 questions with different topics is called 选中错题综合练习 in the prompt, and 练一练 says 根据刚才作业里的 2 道错题. `web/src/dashboard/selection.ts`.
- [ ] F157.4 (CALC) Full-width digits skip the calculator: ３＋４＝ with 9 marked 做对了 is saved, and a correct ７ for 3+4= is refused. `cleanExpr` in `shared/src/verify.ts`. 编辑 had this before.
- [ ] F157.5 (KEEP, the reviewer was unsure) Above 5,000 rows a 只是收藏 row pushes a homework row out of 答题记录. The limit in `listAttemptsWithSaved` counts added rows.
- [ ] F157.6 (PAGE) Enter in the topic search saves the question without its topic.
- [ ] F157.7 (PAGE) Typed text is lost without a word: ＋ 添加题目 while 编辑 has unsaved text; a filter change or refresh while the server is away replaces the whole page; reload or the menu asks nothing.
- [ ] F157.8 (PAGE) After a lost answer and a changed text every 保存 says 该题目编号已被占用。. The first version is stored, 取消 says it is not, and the list is not refreshed.
- [ ] F157.9 (PAGE) Failed to fetch is shown in English, also in 编辑.
- [ ] F157.10 (PAGE) After page 2 of the topics, another 科目 shows an empty list.
- [ ] F157.11 (PAGE) Keyboard focus does not go into the form, not to 不保存就关闭吗？, and is lost after closing.
- [ ] F157.12 Tests missing: all or nothing when saving, a retry with other topics, a deleted number, photo clean-up for 只是收藏, a change of only the kind, the double tap.
- [ ] F157.13 `npm run eval -- practice` has not run on this change of the prompt code. It must pass before merging.

### Can wait

- [ ] F157.14 Adding while on page 2 of the list says 已添加 without showing the row.
- [ ] F157.15 编辑 while an empty add form is open needs a second tap.
- [ ] F157.16 The 知识点 filter does not offer a topic that only 只是收藏 questions have.
- [ ] F157.17 With follow-up questions switched on, a wrong answer in 拍照读题 to a question already added updates that own question instead of making a homework row.
- [ ] F157.18 J21 and the feature file do not cover changing the kind or a worksheet with 只是收藏 questions.
