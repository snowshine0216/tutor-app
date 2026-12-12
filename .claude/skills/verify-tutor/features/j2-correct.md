# J2 Correct a reading

When 喵老师 misreads an answer, the child types what she really wrote before anything is marked. The calculator
re-checks her corrected answer, and the mark follows her version. An explanation fetched in the background for the
misread answer is never shown.

## Sub-features

- `j2-edit` lets her edit any reading on the confirm step (`第 N 题的答案` textbox), most often the yellow `unsure` one.
- `j2-recheck` re-checks a corrected math answer with the calculator. Other subjects go to `/api/regrade`; no journey drives that yet.
- `j2-drop` keeps the explanation for the old reading (keyed by question and answer) from showing: only the remaining mistake has 听讲解.
- `j2-save` saves the attempts with her corrected answer.

## How to get to it (user POV)

- 检查作业 → photo → 开始检查 → change the answer in a "我看到你写的是" box → 都对，开始批改.

## Driving it with Playwright

Preconditions:

- A fresh fake-mode instance. Photo `sheet-6.png`: item 2 (`7 + 6 =`) is read as `12` at confidence 0.6, and she really wrote 13.
- Spec: `qa/e2e/journeys/j2-correct.spec.ts`. Run: `npm run verify:e2e -- --grep J2`.

- **Read it.** Pick `sheet-6.png` and click `开始检查`. The `.it.unsure` textbox holds `12`, and an `/api/explain` call for the misread answer returns 200.
- **Correct it.** Fill the textbox `第 2 题的答案` with `13`.
- **Confirm.** Click `都对，开始批改`. The page shows `答对 4 / 5 题`. Item 2 shows `写了 13`. Open the one remaining 听讲解 on item 3. Its explanation covers 9 + 4 and contains no 7 + 6.
- **Side effect.** `POST /api/attempts` returns `{ saved: 5 }`, and its body has `{ question: '7 + 6 =', student: '13', right: true }`.

## Gotchas

- An interrupted read-aloud used to revoke a clip's `blob:` URL while the audio element was still loading it. That
  logged `net::ERR_FILE_NOT_FOUND`, and J2 failed 2 of 3 runs. It was fixed in `web/src/voice/playback.ts`. Re-run with
  `--repeat-each 10` after touching playback.
- The textbox names count from 1 (`第 2 题的答案`), while `.items .it` is indexed from 0.
