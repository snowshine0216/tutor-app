# Second unseen set: 20 retrieval cases

[Plan A](plan-tutor-explanations.md#small-retrieval-eval) · **Confirmed 2026-12-22, with a ¥5 limit.** The first 21 unseen cases are spent. This set checks the next method: the explaining model picks the note from the titles.

- **Cases 63 to 70** are below. They use the 15 made-up notes in [the first set](draft-retrieval-cases.md#the-15-notes).
- **Cases 71 to 82** use her real notes, so they are in the ignored `qa/evals/private/retrieval/draft-real-note-cases-2.md`.
- **All 20 are Final.** Nobody who writes the prompt may see them. The 62 older cases are now all Tune.

| # | Subject | Question | Skill | Right notes | Must not get |
|---|---|---|---|---|---|
| 63 | Maths | 停车场有 7 辆车，又开来 8 辆。现在一共有几辆？ | 解决问题（应用题） | M1 凑十法 | M5 谁比谁多几 |
| 64 | Maths | 妈妈买了 15 个鸡蛋，用掉 7 个。还剩几个？ | 解决问题（应用题） | M2 破十法 | M1 凑十法 |
| 65 | Maths | 10 根小棒捆成 1 捆。1 捆和 5 根，一共是多少根？ | 11～20的认识 | M6 十几的组成 | M1 凑十法 |
| 66 | Maths | 操场上有 4 个女孩，又来了 5 个。现在有几个女孩？ | 解决问题（应用题） | none | M1 凑十法 |
| 67 | Maths | 小红有 7 本书，小明有 6 本书。两人合起来比 12 本多，还是比 12 本少？ | 解决问题（应用题） | M1 凑十法, M3 比大小 | M2 破十法 |
| 68 | 语文 | 哪个字的意思和“快”相反？跑、慢、车 | 反义词 | C4 反义词 | C3 量词 |
| 69 | English | I ____ seven years old. | 常用词 Sight words | E1 am, is, are | E2 a and an |
| 70 | English | Count the stars and write the number word: ★★★★ | 数字 Numbers | none | E2 a and an |

## Judgement calls

| Case | My choice | The other view |
|---|---|---|
| 66 | 4 + 5 gets nothing, because it does not pass ten | 凑十法 is close enough |
| 67 | Needs two notes: add first, then compare | 凑十法 alone is enough |

## Pass mark

The same bar as before, scaled to 20 cases: at most 2 right notes missed, at most 2 unrelated notes, and nothing returned whenever nothing fits. A model can answer differently each time, so the set runs 3 times and **every** run must pass.

## Cost estimate

| Part | Calls | Expected | If every reply is very long |
|---|---|---|---|
| Writing the prompt: 62 old cases, up to 3 versions | 186 | ¥1.3 | ¥8.4 |
| Final check: 20 new cases, 3 runs | 60 | ¥0.4 | ¥2.7 |
| **Total** | **246** | **about ¥1.8** | **¥11.1** |

- **Proposed limit: ¥5.** The run stops there.
- **Basis:** DeepSeek Flash at its peak price (USD 0.30 per million tokens in, 1.20 out, checked 2026-12-10) and ¥7.1 to the dollar. Off-peak costs half.
- **Tokens per call:** 1,000 in, which covers her longest title list. 600 out expected, because 48 recorded explanation calls averaged 541 and the longest was 959. The last column uses 5,000 out.
- **Not measured yet:** how much longer she waits for an explanation. The test records it.
