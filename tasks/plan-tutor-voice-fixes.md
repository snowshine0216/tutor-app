# C · Voice fixes

[Overview](plan-tutor-tracing-evals.md) · Covers F01–F06. Your original reports are in the [casebook](tutor-eval-casebook.md#first-parent-reports).

These are bugs. They need a failing test and a fix, not an eval first. The matching rubrics are in [part B](plan-tutor-error-analysis.md#v-progress).

## 1. F03 · “U” heard as “you”

For `s o _ p`, she says U and it is heard as “you”. The tutor asks to confirm and she says yes. The code then grades the word “you” and **saves a false mistake** ([reading.ts](../backend/src/voice/tools/reading.ts)).

**Fix:** ask “Do you mean the letter U?”, and record U after “yes”. Only do this when the blank is a missing letter. In “How are ____?” the word “you” stays a word.

**Done when:** one correct answer is recorded and no mistake. The test fails on the old code, and a ledger row is added. This is already listed in the [guards plan](plan-verification-guards.md).

### Follow-up · A word counts only if it fits (agreed 2026-12-22)

For `s o _ p`, a first answer of “help”, “what” or “again” is saved as a mistake today. New rule: **a word counts as her answer only if it fits the printed pattern.** “soap” fits and is marked wrong as before. “help” and “dog” do not fit, so the tutor asks which letter is missing and saves nothing. Accepted downside: a wrong guess that does not fit is no longer recorded.

## 2. F01 · Voice chat shows no record

Two separate problems:

- **A false message.** The page says “提示词已清除” for every voice row ([Detail.tsx](../web/src/trace/Detail.tsx)). Nothing was cleared, because it was never recorded. Say “未记录内容” instead. This can be fixed now.
- **No transcript.** The [relay](../backend/src/voice/relay.ts) sees what she and the tutor say but does not save it. Recording starts with [Phoenix](plan-tutor-phoenix.md). Old conversations cannot be recovered.

Voice charges already carry their session ID, so they can be grouped by conversation now.

## 3. F02, F04, F05, F06 · Correct answers asked again

| Report | She says | Should happen |
|---|---|---|
| F02 | “yes” or “sure” as the answer | Accept it. After “Shall we do the next one?”, the same word means “go on” |
| F04 | “mean” as the answer | Accept it. When she asks what it means, explain it |
| F05 | “her fingers” | Accept both words. “his fingers” is a different answer |
| F06 | S-O-U-P, or “soup” | Accept the spelled word. Wait until she has finished |

**Find where the answer is lost.** For each one, use a question with a known correct answer. Then check in order: is the answer key there, is her speech matched to it, does the tutor know which question is open, and does the reply move on? Test the same answer alone and after a hint, a retry and a “next question”.

Earlier tests with made-up text showed that some of these already pass when the answer key exists, and fail when the key is missing. The details are in the [casebook](tutor-eval-casebook.md#what-the-offline-probes-establish). They cannot show whether speech recognition itself went wrong.

**When there is no answer key:** keep her answer, say honestly that it cannot be checked, and move on. Do not ask again, and do not mark it right or wrong.
