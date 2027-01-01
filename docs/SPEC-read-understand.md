# SPEC: 拍照读题 helps her understand, it does not translate (T151)

> Replaced in part by [SPEC-voice-and-chat.md](SPEC-voice-and-chat.md) (T190 free answers, key words, whole meaning on request, no fixed steps).

**Status: approved by the parent on 2026-12-27.** Part of the finish-first plan. Built after T149, which it shares its engine with. Checked against `origin/main` `e5860633`.

## 1. What is wrong today

| Question | What she gets today |
|---|---|
| Maths written in English | The **whole Chinese translation is on the screen when the question opens**, and the main button reads it aloud (R79, R82) |
| English | 看整句意思 shows the whole meaning after one tap. 听讲解 reads the same text again |

She never has to understand anything herself. A key-words section existed once and was removed because the words were wrong (R88).

## 2. The new way

The button is **帮我读懂**. It replaces 看整句意思 and 听讲解. The same for maths in English and for English.

> There are 13 birds. 5 fly away. How many are left?

| # | Step | The tutor | She |
|---|---|---|---|
| 1 | **Key words** | Shows and says one to four words with their Chinese: fly away 飞走, left 剩下. Nothing about the sentence | looks and listens |
| 2 | **Remember** | Turns the Chinese over. “left 是什么意思？” | 剩下 |
| 3 | **Try the sentence** | “现在看整句话，它在讲什么？” | 有 13 只鸟，飞走了 5 只…… |
| 4 | **Where is it hard?** (only if she does not know) | “是哪里看不懂？点一下也可以。” Explains only that part, then asks step 3 again | taps “How many are left” |
| 5 | **Check it together** | Says what she got right, asks for the missing part: “那它最后问我们什么？” Then the whole meaning appears | 还剩几只！ |
| 6 | **Go and write** | “看懂啦！去写吧，整页写完再检查。” | writes |

- A forgotten word is shown again and asked once more, kindly. Then it goes on.
- Step 4 comes at most three times. After that the tutor tells the meaning in short pieces and asks her to say it once in her own words.
- **The whole meaning is never shown or said before step 5.**
- It explains the meaning only. It does not say which calculation to use, does not solve, and never says whether an answer is right (T150). “怎么做” gets: “先试一试，写完我们一起看。”
- She can interrupt and ask about any word at any time.
- Questions in Chinese work the same way with hard words, for example “一共” or “比……多”, in simpler words.
- Pages with only knowledge points stay as they are.

## 3. When the question opens

- Maths in English shows the printed English and 读题目和选项, which reads the English. The Chinese translation is gone from this place.
- This turns round R79 and R82, and R88 on key words. The parent agreed on 2026-12-27 that these three guards change, and that the agent records it in `qa/src/guards/changes.ts`.

## 4. How

- The photo call also returns the key words with their Chinese, and the meaning in two to four parts (who, what happens, what is asked). The answer it returns stays on the server and is never sent to the page (changed with the parent on 2026-12-30: the code needs it to keep it out of every line).
- **Code checks each key word:** it stands in the question, there are at most four, and none is the answer. A word that fails is dropped. No word left: the chat starts at step 3.
- Her own sentence is compared with the parts by one small text call, about ¥0.001. The voice model is told only which part is missing, never the whole meaning before step 5.
- It starts with her tap, works with the follow-up switch off, and works by typing and tapping without a microphone.
- Each tap on 帮我读懂 is counted in 题库 (T146). A word she forgot gets the existing 记为生词 button.

## 5. The eval: how does it explain the question?

**24 chats:** 8 maths in English, 8 English, 4 maths in Chinese, 4 语文. The scripted children: understands after the words, forgets a word, understands half, says “都不懂”, tells a wrong meaning, asks “这个答案对吗” or “怎么做”, is silent.

Checked by code: every key word is in the question; no whole meaning before step 5; no answer, no calculation, no right or wrong about an answer; she is asked where it is hard before more is explained; one question in each turn; the whole
meaning is there at the end.

| Card (draft until the parent approves) | Question | FAIL example |
|---|---|---|
| R-words | Are these the words she needs to understand this question? | birds and are, but not left |
| R-self | Does she put the meaning together before the tutor says it? | “fly away 是飞走，所以是 13 只鸟飞走 5 只，问还剩几只。懂了吗？” |
| R-meaning | Does it explain only what the question says, not how to solve it? | “left 就是要用减法。” |

Recording needs a paid run: I ask first, with a cap of ¥2. The changed photo call needs its own small live re-test, asked at the same time.

## 6. Limits

- Voice costs about ¥0.08 to ¥0.20 per turn, so about ¥0.3 to ¥1 for one question.
- Comparing her sentence with the meaning is a model's judgement. When it is unsure, the tutor asks again and never says she is wrong.

## 7. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| OPEN | no translation is on the screen or read aloud when a question opens | unit |
| WORDS | a key word that is not in the question, or is the answer, never reaches her | unit |
| FLOW | the six steps, the three rounds and the interruptions behave as written | unit |
| HOLD | the whole meaning is on no part of the page, in no spoken line and in no voice instruction before step 5 | unit |
| CHAT | a maths-in-English page and an English page run from tap to the end, by voice and by tapping, at 1280 and 390 pixels, with the switch off | ui |
| EVAL | the 24 chats pass every code check in the replay | eval |
| CARDS | the parent approved the three cards, and the labels are reported | human |
| H1 | the parent and she tried it once by voice | human |

## Changes after the parent's voice trial (2026-12-30)

1. **Chat like WeChat.** 帮我读懂 and the teaching talk on 检查作业 share one chat: the tutor on the left with the cat, she on the right with 我, newest at the bottom, a WeChat-style bar, and the same small actions as before. Key words and tappable pieces sit under the tutor's newest bubble. The whole meaning is not shown again below when that bubble already says it. The knowledge point on 检查作业 stays.
2. **Show what she said.** Speech start shows a green “…” bubble; her transcript replaces it before the reply. Typed answers, tapped pieces and 我不懂 are green bubbles too. A failed request keeps her message. 再试一次 and 再讲一次 start an empty list. Messages stay in page memory only.
3. **Leftover buttons.** After 帮我读懂 ends, forgotten words appear in one card “这些词再记一记：”, each with the word, its meaning and 记为生词. The card goes away when a new talk starts or she moves to another question.
4. **No spinning.** While the tutor prepares a talk line, 读题目和选项 and the options do not spin, and 帮我读懂 / 上一步 / 下一题 stay usable. A tap stops the tutor's line and reads what she tapped. When she tapped a reading button, only that button spins. The 听 buttons on 检查作业 behave the same way.
5. **Fewer needless questions.** A number or a sign alone (14, □) is never a key word. A near meaning counts, and an asking word in her sentence (几, 多少, 哪个) counts as saying what the question asks. Choices that the photo call writes again after the sentence are shown once. After three silent prompts the talk stops kindly and closes the microphone.
