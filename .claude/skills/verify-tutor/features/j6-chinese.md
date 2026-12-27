# J6 语文 check: 怎么拼 and 怎么写

On a 语文 sheet, each item can show how to spell its pinyin (initial + final → syllable, the tone and where the tone mark
goes, with 读一读), and how to write its characters (stroke-order animation, then 一笔一笔 one stroke per tap). Wrong items
also get 讲给我听 with a 语文 explanation.

## Sub-features

- `j6-marks` marks a 语文 sheet; `check.kind` is `none`, so the model's verdict stands (no calculator).
- `j6-spell` makes 🔤 怎么拼 show `d + a → dà` and `第四声，声调标在 a 上`; 读一读 reads it aloud.
- `j6-write` makes ✍️ 怎么写 draw the right character's strokes; 一笔一笔 counts `（第 n / total 笔）`.
- `j6-explain` makes 讲给我听 show the 语文 explanation and hint.

## How to get to it (user POV)

- 检查作业 → photo of a 语文 sheet → optionally tap 语文 → 开始检查 → 都对，开始批改 → tap 讲给我听 to open the written fallback, then 怎么拼 or 怎么写.

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance. Photo `sheet-4.png` (语文：拼音和写字): item 3 `dā` should be `dà`, and item 4 `由` should be `田`.
- Stroke data is served by `serveStrokeData(page)` (`qa/e2e/journeys/strokes-fixture.ts`), a synthetic two-stroke file in place of jsDelivr.
- Spec: `qa/e2e/journeys/j6-chinese.spec.ts`. Run: `npm run verify:e2e -- --grep J6`.

- **Marks.** Pick `sheet-4.png`, click `语文`, `开始检查`, then `都对，开始批改`. The page shows `答对 2 / 4 题` and two `.it.bad`.
- **怎么拼.** In the card containing `给“大”注音`, check that 怎么拼 is hidden. Click 讲给我听 and then `🔤 怎么拼`. `.pinyin-formula` reads `d + a → dà`, and the steps include `第四声，声调标在 a 上`.
- **怎么写.** In the card containing `tián`, check that 怎么写 is hidden. Click 讲给我听 and then `✍️ 怎么写`. The box labelled `“田”的笔顺` has an `svg`, and there is no `笔顺动画需要联网` note. Click `一笔一笔`; it reads `（第 1 / 2 笔）`.
- **讲给我听.** In the same card, listen to the written fallback, then click `我试过了，下一步`. `.ex` contains `中间是一个“十”`.

## Gotchas

- Without the route, hanzi-writer fetches `cdn.jsdelivr.net/npm/hanzi-writer-data@…/田.json`. Offline, it shows the
  still character and the 联网 note, and the failed request fails the console check.
- The stroke data is synthetic (2 strokes). Do not assert the real stroke count of a character.
- `qa/fixtures/replies/explain-chinese.json` must sort before `explain.json`: the first reply whose `promptIncludes` matches wins.
- Right items can show 怎么写 or 怎么拼 immediately. Wrong items show them after the answer is revealed. Scope a locator to a card with `filter({ hasText })`.
