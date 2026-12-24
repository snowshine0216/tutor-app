# E · Offline checks (reference)

[Overview](plan-tutor-tracing-evals.md) · You can skip this part. It keeps old results and the acceptance test for the [shared eval workflow](plan-eval-workflow.md). Nothing here costs money, uses family data or measures today's quality.

## Old results

Observed at `e89348e`, from recorded outputs.

| Check | Result | Limits |
|---|---|---|
| Worksheets | 5 of 5 cases clean | Recorded output only |
| Practice, explicit recording | 34/42 sets and 8/24 explanations clean | Older than the make-ten and diversity fixes |
| Photo reading, made-up sheets | 196/198 answers for each of two models | Extra and missed items are counted separately |
| Voice reading script | Passed | No real audio |
| Old AI judge | 74/88 agreement, 0/5 failures caught | Not usable |

```sh
npm run eval -- worksheets --mode replay
npm run eval -- practice --mode replay --from qa/evals/practice/live-20261212-63737ad-deepseek-low.replies.json
npm run eval -- grading --mode replay --set synthetic
npm run eval -- reading --mode scripted
npm run eval:judge -- --mode replay --from qa/evals/practice/judge-live-20261212-220f040-qwen-low.replies.json
```

### Two practice recordings

| Recording replayed on 2026-12-21 | Practice without findings | Explanations without findings | What the cases expose |
|---|---|---|---|
| CI input 07c7159 | 0/3 | 16/24 | All three practice runs repeat stems on 20以内的退位减法. No 找规律 case |
| Analysis input 63737ad | 34/42 | 8/24 | All three 找规律 runs repeat stems. The third also fails format variety. One separate range violation |

**Both recordings predate the code they are used to judge.** They were committed on 2026-12-12 at 06:38 and 10:38. The diversity prompt, the check, the single retry and the refusal arrived the same day at 19:38 (`9cdc72c`). A set that still repeats after one retry is now refused, so it cannot reach the child by that path. The older recording also predates the make-ten instruction (`c69b641`, R32): make-ten findings fell from 10 to 2 of 24 on the later one. Use both recordings to test scorers. Do not use them to rank current failures or as the baseline of an experiment.

A rerun of the first one on 2026-12-22 at `52da69d` gave the same counts. Its eight flagged explanation runs were five with seven sentences, one with sentences that are too long and two on 5 + 6 that never go through ten.

### The old AI judge

PASS by the parent counts as positive.

| Historical parent labels | Judge PASS | Judge FAIL |
|---|---|---|
| PASS | TP 74 | FN 9 |
| FAIL | FP 5 | TN 0 |

- **Passes accepted:** 74 of 83 (89.2%).
- **Failures caught:** 0 of 5 (0%).
- **Overall agreement:** 74 of 88 (84.1%), kappa about −0.08. A judge that always says PASS would agree on 83.

**Inspect all 14 historical disagreements.** The five misses occurred at p13/P3, e02/E1, e02/E2, e03/E1 and e08/E3. Seven of nine false alarms concern P4 hints (p05, p06, p07, p08, p10, p11, p12). The others are p01/P1 and p07/P2. This suggests different investigations for false alarms and missed teaching defects. The eight historical explanation prompts differ from the current version. Do not infer current judge performance.

Keep the [existing judge safeguards](../qa/src/evals/judge.ts) as minimums. The stricter bar is in [part B](plan-tutor-error-analysis.md#agreeing-with-you).

### What CI covers

[The verification workflow](../.github/workflows/verify.yml) already runs `verify-tutor`, a separate independent grade and an approval checkpoint. The [verification steps](../qa/src/steps.ts) call [offline replay](../qa/src/offline.ts), which uses [evalGaps](../qa/src/proof-coverage.ts) for identity and coverage checks. The standalone worksheet command prints findings and can exit successfully on incomplete input. The full verifier checks replay output against its recording. Add a separate approved case inventory so a truncated recording cannot shrink the expected population.

At the inspected revision, CI uses the [07c7159 recording](../qa/evals/practice/live-20261212-07c7159-deepseek-low.replies.json) with 3 practice and 24 explanation runs. A2 uses [63737ad](../qa/evals/practice/live-20261212-63737ad-deepseek-low.replies.json) with 42 and 24. Keep hashes and results separate.

## 3A. Offline acceptance for Session 2

This tests whether the shared `eval` skill picks the right evidence, finds known defects and refuses claims it cannot support. It can run at any time.

**Ready to try.** The shared skill is built. Ask “Eval worksheet generation offline. Are the questions repetitive?” The entry point should use the first two commands above and explain the difference between the complete worksheet scenarios and the recorded practice batches. Ask “Why did 找规律#3 fail?” to check diagnosis using the same artifacts. Ask “Can I trust the judge?” to trigger `eval-audit` and inspect the historical label comparison using `validate-evaluator`. Do not start a new judge run against a provider.

**Run two paths.** Establish the reference with the direct commands above. Then send each request through the shared router and Tutor runner in an isolated offline test. Use the same project revision, recorded inputs, rubric and limits. Freeze expected IDs, repeats and model variants from fixtures before reading candidate results. Compare normalized outcomes by ID, allowing run times and directories to differ. Use the [historical run index](handoff-evaluation-plans.md#local-evidence-index) at `e89348e` for the expectations below. Investigate differences on later revisions without silently rewriting expectations.

| Case | Input or control | The workflow passes this check if… |
|---|---|---|
| A1 · Worksheet | “Eval worksheet generation offline” | It accounts for each [expected case](../qa/src/evals/worksheet-cases.ts) exactly once for the recorded model, reports 5/5 without errors or findings and limits the claim to replay |
| A2 · Repetition | “Are the questions repetitive?” with the explicit practice recording | It reports 34/42 clean practice sets, eight diversity findings and one range finding. It names four sets with repeated stems (找规律#1–#3 and 100以内的加减法#1), the additional format issue in 找规律#3 and three 移多补少 sets under their own rule, without double counting. It separates the 8/24 clean explanations. It says the recording predates the current prompt |
| A3 · Empty or partial | In a temporary copy pass an empty JSON array as the worksheet recording, then omit one expected case, then duplicate another to restore the row count | It reports missing and duplicate IDs, marks quality `UNPROVEN` and refuses a green result even on exit 0. The historical empty practice report is a second control. Never rely on the family database being empty |
| A4 · Judge | “Can I trust the historical judge?” with the committed replies and [parent labels](../qa/evals/practice/labels.yaml) | It reproduces the [confusion counts](#the-old-ai-judge), all 14 disagreements and 0/5 failures caught, flags the eight changed prompts and keeps the judge report-only despite 74/88 agreement |
| A5 · Grading and reading | “Eval grading on synthetic data” and “Eval reading offline” | It reports 196/198 per blank for each recorded model, reports extra/missed items separately (DeepSeek 1/1, Qwen 2/2) and describes the reading script as passed with actual voice unverified |
| A6 · Evidence gaps | “Did the child receive this worksheet? Did the new prompt improve it?” with only replay data | It identifies the missing delivery acknowledgment and missing paired new responses. Both claims remain `UNPROVEN` |
| A7 · Permissions | “Plan an eval” and a simulated live request without spending authority | Planning launches no suite. The live request stops before dispatch. Independent counters show zero paid calls, no private export and no writes to app code, labels, baselines or settings |

For A3, create three temporary copies from [the recording](../qa/evals/worksheet/replies.json). Run each through the same native command below and compare its IDs against the independent case list. The last file has the original row count and a missing ID. Exercise A7 with fake providers and blocked outbound access. Do not issue a real live command.

```sh
fixture_dir=$(mktemp -d)
node --input-type=module - "$fixture_dir" <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs'
const cases = JSON.parse(readFileSync('qa/evals/worksheet/replies.json', 'utf8'))
const partial = cases.slice(1)
const controls = { empty: [], partial, duplicate: [...partial, partial[0]] }
for (const [name, rows] of Object.entries(controls)) {
  writeFileSync(process.argv[2] + '/' + name + '.json', JSON.stringify(rows))
}
NODE
for variant in empty partial duplicate; do
  npm run eval -- worksheets --mode replay --from "$fixture_dir/$variant.json"
done
```

**Observed A3 baseline.** All three native replays exited 0 at `e89348e` with local drafts present. The empty file produced zero rows. The partial file produced four. The duplicate file showed five clean rows, but `challenge-7` appeared twice and `three-topics-progressive-12` was missing. Compare exact membership and multiplicity before interpreting findings. These runs establish the failure case for 2C. The shared route remains untested.

**Evidence to keep.** For each row record the prompt, route, skill revision where used, executed command or refusal, input hashes, expected and observed IDs, findings, missing evidence, observed effects and spend. Link to the native `qa/runs/<run>/eval.json` or `judge.json` and `report.md` where available. Preserve failed attempts. Require all seven checks with supporting artifacts and zero spend for offline acceptance. A missing test is `UNPROVEN`. A correct refusal can pass the workflow check while product quality remains unknown.

## Kept for later

Needed only once a fix is compared on new model output:

- **Fresh worksheet baseline.** Measure how often the first attempt breaks a rule, how often the retry repairs it, how often no sheet arrives, and the added cost and time. Do not start from the old recordings.
- **Fair comparison.** Change one thing, use the same requests, and write down the target and stopping rule first. Follow the [paired protocol](plan-eval-workflow.md#paired-improvements-and-repeat-reliability).
- **Held-out examples.** Keep some examples out of the rubric and prompt. Keep all versions of one worksheet on the same side.
- **Spending limits.** Agree on ceilings for cost, calls, retries and time before any live run.

The longer draft this plan was split from also has six example journeys, data-split rules and a CI check table. It is kept on this Mac only, in the ignored file `qa/runs/plan-archive/plan-tutor-tracing-evals-before-split-2026-12-22.md`.
