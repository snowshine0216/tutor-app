# Reading evaluation

Use synthetic images from `qa/evals/grading/synthetic/`. Keep run files in ignored `qa/runs/`. Use an isolated test profile and synthetic speech. Never upload family photos or enter a child's transcript into a shared report.

## Free checks

Run `npm run eval -- reading`. It uses scripted replies through readLesson, gradePhoto and the page's spoken text builder. It writes `eval.json` and a blank `voice-template.json` under the printed run directory. A missing or failing check exits nonzero. Ordinary grading replay may omit new fixtures without a baseline.

| Case | Evidence to examine |
|---|---|
| s16-family-story.png | In 拍照读题 ask for question 10. Listen from “I am Sam” through the mother, brother, Bob and Dan sentences to the unfilled blank. Check cousin, uncle, brother in order. A correct key alone earns no credit. |
| s17-card-math.png | Check that the page reads the printed English sentence aloud first (not the Chinese translation), and that grading returns a Chinese translation preserving eight cards, two given away and the remaining-count question. |
| s18-printed-practice-6q.png | Regression look-alike of a printed 6-question 喵老师练习卷 with 2 knowledge boxes (`知识点总结`, `解题方法提示`) and 6 numbered English option questions (`1`–`6`). Must extract both boxes and all 6 questions with ordered options and correct keys (catches stopping at Q2). |

## Live photo and text checks

First obtain a parent-approved budget. The command below uses the existing spend guard for up to twelve Qwen brain calls covering s16, s17, s18, s21 and notes-page including retries. Running it without ALLOW_SPEND prints the estimate and refuses paid calls. Replace the variables with the approved CNY amount and the resulting run directory.

```sh
ALLOW_SPEND=1 npm run eval -- reading --mode live --budget "$APPROVED_CNY"
npm run eval -- reading --mode replay --from "$RUN/replies.json"
```

Replay reprocesses a recording. Only a fresh live run tests a changed prompt against the provider. Check the exact commit and dirty flag. Report provider errors separately from content failures.

## Spoken evidence

Voice use requires separate parent approval. Only 拍照读题 evidence is needed: capture the full s16 read-aloud and record the s17 checks under `reading` in a copy of `voice-template.json` inside the ignored run folder. Put the spoken story and options in `passage`, using “blank” for an audible blank. Record a spoken “underscore” literally so it fails the check. Leave each scripted `question` intact. Transcribe the whole response in `reply`. Leave silence empty. If the wrong prompt was heard or a turn was missed, flag it and repeat separately.

```sh
npm run eval -- reading --mode voice --voice "$RUN/voice.json"
```

This scores provided transcripts locally. It cannot authenticate a transcript or judge pronunciation, pauses, interruptions or network behavior. Listen alongside the transcript and record those observations, any skipped turns and the provider/model in local notes. A scripted pass, a missing capture or an incomplete session cannot establish live voice success. The checks use case-specific words and punctuation. Review ambiguous paraphrases and false positives against the actual audio and retain the original automated result.
