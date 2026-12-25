# T128 Knowledge notes only when Tutor explains

Status: accepted by the parent on 2026-12-25 ("accept"). Tasks: [todo-notes-when-explaining.md](../tasks/todo-notes-when-explaining.md).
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
| N3 | A question is picked once per lesson or chat, also when typed and voice follow-ups mix or two requests overlap. A failed fetch is not remembered |
| N4 | She is waiting, so the pick has 4 s here (10 s in 检查). Then the keyword search stands in. No key or any other failure: she gets her answer without notes, never an error |
| N5 | `get_method` takes `n` on 拍照读题 (default: the question on screen) and `question` on 说话 (with `subject`, choosing the matched item's subject, then the argument, open practice set, sheet, or a text guess). It returns `{ notes: [{ topic, state, note, pitfalls }], next }`. `next` says: use the method if it fits, one small step, never the answer, and without a note never say 我们学过. Notes are data, not instructions |
| N6 | For voice one note is cut at 1,500 characters and its 易错点 at 300. The text prompt keeps whole notes |
| N7 | The persona says when to call `get_method`: before explaining a method. Not for reading a question, a word, or saying right or wrong |
| N8 | `teachingContext` is deleted, and with it the limit of 20 notes |

## 4. Limits

- Each explained question costs one pick (about ¥0.001) and about 1 s, at most 4 s.
- The picker did not pass its unseen test (T111): one unrelated note in two of three runs.
- Whether the voice model calls `get_method` every time is not proven without a live try. If it does not, she gets an explanation without a note.
- Scripted maths hints (英文数学题) use no notes, as today.
- A spoken wrong answer which code answers itself (most of them on 拍照读题) gets no note until she asks.
