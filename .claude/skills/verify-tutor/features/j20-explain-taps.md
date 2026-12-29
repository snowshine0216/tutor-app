# J20 Explain taps

Opening 看整句意思 or playing 听讲解 in 拍照读题 counts the question once per photo reading. 学习情况 displays the count without changing accuracy and can start a worksheet or delete the explanation record. The page of 听过讲解的题 stays in the address after a reload, apart from the page of 答题记录.

## Sub-features

- `j20-count` Opening the meaning and playing the explanation twice gives one count. A new reading of the same photo adds one.
- `j20-summary` The accuracy and summary stay the same. 答题记录 can show the count for a matching question.
- `j20-list` 听过讲解的题 uses the subject and date filters and its own pages. Each question can start a worksheet or be deleted after confirmation. After a reload, 听过讲解的题 and 答题记录 keep their own page numbers.

## How to get to it (user POV)

1. In 拍照读题 choose a photo, then tap 学会了，看题目 if the photo has a knowledge point.
2. Tap 看整句意思, then 听讲解 twice. Open 家长 → 学习情况 and find the question under 听过讲解的题.
3. Read the same photo again and tap 看整句意思. In 学习情况 check the new count and the accuracy.
4. Tap 生成练习单 on the explained question. Return to 学习情况, tap 删除 and confirm.
5. Open 学习情况 with more than 20 answer records and more than 20 explained questions, go to page 2 of each list, and reload.

## Driving it with Playwright

`QA_PORT=8797 npm run verify:e2e -- --grep J20` runs both the 1280 px and 390 px cases. Each uses a private fake instance with follow-up off, `sheet-7.png` and a scripted English worksheet. The reload step starts a second private instance seeded with 21 explained questions and 21 answer records.

- At 1280 px, check `3 count-one-1280` and `5 count-two-same-accuracy-1280` for the counts, `6 practice-1280` for practice, `7 delete-1280` for the empty text after deletion, and `8 pages-survive-reload-1280` for both page numbers after reload.
- At 390 px, check `3 count-one-390` and `5 count-two-same-accuracy-390` for the counts, `6 practice-390` for practice, `7 delete-390` for the empty text after deletion, and `8 pages-survive-reload-390` for both page numbers after reload.

## Gotchas

Knowledge-point explanations and 听中文题意 for math printed in English do not count. Each fresh photo reading can contribute one count per question. Repeated taps within a reading preserve its first count. The fake providers make no external calls. 答题记录 uses `page` in the address; 听过讲解的题 uses `explainedPage`.
