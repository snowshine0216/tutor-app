# 3 · Tutor evals: overview

**Rewritten and split on 2026-12-22.** This page is the summary. Read the part you need. Everything here is still a plan: building it, restarting the family server and any paid call each need their own go-ahead.

## The idea

1. **Teach from the linked knowledge point.** A question made from a knowledge point keeps that link, and its explanation uses that point. Only a question without a link needs a search.
2. **Failures first, rubrics second.** Read real outputs, write notes, group the notes, then write a rubric for each group. Where we already have past failures, write the rubric now. Where we have none, wait.
3. **Spend the effort on what Tutor says and makes.** Explanations, hints, worksheets and conversation come first. Reading the photo correctly already has a test set, so it only gets rerun.

## The parts

| Part | Question it answers |
|---|---|
| [A · Explanations from knowledge points](plan-tutor-explanations.md) | How does Tutor explain a question, and how do we test that? (F08, F09) |
| [B · From failures to rubrics](plan-tutor-error-analysis.md) | Which rubrics do we write now, which wait, and how do we agree on them? |
| [C · Voice fixes](plan-tutor-voice-fixes.md) | What is wrong in voice chat today? (F01–F06) |
| [D · Phoenix](plan-tutor-phoenix.md) | Where are conversations recorded, and for how long? |
| [E · Offline checks](plan-tutor-offline-checks.md) | Reference only: old results, and tests of the shared `eval` skill |

The [casebook](tutor-eval-casebook.md) holds your original failure reports and draft rubric cards.

## Decisions

| # | Decision | By |
|---|---|---|
| 1 | Use the existing local Phoenix. No Langfuse | Parent |
| 2 | Send everything to it: prompts, replies, worksheets, voice transcripts, photos, past mistakes. Raw audio stays off | Parent |
| 3 | Keep it for **90 days**, with 20,000 traces as a safety cap | Parent, confirmed |
| 4 | Explain from the linked knowledge point. Search only when there is no link | Parent |
| 5 | Write rubrics after error analysis. Past failures get one now, the rest wait | Parent |
| 6 | Put eval effort into generated content and conversation, less into photo recognition | Parent |
| 7 | Fix F03 before other work. Keep eval files in `qa/evals/` | Parent agreed |

Trace data may live on the VPS (V6, 2026-12-24). The Mac stays as a fallback. Nothing here allows a commit of family data or a hosted judge reading it.

### 7. Delivery order and acceptance experiments

| # | Step | Done when | Part |
|---|---|---|---|
| 1 | **Fix F03**, the U / “you” error | “you” → “yes” on a U blank records one correct answer | C |
| 2 | **Fix the false “已清除” message** (F01) | A voice row says its content was never recorded | C |
| 3 | **Link and explain** (F08) | Each explanation gets its own question's knowledge point and no other, and the small retrieval eval passes. Every model call carries a [version stamp](plan-tutor-phoenix.md#versions). The button and photo links come after step 5 | A, D |
| 4 | **Collect explanation failures** | About 40 explanations read, with your notes grouped. Needs a small approved budget | A, B |
| 5 | **Write the rubrics and check that we agree** | You and a second reader label the same fresh batch, and every disagreement is settled | B |
| 6 | **Set up Phoenix, expiry and clearing** | All setup checks pass with made-up data | D |
| 7 | **Record worksheets and voice**, then review real sessions weekly | You can open a conversation and write a note on it | D, B |
| 8 | **Fix the largest group of failures**, then repeat from step 4 | The failing case passes and its correct neighbour still passes | B |

Steps 1–5 do not need Phoenix. Each step is a separate change. Before step 3, the repository requires a spec, a task list and acceptance criteria (`docs/SPEC-tutor-explanations.md`, `tasks/todo-tutor-explanations.md`, `tasks/acceptance.yaml`). Step 6 needs the same for tracing.
