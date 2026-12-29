# J26 Diary and voice dictation

The child can write a daily diary on 今天, keep both texts when two devices edit the same day (using the server's exact `other` text so overlapping and identical paragraphs are kept), compose Chinese text without sending half pinyin, retry failed saves from any day (once in the unsaved notices of 今天), and speak into the diary or a task note with editable correction marks, safe switching, task-rename tracking, unmount microphone stop, and double-tap protection.

## Sub-features

- `j26-diary-save` types a diary entry, reloads the page to confirm persistence, and switches to another day with its own separate entry.
- `j26-diary-retry` aborts one save, navigates to the next day, confirms the warning names the failed day once in the unsaved notices of 今天 (and not again above the diary box), taps 再试一次, and verifies the text after reload.
- `j26-diary-merge` writes the same day from two browser contexts, shows the merge notice, and keeps both texts after reload.
- `j26-diary-overlap-merge` holds a delayed save on device B while typing more after `我` while device A has saved `今天我和妈妈去公园玩了。`, confirming both texts stay whole with no dropped characters at 1280 and 390 px.
- `j26-diary-identical-merge` saves `晴天\n\n小猫` on device A, holds device B's `晴天` save while B edits to `雨天`, releases the response, and verifies `雨天`, `晴天` and `小猫` all stay on both page and server at 1280 px.
- `j26-diary-ime` composes Chinese phrases via CDP, leaves an open syllable, confirms the status does not say `正在保存…`, reloads, and verifies only chosen text was saved at 1280 and 390 px.
- `j26-voice-diary` records with the fake microphone, checks the outgoing request is a valid 16 kHz mono WAV with nonzero PCM samples, shows yellow marks for corrected characters (or `去掉了重复的字。` when words were only removed), edits the text box, taps 放进日记, and verifies it after reload.
- `j26-voice-note` records for a task's 备注, inserts with 放进备注, and verifies it after reload.
- `j26-voice-error` handles a 502 speech failure with 再说一次 while keeping typing usable and saved.
- `j26-voice-switch-guard` leaves a diary result uninserted, taps 🎤 用说的 on a task note, confirms only the switch prompt shows `上一段话还没放好，先放好还是不要了？` with `去放好` and `不要了` (not duplicated by the banner), and restores the old result on `去放好` at 1280 and 390 px.
- `j26-voice-double-tap` double-taps `放进日记` at 1280 and 820 px and confirms `已放进日记` appears without starting a new recording.
- `j26-voice-card-removed` deletes a task while a refresh is held and recording is live, releases the refresh, and verifies the card disappears and the microphone track stops (`ended`) immediately at 390 px.
- `j26-voice-focus` speaks a task note, holds `/api/dictation` while typing in the diary at 1280 px, releases the speech reply, and verifies focus stays in the diary box (next typed letters land there) while the result remains offered in the note's panel.

## How to get to it (user POV)

1. Tap 今天. Scroll under the tasks to 今天的日记 and type directly; saving runs 600 ms after typing stops and on blur, day change, tab switch, hiding or closing the page. Small saves use `keepalive`; larger saves resend on hiding. Text over 20,000 characters is kept in the box and says `太长了，请删短一点再保存。`.
2. Tap 🎤 说日记 under the diary (disabled while that day could not be loaded), or open a task's 记一记 and tap 🎤 用说的 under 备注. Wait until 正在听……慢慢说 replaces 正在打开麦克风… (setup times out after 10 s), speak, then tap 说完了.
3. Check the highlighted corrections, edit inside 可以自己再改, toggle 用原来听到的 / 用改好的 if needed, and tap 放进日记 or 放进备注. Focus moves to the next control of the same panel after each transition.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep J26`. This spec sets Chrome fake microphone launch flags (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`) for its file only, uses separate weeks starting in February–May and August–September 2027, and routes `/api/dictation` so no paid calls run. Steps capture 1280, 820 and 390 px with no horizontal scroll at 390 px.

## Gotchas

`J26 b` aborts one diary PUT and expects `net::ERR_FAILED`. `J26 f` returns one HTTP 502 for `/api/dictation` and expects the corresponding HTTP and console entries. Each case uses its own fixed week so runs stay isolated from J20 and J27. Text that could not be saved, and a voice result that was not put anywhere yet, may be gone after a reload or closing the app (accepted by the parent on 2026-12-29); an ordinary save already on its way uses `keepalive` when small enough. Tapping `重说` and completing a second recording replaces the previous voice result. When tapping a button while a Chinese syllable is still open, the browser commits the visible letters into the box, and what is in the box is saved.
