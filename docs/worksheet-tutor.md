# Reading and reviewing homework

- In 拍照读题, optionally type the question number and pick a photo. Step through any knowledge boxes first, then open each question and its options. 重新识别 reuses the image. Use 读原文 / 读题目和选项 to read aloud, or open 帮我读懂 for guided meaning help. The server holds up to 32 recently opened readings in memory. After a restart, use 重新识别.
- Save unfamiliar words with 记为生词 or use 记为待复习题. These are review records, separate from graded attempts. The child can start a practice sheet immediately. In 家长 → 知识库 add methods, update a topic and its teaching notes, or mark a word 已学会. Saving the same subject and topic updates it. Child suggestions preserve existing parent entries.
- In 家长 → 学习情况 select up to 50 mistakes from one subject and customize the worksheet before generation. Accuracy updates on linking and unlinking. Each linked topic counts the answer once, while the overall total counts it only once. 移多补少变式 is inferred from wording. Unrecognized forms appear under 其他移多补少. A full batch needs six usable items with at least three stems. For 移多补少 the generator also needs three different unknowns. An inadequate set gets one regeneration before an error.
- Spoken check explanations start with a hint when available. Tap 我试过了，下一步 for more. Matching reads alphabetic labels in printed order and asks for uncertain readings.
- [Optional video setup](video-demonstrations.md). No video request is sent until the button is pressed.

## Privacy and verification

Ordinary reading calls use the configured grading provider with thinking off for short responses. The tutor consults the local knowledge table before teaching. Up to 20 records go into model context, prioritizing subject and literal topic matches where known. Like grading, the local model call log contains prompts and worksheet images. Only include educational details in notes.

Run `npm run verify` for the offline checks and synthetic journeys. The three family examples live only in ignored `qa/evals/private/worksheet-tutor/`. The originals are expressions.png, verdict.png (old screen, never sent) and matching.jpg. SHA256SUMS identifies the originals. The grading targets, matching endpoints and ordered descriptions are in `qa/src/evals/worksheet.ts`.

From the repository root, `node_modules/.bin/tsx qa/src/evals/worksheet-run.ts replay` scores the last locally recorded replies without spending. Use `estimate` to see the estimated price. Only with separate approval, run `ALLOW_SPEND=1 node_modules/.bin/tsx qa/src/evals/worksheet-run.ts live <approved-cumulative-CNY-limit>`. The local ledger tracks cumulative model costs including retries. Replay and live reports stay private. A successful sample does not guarantee recognition on another photo.

To roll back, restore the previous build and leave the additive knowledge table and local data intact. No family server restart is part of local verification.
