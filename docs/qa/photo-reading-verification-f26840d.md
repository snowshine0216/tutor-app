# 拍照读题 verification report · historical revision f26840d

**Superseded by the [190256f verification report](photo-reading-verification-190256f.md).** Use the newer report for open issues, reproduction steps and current evidence. The observations below apply only to the earlier revision.

**Changes required before merge** · 18 December 2026 · [Agent handoff](../../tasks/handoff-photo-reading-turns.md)

Review of `fix/photo-reading-turns` at `f26840d518563a5d258f0b9250aa522ef5a20228`, relative to `c4ad805`. The highest-risk failure is silent. A child can answer correctly, hear praise, say Yes, move to the next question and still get a wrong entry in 学习情况. The original spaced-letter exercise also remains unchecked.

## Evidence and scope

| Evidence | Result | What it establishes |
|---|---|---|
| Existing clean-tree `npm run verify` | PASS | The recorded 195.5 s run passed checks, typecheck, 2,063 tests, offline evaluations, mutation, build and 28 browser tests. Seven browser tests were J11. |
| Existing correction proof | PASS | The registry matched 129 rows and 307 test members. Several asserted behaviors are missing from those tests. |
| Existing reading and grading evaluations | PASS within their scope | Reading used scripted responses and marked voice unverified. Synthetic grading replay contains no `s19-english-fills` case. |
| Targeted review | FAIL | Parser and voice probes, in-memory SQLite, scoring counterexamples and isolated Chrome checks reproduced the defects below. |
| Live recognition, actual iPad Safari loudness and picker behavior | UNPROVEN | No paid calls or device measurements during review. Chrome at tablet dimensions cannot establish these results. |
| Formal independent grade, hosted CI, release | UNPROVEN here | No release approval follows from this review. |

The archived run is local and Git-ignored. Look under `qa/runs/20261218-043244-f26840d/` for `report.md`, `report.json`, `tests.json`, `corrections.json`, `reading.json`, `grading.json` and `e2e/e2e.json`. The review inspected this run and executed additional probes. It did not rerun the full gate. Earlier screenshots in `output/playwright/photo-reading-diagnosis/` describe the **pre-fix** revision. Do not present them as evidence for this candidate.

## Findings

P1 means a demonstrated core workflow or data-integrity failure. P2 means an additional correctness or recovery defect. File lines refer to the reviewed revision. Each row gives a check that should fail before repair.

| ID | Reproduction and observed result | Required result and source |
|---|---|---|
| F1 · P1 | Replay the spaced letter pattern `s o u ____` with a second context blank. Even supplying the key `p` or `soup` gives no verdict. Spaced `o r a n _ e`, `s a l _ _`, `m _ a t` and the taste-with-my-blank dialogue also remained unresolved with supplied keys. | Accept the missing letters and supported full words. Distinguish a context blank from two independent tasks. Keep genuinely ambiguous answers unresolved. [Mask detection](../../shared/src/reading-check.ts#L96) and [multi-blank rejection](../../shared/src/reading-check.ts#L180) |
| F2 · P1 | For “Yes, I ___”, “I do not.” and repeating the question beginning with “Do you…” can score right. A model-supplied unsupported variant such as “bread” can score right for a fruit. An open name question can mark another valid name wrong. | Require a proposed answer with support from the exercise. Preserve negation and uncertainty. Reject unsupported variants and confirm the reading before marking wrong. [Key construction](../../shared/src/reading-check.ts#L185) and [matching](../../shared/src/reading-check.ts#L248) |
| F3 · P1 | Orange → Yes advances and records Yes as a wrong answer for Orange. “Skip” and “next one” can also create misses. “No” after praise and “Yes” after a clarification can themselves be graded. | Resolve intent once before any write. A navigation or clarification turn must create zero misses. Check the database after every turn. [Relay](../../backend/src/voice/relay.ts#L153) calls [raw recording](../../backend/src/routes/voice.ts#L87) before routing. |
| F4 · P1 | Answer Q1 correctly, tap 下一题, then answer Yes to a Q2 Yes/No exercise. It jumps to Q3. On a wrong arithmetic answer, accepting “再试一次好吗？” can also advance. Stale tool calls can target an earlier question. | Bind the pending action to lesson, question and turn. Invalidate old invitations on focus changes, reject stale tools, keep retries on the same question and accept one final confirmation per completed turn. [Turn state](../../backend/src/voice/tools/reading.ts#L193), [advance](../../backend/src/voice/tools/reading.ts#L318) and [focus](../../backend/src/voice/relay.ts#L321) |
| F5 · P1 | Hold `/api/read`, leave for 练一练, return to 拍照读题 and release the request. Chrome still shows 正在读题目和选项… with upload and retry disabled. | Cancelling or leaving must release the busy state. The persisted flag outlives the component whose request ID invalidates its own cleanup. [Read page](../../web/src/pages/Read.tsx#L21) |
| F6 · P1 | After a controlled answer cancels the provider response, inject a late audio frame before the new audio starts. The caption is suppressed but the audio reaches the browser and cancels the retry timer. | Discard cancelled audio as well as text and tools. Only the intended response's first audio frame may satisfy its deadline. [Direct reply and audio listener](../../backend/src/voice/relay.ts#L182) and [cancellation state](../../backend/src/voice/relay-state.ts#L16) |
| F7 · P2 | In multi-question auto mode, return HTTP 200 with invalid WAV bytes for Read. Chrome opens the voice socket and shows 结束语音 despite failed playback. | Only successful completion may open the mic. Propagate playback rejection and speech synthesis errors distinctly from cancellation and success. [Playback](../../web/src/voice/playback.ts#L23), [reader](../../web/src/voice/reader.ts#L64) and [auto-start](../../web/src/reading/ReadAlong.tsx#L134) |
| F8 · P2 | On the last question of a two-item lesson, a valid typed reply “Great job! You finished all the questions!” was rejected twice and ended in `unreadable`. Correct single-question math still invites another question. | Use the displayed question order and the same closing policy for text and voice. Accept a final statement without forcing a question mark or a second model call. [Follow-up](../../backend/src/brain/reading.ts#L165) |
| F9 · P2 | “before 怎么读” gets the definition given for “before 是什么意思”. Calling the answer tool with “what does cat mean?” can return a wrong verdict and disclose the key. | Route pronunciation and meaning separately. Help takes precedence over guesses, including the tool path. Check the review receipt without saving a word automatically. [Extractor](../../shared/src/reading-check.ts#L84), [guide](../../backend/src/voice/tools/reading.ts#L157) and [tool fallback](../../backend/src/voice/tools/reading.ts#L206) |

### Passing controls worth keeping

With correct keys supplied, the parser and voice kit accepted the polite reply embedded in Chinese, Orange, “Yes, I do” for the two-word blank, and Do for a printed choice or “Yes, I ___”. The word guide explained “before 是什么意思”. The reviewed December 17 record for the Lucy question was already saved. Check explanation, persistence and visible confirmation separately. Images 1 and 2 duplicated the same screenshot, so exercise both Do formats.

Existing J11 coverage passed the ordinary manual Read interruption, single-question socket check and held speech request during same-tab replacement. Those results do not establish natural playback completion, failed playback behavior or recovery after leaving mid-upload.

## Why the checks missed these cases

| Gap | A failing control to add |
|---|---|
| [Scripted inputs](../../qa/src/evals/reading-jobs.ts#L34) copy expected answers into the response. [S19](../../qa/evals/grading/make-set.py#L153) simplifies the mask to `sou___`. Its final line exceeds the image width and the no-options renderer draws no student marks despite “right” labels. | Generate a readable spaced-letter example with a repeated clue. Verify rendered bounds and separate blank reading exercises from completed grading evidence. Keep locked references unchanged without owner approval. |
| [Scoring](../../qa/src/evals/reading-checks.ts#L105) accepted “That is incorrect.” as correct, the reversed definition “before 意思是之后”, and one of two required moves. [Final closure](../../qa/src/evals/reading-checks.ts#L90) accepted “Try again?”. | Fail each mutation separately. Require every expected turn ID exactly once and reject missing, duplicate, reversed or contradictory outcomes. |
| [Reading voice script](../../qa/e2e/fake-voice-script.ts#L101) gives apple and cat. [Relay tests](../../backend/src/voice/relay.test.ts) substitute the decision functions. | Drive the real kit through a scripted provider. Assert card, server focus, one audio start and stored attempts together after Yes, No, partial speech, missing final, duplicate final, reconnect and manual navigation. |
| [J11](../../qa/e2e/journeys/j11-reading.spec.ts#L218) uses short sleeps, chooses A/B by call number and checks B's enabled button. | Identify images from their payload. Play B while A is held, then release A. Check mic tracks, socket count, captions and audio after completion, failure, live replacement, same-file retry, timeout and tab changes. |

## Offline reproduction

Run from the repository root with Node 24 and installed workspace dependencies. This diagnostic uses fake voice and an in-memory database. It mirrors the reviewed route callbacks, so the eventual regression must also exercise the real route. It prints observations and does not set a failing exit code.

```sh
node --import tsx --input-type=module <<'NODE'
import { parseLesson } from './backend/src/brain/reading.ts'
import { assessReadingAnswer } from '@tutor/shared'
import { openDb } from './backend/src/store/db.ts'
import { recordReading } from './backend/src/memory/reading.ts'
import { listAttempts } from './backend/src/memory/attempts.ts'
import { readingKit } from './backend/src/voice/tools/reading.ts'
import { fakeVoice } from './backend/src/voice/fake-provider.ts'
import { startRelay } from './backend/src/voice/relay.ts'

const fill = (sentence, answer) => ({
  kind: 'fill', sentence, answer, meaning: '练习', prompt: '试试？', options: []
})
const lesson = { id: 'demo', ...parseLesson(JSON.stringify({
  subject: 'english', questions: [
    fill('Mia likes oranges. What fruit does Mia like? ____', 'orange'),
    fill('Write the missing letter. s o u ____ . Have some more ____, please.', 'p'),
    fill('Do you like pears? Yes, I ___.', 'do')
  ]
})) }
const grade = (index, text) => {
  const result = assessReadingAnswer(lesson.questions[index], text)
  return result.kind === 'verdict' ? result.verdict.right : result.kind
}
console.log('spelling', grade(1, 'P 对吗？'), 'negated', grade(2, 'I do not.'))
const db = openDb(':memory:')
const voice = fakeVoice({ silent: true })
let focus = 1
const save = (n, text, checked) => recordReading(db, lesson, n, text, checked)
const relay = await startRelay({
  socket: { sendJson() {}, sendBinary() {}, close() {} },
  provider: voice.provider, record() {}, now: () => new Date(),
  settings: { tutorName: 'Tutor', childName: 'Demo', voice: 'test', speed: 0 },
  initialFocus: focus, focus: n => { focus = n },
  onFinal: text => save(focus, text, false),
  kit: readingKit(lesson, { autoNext: true, focus: () => focus,
    onAnswer: (n, text) => save(n, text, true) })
})
try {
  for (const text of ['Orange', 'Yes.']) {
    voice.emit().userText(text, true)
    console.log(text, 'focus', focus, 'attempts',
      listAttempts(db).map(a => [a.student, a.correct, a.right]))
  }
} finally {
  await relay.onClose()
  db.close()
}
NODE
```

Observed at `f26840d` with the command above.

```text
spelling none negated true
Orange focus 1 attempts []
Yes. focus 2 attempts [ [ 'Yes.', 'orange', false ] ]
```

Acceptance requires a correct spelling verdict, no positive verdict for the negated response, and an empty attempts list after the move to question 2. Preserve a genuine confirmed mistake as a separate control.
