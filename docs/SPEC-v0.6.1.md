# Spec: 喵老师 v0.6.1 — knowledge boxes first, every option explained, one photo = one conversation

Status: **Requested by the parent 2026-12-13 (evening report F1–F7, "fix all of them and add regression tests").** Decisions D45–D52
are the agent's recommendations taken under that request; the parent may veto any of them. Live spend still waits for the parent.
Base: `main` @ 6aa3d39 (v0.6.0, PR #6 merged); branch `snowshine0216/v0.6.1-teach-options-photo`. `docs/SPEC-v0.6.md` still applies.

## 1. Objective

| # | Report | Done means |
|---|---|---|
| F1 | HANDOFF.md still says "merge only on the parent's go-ahead" | HANDOFF names `npm run merge:safe -- <pr>` for low-risk PRs and the parent's go-ahead for the rest, as CLAUDE.md does |
| F2 | Grading takes 20–35 s on real photos (target 20 s) | The cause is measured; the fix is chosen from live numbers, not guessed |
| F3 | Settings model switch and Lab not seen in the iPad logs | Evidence that both are used and work, and that they work in Safari's engine at iPad size |
| F4 | English sheets: the 知识点总结 / 解题方法提示 boxes are never taught, in 拍照读题 or 聊一聊 | When she asks to read the questions, the tutor teaches the boxes first, like a teacher, and never skips them |
| F5 | A wrong answer in 聊一聊 explains only the right option | The tutor also goes through the other options: what each means, why it is not chosen, what to watch |
| F6 | Several photos in one 聊一聊 chat: answers come from the previous sheet | Each new photo starts a clean conversation about that photo; its content is shown at the top |
| F7 | Her answer "Take a photo." was taken as a command | An answer that is one of the current question's options is recorded as an answer, never as a request |

## 2. Root causes (code reading and the family ledger, 2026-12-13)

- **F2.** 55 grading calls since 2026-12-11 run Qwen at effort **medium** (Settings): mean 18.0 s, max 39.9 s. Latency follows output
  tokens at ≈ 95 tok/s; reasoning is 60–65 % of them (e.g. 36.1 s = 3812 out, 2555 reasoning). Input (≈ 3.6 k tokens) is not the cost.
  Low effort was no faster on 2026-12-10 (19 calls, mean 22.7 s): the 1024 budget hardly binds. Only "off" halves the output
  (Lab: 953 tokens, 13.7 s), and its accuracy on the synthetic set is unmeasured. The real-set baseline at **low** on 302edb9
  (before v0.6) met the target: p50 13.7 s, p90 19.6 s, accuracy 86 %. Since then the family server moved to medium, and v0.6
  asks for each question's options and the boxes verbatim (more visible output). The synthetic set is too small to show this
  (low p90 12.3 s).
- **F3.** The ledger shows 34 Lab runs (2026-12-10/11) and the grading effort switched from low to medium on 2026-12-11, so both are
  used. The ledger has no device column, so "on the iPad" cannot be read from it; the e2e journeys J7/J8 run in Chrome only.
- **F4.** Grading keeps the boxes in `notes` (T63), but `sheetForVoice.next` (`backend/src/voice/tools/sheet.ts`) starts with
  "confirm readings", and the persona sends notes only through `read_sheet_text` when she asks for them. 拍照读题 reads one
  question (`backend/src/brain/reading.ts`): its JSON has no field for the boxes, so they are dropped.
- **F5.** `afterWrong` / `afterReveal` (`turns.ts`) and the explain prompt (`prompts.ts`) speak about her answer and the right one only.
  `explainNeeds` does not pass the options, and a practice reveal carries no choices.
- **F6.** A photo given during a chat is graded and *held* until the voice model calls `check_homework` (`web/src/talk/held.ts`).
  Until then the model only knows the old sheet, and the old conversation stays in its context.
- **F7.** Nothing stops `check_homework` when her words are an option ("Take a photo." in a practice set); the persona tells the
  model to call it on "我拍好了"-like phrases.

## 3. Decisions (D45–D52)

| Id | Decision |
|---|---|
| D45 (F6) | A photo taken during a chat is a new conversation. The page grades it and sends `{type:'sheet', reply}`. The relay saves the previous sheet's attempts, closes the voice session, opens a fresh one whose instructions hold the new sheet, loads the sheet into the tools, and tells the page `reset` (captions cleared). The tutor greets the new photo in one line. The sheet panel sits at the top, above the captions, with the knowledge boxes and each question's options. A tutor-requested photo takes the same path. |
| D46 (F7) | Code refuses `check_homework` when her last finished sentence matches an option or choice of the current sheet or practice set (case and punctuation ignored); the result says it is her answer and to call `record_attempt`. The persona and the tool description say the same. |
| D47 (F4, 聊一聊) | `sheetForVoice` and `read_sheet_text` (whole sheet) carry `teach_first` (the boxes, verbatim). `next` says: teach each box first like a teacher (read it as printed, English in English, say what it means with an example, ask one small question), then the questions. Never skip them. |
| D48 (F4, 拍照读题) | The lesson JSON gains `points: [{text, explain}]` (each box verbatim + a short explanation). The read-along shows them as the first steps, before the question's key words. The reading voice persona teaches them first. |
| D49 (F5) | Explain input carries `options`; the explain prompt adds, for an options question, each other option's meaning and why it does not fit, and what to watch. First miss: what her chosen option means and why it does not fit (no answer). Once settled (right on a retry, or revealed), go through every option. Practice reveals carry `choices`. |
| D50 (F2) | No effort change without numbers. A live A/B on the **real** set (the Lab photos, Qwen off / low / medium, 3 repeats each, ≈ ¥0.16 per effort, ≈ ¥0.5 in all) reports accuracy, silent misreads and p50/p90 latency on the current prompt; the parent picks the grading effort in 设置 from it (baselines are the parent's). Until then the target stays unmet and is listed as open. Commands (the parent runs them with `!`): `ALLOW_SPEND=1 npm run eval -- grading --set real --data <main checkout>/backend/data --mode live --models qwen --effort <off|low|medium> --repeats 3 --budget 0.3` (without `--data` the worktree's empty dev database gives 0 cases). **Result (7db679e, ¥0.32, rescored with R63 pairing):** off 78.0 % per blank, 4 silent misreads (3.3 %), p50/p90 5.0/11.8 s; low 87.0 %, 2 (1.6 %), 13.8/18.9 s; medium 89.4 %, 1 (0.8 %), 16.8/41.6 s; no guessed cut-off. Off fails the confirm-first rule; medium's gain is 3 of 123 blanks, inside the noise band, for twice the p90. |
| D51 (F3) | Close with the ledger evidence plus J7/J8 run at iPad size. Playwright WebKit is not installed (no download), so the run used Chrome at 820 × 1180: both passed with no sideways scroll (`qa/runs/20261213-102517-6932542-e2e`, a one-off copy of the specs with the iPad viewport). By design J7/J8 stay Mac journeys (parent pages). A look on the real iPad's Safari is a human check. |
| D52 (F1) | HANDOFF says what CLAUDE.md says about merging. |

## 4. Boundaries

- Always: calculator authority, confirm before marking wrong, English read in English first, no keys or child photos in git.
- Ask first: live model calls (F2 A/B), baseline changes, merge, family-server restart.
- Never: drop the knowledge boxes, judge an answer in the voice model, keep an old sheet's conversation after a new photo.
