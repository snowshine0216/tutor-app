# T146 todo ([spec](../docs/SPEC-explain-taps.md))

- [ ] **T146 Remember which questions she needed explained**
  - Accept: COUNT Each row of section 1 behaves as written, once per question and reading, also for repeated, parallel and late requests (unit); APART No tap changes `attempts`, its statistics, the summary, or the learner text given to a model (unit); SAME Reworded text is the same question, other numbers or another picture is not (unit); ROUTE The errors, the server-side text and the switch behave as in section 2 (unit); STORE The migration runs on an existing database, twice, and keeps all rows (unit); QUIET A slow or failing request neither delays nor changes what she sees and hears (unit); SHOW The tag, the list, its filters, pages, 生成练习单, 删除 and the empty text work as in section 3 (unit); PAGE J20 passes at both sizes (ui); H1 The parent agreed that explain taps are recorded and counted apart from mistakes (human)
- [x] Migration and storage, once per question and reading. Implemented and tested by T146.
- [x] Route
- [x] The page sends the tap and never waits
- [x] Tag, list, filters, 生成练习单 and 删除 in 学习情况
- [x] J20, `features/` file, README entry, feature map
- [ ] Review, full verify, independent grade

Follow-ups from the early review (2026-12-29), fixed after the finish-first tasks:

- [ ] `小红多3支` and `小红少3支` in the same story count as one question; so may other word problems that differ in one word with the same numbers
- [ ] `12‐5` with the rare hyphen U+2010, `one of the balls` / `a ball`, and `比一比` / `比比` count as two questions
- [ ] Tests: the explain tap of a later question on the page, statistics after a second explanation, and photos counted in another order than their dates

From the independent grade (2026-12-29):

- [ ] Equal maths questions written differently count as two: `3+4` / `3+4=`, `[ ]` / `□`, `(3)+5=` / `3+5=`, `○` / `( )`, `（1）5+3=` / `（2）5+3=`, `看图列式计算` / `看图列算式`
- [ ] An empty 学习情况 lost the text that tells a new parent what to do first (`还没有记录。检查一次作业或做一组练习后…`)
- [ ] The browser's Back button can drop `page=2` of 答题记录 after a filter change (seems older than T146)
- [ ] Tests: leaving a knowledge point is not a tap, a filter change resets `explainedPage`, an out-of-range `explainedPage`, two page corrections at once, the order without a subject filter, a position that already matches another question
