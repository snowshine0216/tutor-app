# J26 Diary and voice dictation

The child can write a daily diary on 今天, keep both texts when two devices edit the same day, retry failed saves from any day, and speak into the diary or a task note with editable correction marks.

## Sub-features

- `j26-diary-save` types a diary entry, reloads the page to confirm persistence, and switches to another day with its own separate entry.
- `j26-diary-retry` aborts one save, navigates to the next day, confirms the warning names the failed day above the box, taps 再试一次, and verifies the text after reload.
- `j26-diary-merge` writes the same day from two browser contexts, shows the merge notice, and keeps both texts after reload.
- `j26-voice-diary` records with the fake microphone, checks the outgoing request is a valid 16 kHz mono WAV, shows yellow marks for corrected characters, edits the text box, taps 放进日记, and verifies it after reload.
- `j26-voice-note` records for a task's 备注, inserts with 放进备注, and verifies it after reload.
- `j26-voice-error` handles a 502 speech failure with 再说一次 while keeping typing usable and saved.

## How to get to it (user POV)

1. Tap 今天. Scroll under the tasks to 今天的日记 and type directly; saving runs 600 ms after typing stops and on blur, day change, tab switch or hiding the page.
2. Tap 🎤 说日记 under the diary, or open a task's 记一记 and tap 🎤 用说的 under 备注. Speak, then tap 说完了.
3. Check the highlighted corrections, edit inside 可以自己再改, toggle 用原来听到的 / 用改好的 if needed, and tap 放进日记 or 放进备注.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J26`. This spec sets Chrome fake microphone launch flags (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`) for its file only, uses separate weeks starting in February–March 2027, and routes `/api/dictation` so no paid calls run. Steps capture 1280 and 390 px with no horizontal scroll at 390 px.

## Gotchas

`J26 b` aborts one diary PUT and expects `net::ERR_FAILED`. `J26 f` returns one HTTP 502 for `/api/dictation` and expects the corresponding HTTP and console entries. Each case uses its own fixed week so runs stay isolated from J20.
