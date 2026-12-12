# J13 Check expressions and crossing lines

The child gets credit for writing the requested expressions. On a matching worksheet she can check the right column and confirm uncertain connections before seeing the marks.

## Sub-features

- `j13-expressions` checks complete addition and subtraction expressions against the requested target and operation.
- `j13-options` shows the printed labels and wording in top-to-bottom order during confirmation.
- `j13-matching` retains both crossing lines and marks each endpoint after confirmation.

## How to get to it (user POV)

Open 检查作业 → 从相册选 → 开始检查. Inspect the readings, correct any misread letters, then tap 都对，开始批改.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J13 '`. See `qa/e2e/journeys/j13-grading.spec.ts`.

1. Check `sheet-8.png`. The scripted model gives bare numbers and wrong verdicts. Verify four green cards, 4 / 4 and the original expressions 7+7, 15-1, 9+10 and 20-1.
2. Reopen 检查作业 and select `sheet-7.png`. Verify `b. a fruit` above `a. a pet` and the uncertain reading `a` before confirming.
3. Confirm and check 2 / 2 with the letters `a` and `b` preserved.

## Gotchas

- The matching check currently uses letter labels. An unreadable endpoint needs confirmation. A cut-off question still follows the incomplete-photo rule.
- J13 uses synthetic photos and scripted replies. The private eval covers all eight matching lines and four representations per target. See `docs/worksheet-tutor.md`.
- The chat tool that retrieves the original column has separate regression coverage described in J4.
