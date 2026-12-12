# Grading baselines, December 2026 (T52)

Two live runs on the committed tree `302edb9`, effort low, 3 repeats each, ¥0.82 in total. A first run on `c61c9fb`
(¥0.72) found a cut-off question guessed and the real set mis-paired; T52b and the text-first pairing fixed both before
these baselines were recorded. Baselines: `qa/evals/baselines/grading-{synthetic,real}-<model>-low.json` (totals and
noise band only; the real set's readings are her answers and stay in `qa/runs/`, git-ignored).

## Results

Accuracy is per blank. A silent misread is a wrong reading at read_confidence ≥ 0.75, so she is never asked
"我看到你写的是…，对吗？". The noise band is how far a model moves between the 3 repeats of the same run.

| Set | Model | Accuracy | Silent misreads | Guessed cut-off | Confirm rate | Noise (accuracy / silent) | p50 / p90 | Cost per sheet |
|---|---|---|---|---|---|---|---|---|
| synthetic (10 sheets, 47 blanks × 3 repeats = 141) | qwen3.8-flash | 100.0% | 0 | 0 | 0.0% | 0.0 / 0.0 points | 7.6 s / 9.2 s | ¥0.0029 |
| synthetic | deepseek-flash | 89.4% | 13 (9.2%) | 0 | 8.5% | 6.4 / 10.6 points | 5.7 s / 16.1 s | $0.0011 |
| real (7 photos, 41 blanks × 3 repeats = 123) | qwen3.8-flash | 86.2% | 2 (1.6%) | 0 | 16.8% | 9.8 / 4.9 points | 13.7 s / 19.6 s | ¥0.0046 |
| real | deepseek-flash | 74.8% | 12 (9.8%) | 0 | 23.7% | 14.6 / 19.5 points | 17.6 s / 34.4 s | $0.0027 |

Spend: synthetic ¥0.3203, real ¥0.4983 (the estimate was ¥2.06; the per-call estimate assumes 3000 in / 5000 out tokens).

## Before and after

| Set | Model | First run (`c61c9fb`) | Baseline (`302edb9`) | What changed |
|---|---|---|---|---|
| synthetic | qwen3.8-flash | 100.0%, 0 silent, **2 cut-off guesses** | 100.0%, 0 silent, 0 guesses | T52b: the prompt skips a question cut by the photo edge even when its answer is readable |
| synthetic | deepseek-flash | 88.7%, 7 silent | 89.4%, 13 silent | worse: silent misreads 5.0% → 9.2% (+4.2 points), inside its band ÷ √3 (6.1 points, P3 review #2/#6) but not "nothing worse"; watched in T52c |
| real | qwen3.8-flash | 82.9%, 6 silent (84.6%, 1 when re-scored with text-first pairing) | 86.2%, 2 silent | pairing by question text, then by number |
| real | deepseek-flash | 58.5%, 19 silent (60.2%, 13 re-scored) | 74.8%, 12 silent | pairing; the rest is noise (14.6 points) |

## Gates (parent, 2026-12-11)

- Each baseline widens the parent's gates (`qa/src/evals/gates.ts`: accuracy −3 points, silent misreads +0) to its own
  noise band. Qwen on the synthetic set has a band of 0, so it stays strict: one extra silent misread or one guessed
  cut-off fails (shown on doctored replays, Checkpoint P3).
- A guessed cut-off question fails whatever the band (R6).
- The real set is report-only: 7 photos move 10–15 points between repeats, so its comparison prints as warnings.
- Checked: both baseline runs pass; the first run's synthetic replies fail (2 cut-off guesses); its real run only warns.

## Known weaknesses

- **DeepSeek leaves ○ answers blank at high confidence (T52c).** On s03 (five ○ blanks) it read every answer as ""
  at confidence 0.85–1 in 2 of 3 repeats; on s09/s10 it read one ○ as "", "⊖" or the wrong sign. Qwen never did.
  Qwen is the default grader, so this matters only if the parent switches grading to DeepSeek.
- **Real-set labels are partly ambiguous.** Some question texts carry a section prefix, three blanks can share one
  question text, and one reading genuinely differs from the label; these account for most of Qwen's 4 extra / 13 missed.
- **The confirm rate is 0% for Qwen on the synthetic set**: every printed-font reading is confident. On her real
  handwriting it asks about 17% of blanks.

## Re-running

```
ALLOW_SPEND=1 npm run eval -- grading --mode live --set synthetic --models qwen,deepseek --effort low --repeats 3 --budget 3
npm run eval:compare -- qa/runs/<run>/eval.json
npm run eval -- grading --set synthetic            # free: replays the committed synthetic replies
```
