# 拍照读题 verification · 190256f

**Changes required before merge** · 18 December 2026 · [Current handoff](../../HANDOFF.md) · [Repair and test commands](../../tasks/handoff-photo-reading-turns.md)

Reviewed `fix/photo-reading-turns` at `190256f0a27497a0dbb0d1c486826bd909503410`. This report supersedes the [f26840d review](photo-reading-verification-f26840d.md). Five findings remain open in whole or in part. The highest priority is **F3** because a navigation response can still enter the child's mistake history. The passing test counts below do not cover every reproduction.

## Remaining findings

### F3 · P1 · Navigation and reread requests can create false mistakes

- Answer Orange correctly, then say “Yes, please.” The tutor stays on Q1, says “Not quite” and writes `Yes, please.` as a wrong answer. “Yes, next one.” instead prompts for clarification. Plain “Yes.” advances correctly.
- Say “Repeat please” while the tutor waits for an answer. It saves “Repeat” as wrong and reveals the key.
- [Affirmative and skip patterns](../../backend/src/voice/tools/reading.ts#L60) miss these forms. They reach [answer grading and persistence](../../backend/src/voice/tools/reading.ts#L394). Resolve the action in the context of the current prompt before grading. Preserve a legitimate “Yes, please” dialogue answer.
- **Pass when** both confirmations move and read exactly once, reread stays on the same question, and all three actions leave attempts and repeat counts unchanged. Include a real confirmed miss as a positive storage control.

### F4 · P1 · An earlier invitation survives a help turn

- Orange → “before 是什么意思” → Yes. The tutor explains the word, asks whether to try the current exercise, then advances to Q2. The explanation is correct. The old next-question invitation still controls the response.
- [Help handling](../../backend/src/voice/tools/reading.ts#L504) returns a new prompt without replacing the pending action used by [advanceFor](../../backend/src/voice/tools/reading.ts#L382).
- **Pass when** Yes to the invitation to retry keeps Q1 active, saves help once, and creates no additional mistake. Yes to an actual completion prompt must still advance exactly once. Test No, a genuine Yes/No exercise, manual focus changes and late tool events.

### F1 · P1 · The two-word dialogue from Image 4 is unchecked

- With “A: Do you like dumplings? B: Yes, ____” and supplied key `I do`, even adding `Yes, I do.` as an accepted variant leaves the answer unresolved. The voice kit returns `continue` without a server verdict. This is distinct from the passing “Yes, I ____” → Do case.
- [Prefix handling](../../shared/src/reading-check.ts#L158) expects a printed subject. [Phrase validation](../../shared/src/reading-check.ts#L291) finds no words of three or more letters in “I do”. The [test labelled Q15](../../backend/src/brain/reading.test.ts#L184) actually uses a spelling exercise.
- [The extraction prompt](../../backend/src/brain/reading.ts#L109) also requests empty keys for multiple blanks. The spaced spelling exercise with a repeated clue passes with a supplied key. Whether live recognition supplies it remains unproven.
- **Pass when** the two-word blank accepts “I do” and “Yes, I do” through text, voice and the answer tool. A lone “Do” is incomplete for this blank. Keep the single-word Do exercise, spaced spelling, repeated clues and independent multi-part blanks as separate controls.

### F2 · P1 · Insufficient evidence can produce wrong verdicts

- With key “fish and corn” and a model-proposed variant “fish”, the one-word answer receives full credit. [Variant filtering](../../shared/src/reading-check.ts#L175) permits a subset of the required words.
- With an inconsistent supplied key “does” for “Do you like apples? Yes, I ____”, the correct Do is marked wrong and stored immediately. In a two-person passage, a key naming the other person's fruit can be accepted just because it appears in the passage. These probes deliberately supplied faulty model data. They demonstrate validation gaps without estimating live model error rates.
- The earlier review also observed “wash her hands” rejected against “She washes her hands.” Check that supported short answers are accepted when the exercise does not demand a full sentence.
- **Pass when** incomplete sets never earn full credit, contradictory or ambiguous keys cannot create a false miss, and the tutor confirms a suspected misreading before negative feedback or storage. Preserve negation, calculator authority, word order where meaningful and the R76 safeguard. See [dialogue and passage validation](../../shared/src/reading-check.ts#L264).

### F8 · P2 · Typed completion still permits a conflicting prompt

- The last answer in a two-question lesson now accepts a completion statement. A scripted provider can also return “Great job! Shall we do the next one?” or “Great job! Do you understand?” and the app accepts either verbatim.
- [General checked-answer instructions](../../backend/src/brain/reading.ts#L103) still request an understanding check. [Final reply validation](../../backend/src/brain/reading.ts#L199) allows a question mark. The [eval](../../qa/src/evals/reading-checks.ts#L97) has a stricter rule.
- **Pass when** completed final items end without another invitation or comprehension check, across typed and spoken responses, rotated order and single-item lessons. Keep an understanding check during genuine intermediate teaching. Verify a valid final statement needs only one provider call.

### QA · Duplicate moves can conceal a missing move

[The scorer](../../qa/src/evals/reading-checks.ts#L162) checks count and each supplied destination. A duplicate 1 → 2 can stand in for the required 4 → 5 and still yield zero failures. [The reading job](../../qa/src/evals/reading-jobs.ts#L81) exercises “Yes, I ___”, leaving the two-word dialogue uncovered.

**Pass when** the expected sequence is defined independently and each missing, duplicate, reversed or extra move fails separately. Add the two-word dialogue, polite confirmation, help interruption and incomplete-answer cases. In [J11](../../qa/e2e/journeys/j11-reading.spec.ts#L421), check actual audio starts and saved rows or repeat counts alongside captions and question IDs. A stable total alone can hide an update to an existing mistake.

## Evidence and limits

| Check | Result |
|---|---|
| Existing full verification on the reviewed SHA | PASS in 211.6 s. 2,080 tests and 30 browser tests passed. Mutation, build and offline checks passed. Local report in `qa/runs/20261218-062123-190256f/report.md`. |
| Focused tests rerun during review | PASS, 169 total across shared (20), backend (110), web (21) and QA (18). |
| Playwright J11 rerun | PASS, nine tests. Evidence in `output/playwright/review-190256f-143413/`. |
| Scripted reading eval rerun | PASS, all five groups. Evidence in `qa/runs/20261218-063842-190256f-eval-reading-scripted/`. |
| Additional probes | FAIL for the cases above. The example below was rerun during handoff preparation. The archived full suite was inspected, not rerun for the documentation change. |
| Device, paid providers, signed grade, hosted CI and release | UNPROVEN. Test iPad Safari loudness with mic off, active and stopped, clipping, interruption, audio session restoration, camera/library selection, same-file retry and hide/resume. Live vision and realtime voice require owner-approved spending. |

The run directories are local and Git-ignored. No family data or paid service is required for the example. The original **F5** pending-upload recovery, **F6** cancelled audio before the new start event, **F7** failed playback without mic activation and **F9** pronunciation versus meaning and help-tool refusal passed the reviewed checks. Retain them as regression controls.

## Offline reproduction

Run this block from the repository root with Node 24 and installed workspace dependencies. It uses the current parser, voice decision code, in-memory SQLite, a scripted text provider and the scorer. The diagnostic prints observations. It exits successfully even when a defect appears. Use the acceptance conditions above when converting these cases to tests.

```sh
node --import tsx --input-type=module <<'NODE'
import { parseLesson, askLesson } from './backend/src/brain/reading.ts'
import { fakeProvider } from './backend/src/brain/fake.ts'
import { readingKit } from './backend/src/voice/tools/reading.ts'
import { recordReading } from './backend/src/memory/reading.ts'
import { listAttempts } from './backend/src/memory/attempts.ts'
import { openDb } from './backend/src/store/db.ts'
import { checkFillSession } from './qa/src/evals/reading-checks.ts'

const fill = (sentence, answer, accepted = []) =>
  ({ kind: 'fill', sentence, answer, accepted, options: [], meaning: '练习', prompt: '试试？' })
const fruit = fill('Mia likes oranges. What fruit does Mia like? ____', 'orange')
const aux = fill('Do you like pears? Yes, I ____.', 'do')
const lesson = (...questions) =>
  ({ id: 'demo', ...parseLesson(JSON.stringify({ subject: 'english', questions })) })

function replay(first, ...lines) {
  const db = openDb(':memory:')
  try {
    const page = lesson(first, aux)
    const kit = readingKit(page, {
      autoNext: true,
      onAnswer: (n, text) => recordReading(db, page, n, text, true),
      onHelp: (n, text) => recordReading(db, page, n, text, false)
    })
    let focus = 1, last = ''
    for (const line of lines) {
      const turn = kit.resolveTurn(line, focus, last)
      focus = turn.nextN ?? focus
      last = turn.speak ?? ''
      kit.noteAudioDone()
    }
    const rows = listAttempts(db).map(a => [a.student, a.right, a.err])
    console.log(lines.join(' → '), { focus, last, rows })
  } finally { db.close() }
}

replay(fruit, 'Orange', 'Yes.')
replay(fruit, 'Orange', 'Yes, please.')
replay(fruit, 'Orange', 'Yes, next one.')
replay(fruit, 'Repeat please')
replay(fruit, 'Orange', 'before 是什么意思', 'Yes.')
replay(fill('Write the two missing words. A: Do you like dumplings? B: Yes, ____',
  'I do', ['Yes, I do.']), 'Yes, I do.')
replay(fill('Mia likes fish and corn. What does Mia like? ___',
  'fish and corn', ['fish']), 'fish')
replay(fill('Do you like apples? Yes, I ____.', 'does'), 'Do')

const provider = fakeProvider([JSON.stringify({ reply: 'Great job! Shall we do the next one?' })])
const deps = { provider, effort: 'off', now: () => new Date(), record() {} }
console.log('Final reply', await askLesson(deps, { lesson: lesson(fruit, aux), turns: [] }, 'Do', '', 2))
const move = { from: 1, to: 2, expectedTo: 2 }
console.log('Scorer failures', checkFillSession({
  expectedVerdictLabels: ['1'], expectedMoves: 2,
  verdicts: [{ label: '1', said: 'fish', reply: 'Great job, fish is right!',
    expectedRight: true, questionText: 'What does Mia like?' }],
  helpTurn: { word: 'before', reply: 'before 是之前', answer: 'cat' },
  advances: [move, move]
}))
NODE
```

At the reviewed revision plain Yes reaches focus 2 with no rows. Polite Yes stays at focus 1 with a wrong row, the help sequence reaches focus 2, the two-word answer has an empty reply, and the duplicate movement produces `Scorer failures []`. These are the before-repair observations.
