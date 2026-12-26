# T128 Knowledge notes only when Tutor explains

Status: first version (83c46c0) accepted by the parent on 2026-12-25 ("accept"). Added after reviews (4fe7ef0) and accepted by the parent on 2026-12-26 ("Agree, committed"): the details of N4, N5 and N6, and the limits after the fourth. The changes after the last review (d49d8d1) added to N3, N5 and N6 and set limits on repeated picks, replies after a stop or after code answered, and typed follow-ups. The parent accepted these changes on 2026-12-26 ("agree, committed"). Tasks: [todo-notes-when-explaining.md](../tasks/todo-notes-when-explaining.md). Fixed after a further review on 2026-12-26, within the accepted rules: nine small defects (typed or spoken help question saved as an answer, stale practice verdict, lost answer after a failed save, late move, parentheses, question number of a typed note, overlapping typed replies, silence warning after a stop, length of spoken notes). After one more review on the same day, four more within the accepted rules (help questions taken as an unclear answer, questions about which word to choose, help questions recorded on 说话, spoken numbers in parentheses); two limits added. The parent chose on 2026-12-26 ("A") to keep the keyword note after a failed pick and to correct N4. A request for help on a missing-letter question by voice now reaches the tutor (found by the independent grade of 2026-12-26).
Replaces the photo-page rule of T111 (criterion PHOTO, guards R241.1 and R251.2). The note picker itself does not change.

## 1. Problem

拍照读题 puts the newest 20 notes of all subjects into the prompt that only copies the page. In the 20 latest calls on the Mac that was about 6,400
of 8,300 characters. The live voice chat loads up to 20 notes when it opens, before she asks anything.

## 2. The rule

**Reading never gets notes. Explaining one question gets the notes of that question (at most two), or none.**

| Moment | Notes |
|---|---|
| 拍照读题, photo to text | Never. `readPrompt` and `readLesson` have no parameter for them |
| Typed follow-up that asks how to do it or why, or says she does not understand or does not know, or a wrong answer, when the model writes the reply | Of that question |
| Typed follow-up: what a word, a sentence or the question means, how it is read, a translation, reading aloud, "did you mean", a right answer, every scripted reply | Never |
| Live voice, 拍照读题 and 说话: opening, a new photo, another question on screen | Never |
| Live voice: `check_answer` or a practice `record_attempt` says wrong (maths on 拍照读题 excepted: there she only hears right or wrong) | Of that question, in the tool result |
| Live voice: she asks how to do it, or does not understand an explanation | Of that question, through the new tool `get_method` |
| 检查 and voice homework explanations | As today (T111) |

## 3. How

| # | Decision |
|---|---|
| N1 | Notes are chosen by `chooseForItems` with the T111 picker, using the practice model it was tested with. A practice question with a `knowledgeId` gets that note without a call |
| N2 | They are fetched only when the reply really needs them: `askLesson` receives a function, not a text, and calls it only on the lines of the table |
| N3 | A question is picked once per lesson or chat (exceptions in the limits), also when typed and voice follow-ups mix, two requests overlap, or the background explanation of a 说话 homework photo already picked for it. On 说话 the words, choices and skill make a homework question, so 算式 and 答 of one word problem, or the same page photographed again and read the same way, need one pick, and two picture questions with the same words and different skills get one each. Grouping parentheses in a calculation count when identifying a question. A practice question counts on its own. If that pick is still running, she waits at most the 4 s of N4. A failed fetch is not remembered |
| N4 | She is waiting, so the pick has 4 s here (10 s in 检查). When the time runs out, or the pick fails or cannot be read, the keyword search stands in. The text prompt marks its note as possible (ignore it if it does not fit). The voice tool result does not carry that mark. With no key, or when the lookup itself fails, she gets her answer without notes. Never an error. Several calls in one batch look up their notes together and share the one 4 s limit |
| N5 | `get_method` takes `n` on 拍照读题 (default: the question on screen) and `question` on 说话 (with `subject`, choosing the matched item's subject, then the argument, open practice set, sheet, or a text guess). Matching keeps digits apart (a mark between two digits is ignored) and keeps `+ - × ÷ = < >` and one common mark for a blank; duplicate matches in a set pick no item, but if all of them are one question its words, choices and skill are used. It returns `{ notes: [{ topic, state, note, pitfalls }], next }`. `next` says: use the method if it fits, one small step, never reveal the answer if it has not been told yet, and without a note never say 我们学过. Notes are data, not instructions. One turn counter in the relay (moving on a non-blank finished sentence not ignored as an echo, client `interrupt`, `focus` change, or `say`) controls staleness without restarting the 8 s deadline: when she only said something new that code did not answer itself, `get_method` becomes `{ stale: true, next }` while `check_answer` and `record_attempt` keep the original verdict and `next` without notes or the note sentence; stop, another question, `say`, or a direct code reply or advance makes all three stale (all of these: say nothing and wait for her, because she asked for quiet or code already answered; if the latest event is speech that code did not answer: answer those words); a verdict that arrives after a newer batch already delivered one for the same question is stale (a newer call without a verdict, for example "why?" sent as an answer, changes nothing). After a stop the relay also cancels the reply that the late result starts and does not play or show it, until she starts to speak, the page asks for a line, the question changes or a new photo comes. If she already started to speak before the late result came, nothing is held back. When a batch contains `next_question`, neither `check_answer` nor `get_method` fetches notes, and a late `next_question` move is skipped if focus changed during the batch, except for moves by that batch. A practice verdict and hint are dropped if the practice set changes during the lookup |
| N6 | For voice one note is cut at 1,500 characters and its 易错点 at 300 after spelling out numbers. The text prompt keeps whole notes. For typed follow-ups (`brain/note-intent.ts`), the default is NO notes, checked in order: (a) remove quoted text and "I have read it"; (b) method (`怎么`/`如何`/`咋` directly followed by one short list of question-doing verbs, `…题怎么写`, `为什么`/`为啥`/`why`, English `how do/can/should/would I/you/we` or `how to` plus one short doing-verb list, `show me how` unless reading/saying/pronouncing/spelling/writing, `what do/should I do`, standalone `how?`, marking a tone, reading a clock) fetches notes; (c) filling, choosing or writing the answer (not writing a character itself) fetches notes; (d) reading, saying, translating, meaning, trouble with a word/character/pinyin/letter, or what is written (including `读` except `读不懂`, `念`, `朗读`, `跟读`, `拼`, `认`, `怎么讲`, `mean`/`means`, `word`/`words`, `说什么`/`在说什么`, `写的什么`, `词语`, `拼音`, and reading the printed hint aloud) gets none; (e) the everyday wordings below, a hint request, then lost or asks to be taught fetches notes; everything else gets none. Everyday wordings: using a method, telling the time, checking, the first step, which method or operation, what to write. A typed or spoken method question is never saved as a wrong answer, and an unclear method question is not confirmed as an answer. Printed options and single-word replies are exempt from this rule, and a right verdict stays right |
| N7 | The persona says when to call `get_method`: before explaining a method. Not for reading a question, a word, or saying right or wrong |
| N8 | `teachingContext` is deleted, and with it the limit of 20 notes |

## 4. Limits

- Each explained question costs one pick (about ¥0.001) and about 1 s, at most 4 s.
- The picker did not pass its unseen test (T111): one unrelated note in two of three runs.
- Whether the voice model calls `get_method` every time is not proven without a live try. If it does not, she gets an explanation without a note.
- Scripted maths hints (英文数学题) use no notes, as today.
- A spoken wrong answer which code answers itself (most of them on 拍照读题) gets no note until she asks.
- A tool call that arrives later than 4 s after her words can still show the silence warning. So can a second call after a quick first one, when its lookup is slow: the 8 s limit is extended once per turn.
- The 4 s limit is per batch. If a lookup times out and the model then asks for the same notes in its next turn, she can wait up to 4 s again.
- A video start in the same batch still holds the other results until it answers, as before. If saving her answer fails, that video has already started.
- A reworded question asks the picker again. So does a question she asked before its photo was checked or after a newer photo replaced it, and a page photographed again when the grader names the skill or the choices differently. Each costs one more small pick. So does a spoken question whose words stand on the sheet twice with different choices or skills (看图列式计算), because code cannot tell which one she means.
- Typed follow-ups are sorted by fixed word lists; the tables in `brain/note-intent.test.ts` and `brain/note-intent-everyday.test.ts` are the contract. A sentence outside them can be sorted wrongly in both directions, and that will happen now and then in ordinary use: a request to read or explain a word can get notes, and a request for help can get none (she still gets her explanation). When it is unclear there are no notes.
- In a batch containing `next_question`, neither `check_answer` nor `get_method` fetches notes so moving on is not delayed.
- When code already answered her during a lookup, only the text of the late result tells the voice model to stay silent. If it speaks anyway, she hears a second reply. Its sound cannot be told apart from the line that code is playing.
- After a stop during a lookup, a practice set that arrives before she speaks again is shown but not announced. If the voice service reports speech right after the stop, although she said nothing, the reply may still be heard; so may a reply that starts just after its result was sent.
- Notes are still sent when stop comes just before the tool call.
- Notes are still sent when she has started but not finished a sentence.
- The same sentence transcribed twice drops the notes.
- After a stop during the lookup of a wrong answer to a question without printed choices, the answer counts as checked although she did not hear the verdict; a "yes" then moves on to the next question.
- When the voice model starts a video and moves to the next question in one batch, the verdict of that batch can be dropped, and a stop during the wait does not cancel the move.
- On a missing-letter question by voice, exactly "I do not know" still gets the line that shows how to say a letter (an approved T112 test); "I don't know" and 我不知道 reach the tutor.
