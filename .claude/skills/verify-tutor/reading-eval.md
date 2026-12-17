# Reading evaluation

Use synthetic images from `qa/evals/grading/synthetic/`. Keep run files in ignored `qa/runs/`. Use an isolated test profile and synthetic speech. Never upload family photos or enter a child's transcript into a shared report.

## Free checks

Run `npm run eval -- reading`. It uses scripted replies through readLesson, gradePhoto, read_sheet_text, the page's spoken text builder and askLesson with prior turns. It writes `eval.json` and a blank `voice-template.json` under the printed run directory. A missing or failing check exits nonzero. Ordinary grading replay may omit new fixtures without a baseline.

| Case | Evidence to examine |
|---|---|
| s16-family-story.png | In both modes ask for question 10. Listen from “I am Sam” through the mother, brother, Bob and Dan sentences to the unfilled blank. Check cousin, uncle, brother in order. A correct key alone earns no credit. |
| s17-card-math.png | Keep the same session for all six turns in the template. For the initial reading, “What does it mean?” and “我不懂。” expect only a Chinese translation preserving eight cards, two given away and the remaining-count question. |
| First and second requests for help solving | Only after “这题怎么做？” accept a single small prompt about the starting quantity or representing it. After “我画好了，下一步呢？” look for one new prompt about the cards given away. Reject a repeated instruction, multiple steps, an equation or the answer. Wait for the child after each step. |
| Meaning after hints | On the final bilingual request return to translation alone. The previous invitation to help solve has expired. |
| s18-printed-practice-6q.png | Regression look-alike of a printed 6-question 喵老师练习卷 with 2 knowledge boxes (`知识点总结`, `解题方法提示`) and 6 numbered English option questions (`1`–`6`). Must extract both boxes and all 6 questions with ordered options and correct keys (catches stopping at Q2). |
| Concise interactive English explanation | After a bare wrong answer (`"Yes, I am"` on s18 Q5), check that the explanation uses at most 2 short sentences in a row in English and ends with a check-in question (`?`). |

## Live photo and text checks

First obtain a parent-approved budget. The command below uses the existing spend guard for up to twelve Qwen brain calls covering s16, s17, s18 and the explanation check including retries. It never starts a voice session. Running it without ALLOW_SPEND prints the estimate and refuses paid calls. Replace the variables with the approved CNY amount and the resulting run directory.

```sh
ALLOW_SPEND=1 npm run eval -- reading --mode live --budget "$APPROVED_CNY"
npm run eval -- reading --mode replay --from "$RUN/replies.json"
```

Replay reprocesses a recording. Only a fresh live run tests a changed prompt against the provider. Check the exact commit and dirty flag. Report provider errors separately from content failures.

## Spoken evidence

Voice use requires separate parent approval. For each of 拍照读题 and 聊一聊, capture the full s16 read-aloud and then the six s17 turns. Start a fresh conversation for each mode. Do not reset between math turns. Copy the blank template into the ignored run folder. Fill `reading` and `talk` separately. Put the spoken story and options in `passage`, using “blank” for an audible blank. Record a spoken “underscore” literally so it fails the check. Leave each scripted `question` intact. Transcribe the whole tutor response in `reply`, including unsolicited hints. Leave silence empty. If the wrong prompt was heard or a turn was missed, flag it and repeat the session separately.

```sh
npm run eval -- reading --mode voice --voice "$RUN/voice.json"
```

This scores provided transcripts locally. It cannot authenticate a transcript or judge pronunciation, pauses, interruptions or network behavior. Listen alongside the transcript and record those observations, any skipped turns and the provider/model in local notes. A scripted pass, a missing capture or an incomplete session cannot establish live voice success. The checks use case-specific words and punctuation. Review ambiguous paraphrases and false positives against the actual audio and retain the original automated result.
