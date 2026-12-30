# T149 The teaching talk, part 1: plan, engine and eval

Spec: [SPEC-teaching-talk](../docs/SPEC-teaching-talk.md), approved by the parent on 2026-12-27. This PR changes nothing she can see. Part 2 (the page and the voice: CARDS, HIDE, TALK, H2) is its own task, T155; the T155 entry will be added to `tasks/acceptance.yaml` when T155 starts.

- [ ] **T149 The teaching talk: plan, engine and eval**
  - Accept: FIND R1 to R5 happen at the moments in section 3, and a failed or slow search never stops the talk (unit); PLAN a plan with a false calculation, a wrong end or an early answer never reaches her, except for the known limit below (unit); STEP every row of the table in section 4 behaves as written (unit); EVAL the 28 talks pass every code check in the replay, reported for each kind of question (eval); CHECKS each check of the eval fails on a talk that breaks it, and `npm run verify` refuses an incomplete replay (unit); H1 the parent approved the spec before any code (human).
- [x] Plan: prompt, reply shape, checks, one retry, then the written explanation
- [x] Engine: steps, her answers, questions, interruptions, the end
- [x] Looking again in her notes, at most 4 seconds
- [x] Eval: 14 questions, scripted children, code checks, replay and report for each kind
- [x] Three draft cards: T-lead, T-answer, K-use (approval and labelling moved to T155 per parent decision 2026-12-27)
- [ ] First recording (paid, waits for the parent's yes, cap ¥2)
- [ ] Review, full verify, independent grade

- [x] **T155 The teaching talk on 检查作业** (merged as #66)
  - Accept: HIDE the answer display, answer field and character help wait for reveal, and the recap line follows the last step (ui), TALK the voice and typed talks work at 1280 and 390 px with follow-up off (ui), CARDS the parent approves and labels the three cards (human), H2 the parent and child try a talk by voice (human).
  - [x] Slice 1 implements typing, tap controls and read-aloud.
  - [x] Slice 2 adds microphone input and interruption, with J28 covering both widths with follow-up off.
  - [x] Parent approved T-lead, T-answer and K-use on 2026-12-29, wording unchanged.
  - [x] Labels for the three cards. T-lead is now 1.1 and K-use 2.0, approved by the parent on 2026-12-29.
  - [x] The family voice trial, second try, 2026-12-29.

## Follow-ups

- B8: A hint of 75 or more characters can make a 96-character spoken line.
- Non-blocking 2: Confusion at the English recap still gets an English reply.
- Non-blocking 3: An English-only Chinese fallback can pass plan validation.
- Non-blocking 4: A Chinese maths speaker statement can pass in English.
- Non-blocking 5: Maths in English can ask about a key phrase before explaining it in Chinese.
- Non-blocking 7: Duplicate child delivery can advance once and charge a miss on the next step.
- Non-blocking 8: Replay can ignore unused calls at the end of a recording.
- Non-blocking 9: The same-turn lookup check accepts an unrelated query.
- The English worked example's `雪摸起来很冷。` should become a line that names the key, at the next paid recording, because it changes the prompt.
- The replay's review table shows `—` for a step whose own clue was filtered out. It should name the fallback clue she would hear (`qa/src/evals/teach/report.ts`).
- Plus or minus can still be misread in trick wordings: things taken and brought back (又都飞回来了), another number of the sum asked for (先告诉我哪个数大), one kind out of two (一共有几朵红花), counting with the start (首尾都算). A right plan is then refused, asked for once more, and after that she gets the written explanation. Found by the reviewer of 2026-12-30: 108 of 333 questions written to break the rule.
- A reply the recogniser repeats after a comma ("7比较大，7比较大") is asked again; after a full stop it is read once.
- From the T-lead labels, for the next planner prompt and paid recording: in a word problem she should choose plus or minus before the calculation (birds, pears); she should split the teen number herself (ducks, 14 into 10 and 4); and a question must not state what the next one asks (林, 左右并排).
- From T-answer x03: “为什么不用 3 减？” asks why not subtract from the 3. The speaker explained why not subtract 3.
- From the family voice trial of 2026-12-29: she waited about 40 seconds for the lesson, because the first plan took 27 seconds and was refused, and the second took 15. Make planning faster, or say something useful while she waits.
- From T155's review: the same check open in two tabs shares one talk, so an answer in one tab moves the other on.
- From T155's grade (30 December 2026): her words in a talk are kept in the trace records of `teach-speak` and `teach-read`, and go to Phoenix when it is on, as with the voice chat. `privateText` in `backend/src/brain/call.ts` would leave them out.
- From T155's grade: 看答案 during 备课 shows the answer, but then 讲给我听 stays disabled and 再讲一次 is missing.
- From T155's grade: a model reply with the answer inside `error_type` puts the answer in the page's data (`check-view.ts`), not on the page.
- From T155's grade: the J1 guide still says the explanation request starts while she confirms. It starts after.
- From T155's review: the same `/api/attempts` request sent twice saves the attempts twice. This was so before T155.
- The nightly full check on GitHub fails in its mutation step on main (28 and 29 December 2026, before the talk engine was merged). The cause is not known yet.

## Known limits

Accepted by the parent on 30 December 2026. These are not follow-ups.

- Plus or minus in a word question is judged only in sure forms (`shared/src/teach/question-asks.ts`, `giving.ts`), fewer than half of everyday questions, and a story that asks “一共” only when two named children each have some. In the others a wrong operation in a plan is not caught by this check. Tutor steps such as “从 10 里减去 5，得几？” or “4 拆出 1，还剩几？” are among them.
