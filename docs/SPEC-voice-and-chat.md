# SPEC: hold to talk that works, and a tutor that answers (T189 to T191)

**Status: approved by the parent on 2026-12-31** (decisions in section 6). agy Gemini Helium High implements, Codex gpt-6.3-astra Medium reviews, the coordinator judges the findings. Checked against `origin/main` `ccc50cdb`. Plan: [plan-voice-and-chat.md](../tasks/plan-voice-and-chat.md).

## 1. What is wrong

The parent, on the iPad, 2026-12-31: holding 按住说话 never records and always says 说话时间太短; follow-up questions are never answered, the old question is repeated.

### Voice

| | Cause | State |
|---|---|---|
| V1 | The microphone opens only when she presses. Letting go before it is ready gives 说话时间太短, however long she held (`onRelease` in `ptt-state.ts`) | reproduced: held 5 s, "too short" |
| V2 | A recording without any sound data gives the same words (`sendAudio` in `usePushToTalk.ts`), so a dead microphone looks like a short press | read in the code |
| V3 | Each press makes a new audio context inside `pointerdown`. For a finger, the HTML standard does not count `pointerdown` as a user action, only `pointerup` and `touchend`. Safari then probably leaves the context asleep and no sound data arrives. This would explain "never" | likely, **not proven on an iPad** |
| V4 | The journeys send made-up pointer events to desktop Chrome with a fake microphone, and T176's iPad check was left for after the merge | read in the code |

### Chat

| | Cause | State |
|---|---|---|
| C1 | 帮我读懂 is a fixed script of six steps. In step 1 anything she says that is not a known pattern only moves the script on. "你好" and "为什么呀" both get "2-digit number 是什么意思？" | reproduced |
| C2 | "……什么意思" goes to a model that sees one word and no chat, and is told not to explain the whole question. "这整句话是什么意思" is sent as if it were a word | reproduced |
| C3 | When that call fails, she gets 这个词我们一会儿一起看 | reproduced; why the call for "digit" failed is unknown |
| C4 | Code adds the old question to every reply, and asks it again after 8 silent seconds | reproduced |

The model is not the limit. The script around it is.

## 2. Voice like WeChat (T189, 检查作业 and 拍照读题)

1. The tap on 帮我读懂 or 讲给我听 asks for the microphone and starts one audio context. Both stay ready while the talk is open. A press records at once.
2. Sound outside a hold is thrown away in the page and never sent. The microphone closes when the talk ends, the page is hidden or she leaves.
3. The button is as wide as the chat. While she holds: a large panel with moving sound waves and 松开发送 · 上滑取消; red with 松开取消 after sliding up; a countdown in the last 10 of 60 seconds.
4. Letting go shows a green "…" bubble at once, then her words.
5. She can hold while the tutor speaks or thinks. The tutor's voice stops and her words are answered next.
6. 说话时间太短 appears only for a hold under 0.3 s, measured from the press. A microphone that was still opening, one without permission and one that gave no sound each have their own words, and the last one is opened again.
7. A failed recording writes one log line: hold time, sample count, audio state. No sound and no words.

Not the same as WeChat: her bubble shows her words, not a sound clip to play.

## 3. A tutor that answers (T190, 帮我读懂)

1. **The words come first.** The talk opens with **every** word or phrase in the question and its options that a child at her level would not know, each with its Chinese, and explains them. Her level is the learner profile (today Grade 1). The limit of four words goes; words she knows (birds, are) stay out. A word that is the answer still stays out. Then: 哪里不明白？随便问我。
   The photo call picks these words, so its prompt names the grade and the limits rise in `keepKeyWords`, `reading-parse.ts` and `reading-fields.ts`.
2. Everything she types or says goes to one model call with the question, its options, key words and meaning, and the last 20 messages. The reply answers **that** message.
3. She may ask anything: one word, the whole sentence, why, how to do it, or something else. 
   **The whole meaning:** not in the opening. When she asks for it (这整句话是什么意思, 告诉我整句的意思) or still does not understand after the words (我还是不懂), the tutor says it, all of it, in that reply.
4. No fixed steps, no step dots, no old question added to a reply, no 我在这儿 in hold-to-talk mode.
5. 我不懂 is sent as her message. The first one gets a simpler explanation of what was just said, the next one the whole meaning. 再说一遍 repeats the last reply. 结束 stays.
6. When the call fails: 我刚才没连上，再发一次好吗？ with 再试一次, which sends the same message again. When the whole meaning was asked for and the call fails, giving the stored checked meaning stays as it is.

What stays, because it is in CLAUDE.md or protects her homework:

- Kind and short, Chinese by default. English questions follow the English rule. Two questions in one reply are allowed.
- Sums in a reply are checked by the calculator before she sees them.
- She can ask how, and gets help step by step. The final answer to this question is not handed over (decision 2). Code checks this. One failed check asks the model again; a second one says: 答案你来算，我陪你。先告诉我你算到哪一步了。 The check is a safety net behind the prompt; the recorded talks show how often the real model gives an answer away.

## 4. The same for 讲给我听 on 检查作业 (T191)

Steps and right or wrong stay with the code and the calculator there. Questions and other talk get a free answer with the chat as context, without the old question added. Starts after the parent has tried T190.

## 5. Replaces

- SPEC-read-understand: the six steps of section 2, "the whole meaning is never shown or said before step 5", and HOLD and FLOW in section 7.
- SPEC-talk-push-to-talk: opening the microphone at the press.

The guards on these rules change. The agent prepares the entries in `qa/src/guards/changes.ts`; the parent commits them.

## 6. Decisions of the parent (2026-12-31)

1. The microphone stays ready during a talk: yes.
2. Looser than today. Start with the words above her grade; say the whole meaning when she asks or still does not understand. The parent did not speak about the final answer to the exercise, so it keeps today's rule: it is not handed over.
3. A paid recording of the new chats, at most ¥2: yes.
4. The same ¥2 also covers recording the long-page eval again, because the photo prompt changed: yes.
5. Merge T189 and T190 once a review finds no critical issue; the trial on the iPad follows (2027-01-01).

## 7. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| HOLD | a hold of 0.3 s or more never says 说话时间太短, in every order of press, microphone ready and release | unit |
| SLEEP | in a browser whose audio stays asleep on a finger's `pointerdown`, the first hold is recorded and sent; the same test fails on `ccc50cdb` | ui |
| QUIET | no sound from outside a hold is sent, and the microphone is closed after end, hide and leave | unit |
| PANEL | panel, cancel, countdown and "…" bubble work at 1280 and 390 pixels in both places | ui |
| ANSWER | the messages from the parent's screenshot, "你好" and "为什么呀" reach the model with the chat before them, and no reply has an old question added | unit |
| WORDS | the opening shows and explains every word the photo call marks as above her grade, more than four too, and never the answer; the photo prompt names the grade of the profile | unit |
| MEANING | the whole meaning is not in the opening, and is in the reply when she asks for it or says 我不懂 a second time | unit |
| FAIL | a failed call shows the retry line, and 再试一次 sends the same message | unit |
| SAFE | a wrong sum or the final answer never reaches her | unit |
| EVAL | at least 24 recorded chats, each with two or more follow-up questions, pass the code checks in the replay | eval |
| IPAD | the parent holds, speaks and gets an answer to three follow-up questions in a row on the iPad | human |
