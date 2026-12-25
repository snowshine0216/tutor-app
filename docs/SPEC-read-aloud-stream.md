# Read-aloud plays while it is being made (T125)

## Problem
Since 2026-12-21 Doubao sends read-aloud audio at speaking speed. A 13 s clip takes 14 to 17 s to arrive, while it took 2 to 4 s before. The app waits for the whole clip, and then:
- the page gives up after 15 s in total and the server after 20 s, so longer clips are paid for and never heard;
- the page falls back to the browser voice. When Safari blocks that voice it can report nothing. The button then stays on 正在准备朗读… and later taps are ignored.

## Behaviour
1. **Start early.** `POST /api/speak` sends the audio as it arrives: a 24 kHz WAV header, then PCM, with no `Content-Length`. The response headers wait for the first audio, so a failure before any audio is still 502 or 503 with today's JSON.
2. **The page plays it at once**, after a short buffer (about half a second), with the talk page's player (`web/src/audio/player.ts`). A short gap in delivery is not the end of the line.
3. **Time limits count silence, not length.** Server: 15 s to the first audio, then 10 s without new audio, and 5 minutes in total. Page: 20 s to the first audio, then 12 s without new audio, no total limit.
4. **The line ends at the end of its audio.** It does not wait for the usage event or the session close. Usage is still recorded once, afterwards.
5. **Paid once.** A complete clip is cached as today, also when she stops listening or the page goes away. The same text, voice and speed asked for again while it is being made joins the clip in progress from its start. An incomplete clip is never cached.
6. **A saved clip plays as today** (`x-cache: hit`, full WAV with its length, shared audio element).
7. **Failures.** Before any audio: the browser voice takes over, as today. After audio started: stop, report an error outcome, do not start again from the beginning. HTTP 200 with bytes that are not a WAV is an error and never counts as completed.
8. **Never stuck.** If the browser voice does not start within 5 s, the line ends with an error, the button is usable again and the bubble says 没有声音，请再点一次。 (English UI: No sound. Please tap again.)
9. **The latest line wins.** Stop, a new line, a new photo or the talk page silence the old line at once, and late audio of an old line is never played.
10. **iPad.** The audio context is created or resumed inside a tap. If it is not running when audio arrives, the page collects the clip and plays it with the shared audio element. Where `navigator.audioSession` exists it is `playback` while a streamed line plays and is put back to its earlier value afterwards, so the talk page's microphone is not affected.

Unchanged: the settings, the text sent to Doubao, the voice, the price, `/ws/voice`, and that no key or text is logged.

## Acceptance (T125)
| ID | Yes if | Proof |
|---|---|---|
| START | the first audio reaches the page and plays while the clip is still being made | unit |
| LONG | a clip whose audio takes longer than 20 s to arrive is heard to the end, and only silence times out | unit |
| ONCE | each clip is paid for, recorded and cached once, also after a stop, a closed page or a second request in progress, and an incomplete clip is not cached | unit |
| FAIL | every failure ends the line, and the button can be used again | unit |
| STOP | a stop, a new line or the talk page silences the old line at once | unit |
| PAGE | in the browser a slow line starts before it is complete, and ends normally | ui |
| H1 | the parent agreed to this fix; merge and deploy are not included. Hearing it on the iPad is an open task for after the merge | human |
