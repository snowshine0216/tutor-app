# Spec: 喵老师 v0.6.2 — ticked choices, character boxes and Chinese 连线 graded right

Status: **Requested by the parent 2026-12-14 ("fix all of them").** Decisions D53–D57 are the agent's recommendations taken under
that request; the parent may veto any of them. Live spend still waits for the parent.
Base: `main` @ ce549dd (v0.6.1, PR #7 merged); branch `snowshine0216/v0.6.2-choice-boxes-matching`. `docs/SPEC-v0.6.1.md` still applies.

## 1. Objective

| # | Report (two 语文园地七 photos, 2026-12-14 18:39 / 18:42) | Done means |
|---|---|---|
| G1 | 读生字选一选（正确的打“√”）: she ticked shū for 叔叔 and nǎi for 奶奶 (both right), the app said ✗ "应该是 shū shu" for both | A tick on one printed choice is read as that choice; the key is one printed choice; a correction is re-marked against its own question |
| G2 | 背一背，连一连: four right lines, all shown as "连线看不清" | Lines to an unlettered right column (or bottom row) are read and marked like lettered ones |
| G3 | 背一背，填一填: 前面[是][东]，后面[是][西]。[左]面是北，[右]面是南 (all right): three ✗ with shifted keys (东→西, 左→后, 右→前) | The boxes of one blank are one item with its own key, in printed order |

## 2. Root causes (the family server's `grade_cache` replies, read-only)

- **G1a (model).** Qwen copied both printed choices as her answer (`sū shū`, `lǎi nǎi`, read_confidence 0.5), gave no `options`, and
  used the word's full pinyin as the key (`shū shu`, `nǎi nai`). The prompt has no rule for choices printed in brackets after a word
  or for a tick on a choice.
- **G1b (code).** The parent corrected the readings to `shū` / `nǎi`. `applyEdits` sent both to `/api/regrade` with `n: 2` (same
  question number) and `mergeRegrade` (`web/src/check/view.ts`) applied results by `n`, so 奶奶 took 叔叔's result (`shū shu`).
  The regrade also never saw the question's part or options.
- **G2 (code).** The model read all four pairs right (`selected` = `expected` as option text), but `matchingItems`
  (`backend/src/brain/matching.ts`) only knows letter labels (`a. …`). With none, every row became "连线看不清" and suspect.
  The model also put the top-row phrases into `options` and took 种豆得豆 (bottom row) as a left item. The skill is always
  `英语词义连线`.
- **G3 (model).** The prompt says "each blank, box or answer line is its own item", so the model split 前面[是][东] into single boxes,
  lost track of which box it was on, and shifted the keys. No rule says how to name a blank in a sentence with several.

## 3. Decisions (D53–D57)

| Id | Decision |
|---|---|
| D53 (G1b) | Regrade input and result carry `i`, the item's position on the sheet; the page merges by `i` (falls back to `n` only when no `i`). The regrade input also carries `part` and `options`. |
| D54 (G1a) | Prompt: choices printed after a word (叔叔(sū shū)) are that question's `options`; a ✓, circle or underline on one choice is her answer, `student_answer` is that one choice; `correct_answer` is exactly one printed choice. |
| D55 (G1a, calculator-side) | New pure `verifyChoice` (`shared/src/choice.ts`), run by `verifyItem` for items with ≥ 2 options and no maths check: a key that is not a printed choice but contains exactly one (shū in "shū shu") becomes that choice; her answer that lists two or more choices while the key is one is a reading to confirm (suspect, confidence ≤ 0.5), never ✗; once the key and her answer are each one choice, the mark follows them. Labels count (② = "②叔叔", B = "B. These"). Multi-choice keys (①②⑤) are left alone. |
| D56 (G2) | `matchingItems` keys an unlettered option by its text: `selected` / `expected` may be a letter or the option's text (label stripped), resolved to the option; `verifyMatch` compares text keys as well as letters. Prompt: a top row / bottom row layout is left / right, `options` holds only the right (bottom) column. Skill by subject: English `英语词义连线`, otherwise `连线`. |
| D57 (G3) | Prompt: the boxes (田字格 / 方格) of one blank are ONE item, `student_answer` her characters in order (是东); `question` is the whole sentence with each blank as ___; `part` names the blank by the printed words next to it (前面___); keys follow the meaning of the sentence, blank by blank in printed order. |

## 4. Tests and evals

- Unit: regrade merge by `i` (two items with one `n`), `verifyChoice` (key in a word's pinyin, both choices read, labels, multi-choice),
  unlettered matching, prompt tests for D54/D56/D57.
- Synthetic look-alikes (generator + truth, no child's handwriting): s13 tick choice, s14 character boxes, s15 unlettered 连一连.
  Their replies are recorded by a live run on the parent's budget; until then the free replay covers s01–s12 only.
- The two original photos go only into the git-ignored `qa/evals/private/grading/`.

## 5. Boundaries

- Always: calculator authority, confirm before marking wrong, no keys or child photos in git.
- Ask first: live model calls (recording s13–s15, a real-set A/B), baseline changes, merge if `merge:safe` refuses, family-server restart.
- Never: mark a choice ✗ while the reading lists several choices; let one question's regrade result land on another.
