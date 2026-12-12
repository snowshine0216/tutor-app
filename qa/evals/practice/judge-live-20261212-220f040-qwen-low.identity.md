# Identity of the historical judge recording

T57 X3-12 added `inputHash`, `promptHash` and `sourceRevision` to the 22 responses in
`judge-live-20261212-220f040-qwen-low.replies.json`. Every original response field is unchanged.
The parent's labels and notes are unchanged.

The original inputs were recovered from revision `220f040916ceaea4a2b00f1077bef6cf41831eaf`.
The source blobs are recorded below for reproduction.

| File | Original Git blob |
|---|---|
| `qa/evals/practice/labels.yaml` | `2c0db43ecd7481d93c14983df5421b58be7dde3e` |
| `qa/src/evals/rubric.ts` | `302d582361c320d26dcaf6363d2850b2ed13f6f8` |
| `qa/src/evals/judge.ts` | `a6bdcb556abc9ab67a060c7948ca53cb660162e3` |
| Original response file, committed in `76d2182` | `9a9be0ab7db713b4fd98514f6b1cbd80e960a1fc` |

All 22 original `readSheet` items match today's items exactly, including id, kind, source and displayed content.
`inputHash` is SHA-256 of `JSON.stringify([id, kind, source, show])` for that original item.
`promptHash` is SHA-256 of the original `judgePrompt(item)`, using the original rubric above.
The reconstruction loaded those original source files from Git, evaluated their prompt function locally,
and compared all original response fields before and after migration. It made no provider calls.

Practice prompts still match. The eight explanation prompts used the earlier E3 criterion, which asked for
a mathematically correct method fitting the question. Today's E3 also requires making or breaking ten.
Replay reports that difference for every affected explanation and remains report-only. It does not claim
that the older judge evaluated today's stricter explanation rubric.

`qa/src/evals/judge-jobs.test.ts` verifies replay of all 88 verdicts, the eight historical-prompt notices,
and rejection when displayed content changes under an existing id. New recordings retain both hashes.
Recordings lacking identity are refused.
