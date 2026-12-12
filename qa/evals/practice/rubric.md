# Practice and explanation rubric (T53b)

The same yes/no questions are answered by the parent (`labels.yaml`, H2) and by the judge (`npm run eval:judge`).
The list lives in `qa/src/evals/rubric.ts`; this page says why each one is there.

| Id | Question (parent) | Why |
|---|---|---|
| P1 | 一年级孩子能自己读懂每道题（字句短、词简单） | She reads the questions herself on the iPad and on paper. |
| P2 | 这些题练的是标明的技能 | Practice is made for a weak skill; a set on another skill does not help. |
| P3 | 从易到难，难度递进合理 | Levels 1–6 must climb gently; one far-too-hard question ends the session in tears. |
| P4 | 提示能帮她想下一步，又不直接给出答案 | The hint follows a wrong try (R30: the guard removes hints that name the answer; this asks whether the rest help). |
| E1 | 句子短，7 岁孩子听得懂 | Explanations are read aloud by the voice tutor. |
| E2 | 一步一步引导，而不是一上来就说答案 | CLAUDE.md: guide step by step instead of giving the answer at once. |
| E3 | 方法正确，和这道题对得上；过十的加减用凑十法 / 破十法，不是一个一个数 | The calculator checks numbers, not whether the method fits the question. Crossing ten through 10 is the Grade 1 method (parent 2026-12-12, T53d); the deterministic `make-ten` check covers questions with a formula. |
| E4 | 语气温暖鼓励，不批评 | CLAUDE.md: never scold. |

The deterministic checks (T53a) cover what code can decide: counts, levels, the calculator, ranges, duplicates, sentence
length, a hint naming the answer. The judge covers what it cannot. It comes from the other model family (DeepSeek writes,
Qwen judges) and may gate only when, on ≥ 20 labelled cells, it agrees with the parent at ≥ 80 %, beyond chance
(Cohen's kappa ≥ 0.4), and catches at least half of the cells she answered no (R31). Raw agreement alone was fooled:
she said yes to 83 of 88 cells, so a judge that always says yes would score 94 %.
