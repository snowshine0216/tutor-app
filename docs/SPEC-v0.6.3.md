# Spec: 喵老师 v0.6.3 — questions read short, numbers in English read in English

Status: **Requested by the parent 2026-12-14.** D58–D60 follow the parent's two answers (keep R60/R61 box teaching; one rule
for 聊一聊 and 拍照读题). Live voice tries wait for the parent.
Base: `main` @ 8a7acd7 (v0.6.2, PR #8 merged); branch `snowshine0216/v0.6.3-short-reading`. `docs/SPEC-v0.6.2.md` still applies.

## 1. Objective

| # | Report (聊一聊, 2026-12-14) | Done means |
|---|---|---|
| H1 | Asked "what is this question about", the tutor talked too much (method, tips, examples) | It only reads the question. Maths written in English: read the English, then say what it means in Chinese. An English-test question: read the question and all its options in English, nothing more. Tips only when she asks how to do it. |
| H2 | "8 cards" was spoken as 八 + "cards" | A number inside English text is spoken in English ("eight cards") |

## 2. Root causes

- **H1 (prompt).** `personaFor` told the tutor, when she asks what a question means, to "讲题目在问什么" and, for any question, to
  "先问她怎么想，再一步一步引导，用手指、苹果…" — so every "what does it say" became a lesson. `sheetText`'s `next` said
  "每次讲她问的那一项". No rule separated *read it* from *how do I do it*.
- **H2 (data).** Tool results and the 拍照读题 page give the voice model "8 cards" with a digit; the Chinese-default realtime voice
  says digits in Chinese.

## 3. Decisions (D58–D60)

| Id | Decision |
|---|---|
| D58 (H1) | Persona: "读题 / 这题什么意思 / 讲的是什么" = read only, as printed. Maths in English: English first, then one or two short Chinese sentences on what it asks. English subject: question and every option in English, no explanation. Then stop and ask for her answer. Method, tips and step-by-step guiding only after "怎么做 / 我不会 / 给我提示". Reading the printed text in full is not cut by the two-sentence limit. `sheetText.next` says the same. R60/R61 (boxes taught first) are kept unchanged (parent, 2026-12-14). |
| D59 (H2, data) | New pure `spokenNumbers` (`shared/src/spoken.ts`): in a string with Latin letters and no CJK, a stand-alone whole number 0–100 becomes English words ("8 cards" → "eight cards"); times (7:30), decimals, ordinals (1st) and Chinese strings are untouched. `spokenDeep` applies it to every string of a value. Applied at the three places text reaches the voice model: tool results (`makeTools().run`), the new-photo sheet (`relay` `withSheet`) and the 拍照读题 page (`routes/voice.ts`). |
| D60 (H2, prompt) | Persona: numbers inside English sentences are said in English, never mixed (8 cards → eight cards). |

## 4. Tests and evals

- Unit: `spoken.test.ts` (cases above), runner result spelled, `withSheet` spelled, persona prompt tests for D58/D60, `sheetText.next`.
- Free replay `npm run eval -- grading` (persona is not in the grading prompt; expected unchanged).
- Live: a 聊一聊 try on an English sheet and an English maths sheet, on the parent's go-ahead.

## 5. Boundaries

- Always: calculator authority, confirm before marking wrong, boxes taught first (R60/R61).
- Ask first: live voice spend, merge if `merge:safe` refuses, family-server restart.
- Never: change the printed text's meaning when spelling numbers; spell numbers in Chinese text or in maths expressions without letters.
