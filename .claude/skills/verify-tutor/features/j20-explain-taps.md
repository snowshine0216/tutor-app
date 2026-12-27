# J20 Explain taps

Opening 看整句意思 or playing 听讲解 in 拍照读题 counts the question once per photo reading. 学习情况 displays the count without changing accuracy and can start a worksheet or delete the explanation record.

## Sub-features

- `j20-count` Opening the meaning and playing the explanation twice gives one count. A new reading of the same photo adds one.
- `j20-summary` The accuracy and summary stay the same. 答题记录 can show the count for a matching question.
- `j20-list` 听过讲解的题 uses the subject and date filters and its own pages. Each question can start a worksheet or be deleted after confirmation.

## How to get to it (user POV)

1. In 拍照读题 choose a photo, then tap 学会了，看题目 if the photo has a knowledge point.
2. Tap 看整句意思, then 听讲解 twice. Open 家长 → 学习情况 and find the question under 听过讲解的题.
3. Read the same photo again and tap 看整句意思. In 学习情况 check the new count and the accuracy.
4. Tap 生成练习单 on the explained question. Return to 学习情况, tap 删除 and confirm.

## Driving it with Playwright

`QA_PORT=8797 npm run verify:e2e -- --grep J20` runs both the 1280 px and 390 px cases. Each uses a private fake instance with follow-up off, `sheet-7.png` and a scripted English worksheet.

- At 1280 px, check `3 count-one-1280` and `5 count-two-same-accuracy-1280` for the counts, `6 practice-1280` for practice and `7 delete-1280` for the empty text after deletion.
- At 390 px, check `3 count-one-390` and `5 count-two-same-accuracy-390` for the counts, `6 practice-390` for practice and `7 delete-390` for the empty text after deletion.

## Gotchas

Knowledge-point explanations and 听中文题意 for math printed in English do not count. Each fresh photo reading can contribute one count per question. Repeated taps within a reading preserve its first count. The fake providers make no external calls.
