# Spec: 喵老师 v0.6.4 — the chat never goes silent without saying so

Status: **Approved by the parent 2026-12-14 ("agree").** Live voice runs were approved for the diagnosis (three short runs).
Base: `snowshine0216/v0.6.3-short-reading` @ a0f204e (= `main` c487471 + hand-off); branch `snowshine0216/v0.6.4-voice-watchdog`.
`docs/SPEC-v0.6.3.md` still applies.

## 1. Objective

| # | Report (聊一聊 on the iPad, 2026-12-14, family server on 0.6.3) | Done means |
|---|---|---|
| I1 | After a photo, the opener played, she said "yes go on" and the tutor never answered. Her line stayed faded (not finished), no error was shown, the page still looked live | If nothing reaches the page within 8 s of her speaking, the page says "喵老师没听到，再说一次好吗？" and reconnects by itself. When a photo is on screen, the new conversation is about that photo |
| I2 | The server log said nothing about the voice session, so the failure could not be diagnosed | The server logs each voice session's start, Doubao log id, reconnects, errors and end (ids and codes only, never what she or the tutor said) |

## 2. Diagnosis (evidence)

- Three live runs of the same flow on 0.6.3 through the real relay and Doubao (look-alike Unit 2 sheet, "yes go on" clip):
  plain, said over a long reading, said over the opener. Every time Doubao finished her line within about 1 s and replied.
  Logs: the session scratchpad `live-{head,overlap,opener}.log` (not kept in git).
- The screenshot: her line has the `.cap.open` style (an unfinished transcript), there is no `.bad` error line and no turn count, and the photo bar shows the page is live.
  So events stopped reaching the page after an interim transcript. The root cause, a stalled page↔server link or a voice session that died without saying so, cannot be told apart without I2.
- A real gap either way: the relay logs nothing, and the page has no way to notice a link that stays open but carries nothing.

## 3. Decisions (D61–D63)

| Id | Decision |
|---|---|
| D61 (I1) | Pure `stalled(last, now)` in `web/src/talk/watchdog.ts`: true when the last relay message the page got was her `userText` (finished or not) and nothing has arrived for `STALL_MS` = 8 s. Live replies start 1–4 s after her line ends (live logs). A tool call sends `tool` at once, so a slow tool does not count as a stall. |
| D62 (I1) | On a stall, `useVoiceChat` shows the notice "喵老师没听到，再说一次好吗？", closes the stalled socket without ending the chat, and opens a new one. It keeps the mic and the speaker. After `ready`, it sends the last photo's sheet again, which opens a new conversation about that photo (the F6 rule), and re-sends mute if the mic is muted. The notice stays until she speaks again: the new session's first line comes within milliseconds, so clearing on the tutor's line would hide it. A new socket that cannot connect ends the chat with the existing "连不上喵老师" error, so it never loops. |
| D63 (I2) | `VoiceEvents.log(event, fields)`: the provider reports `voice connected` {logid, reconnect}, `voice upstream closed` {code}, `voice server error` {code}, `voice reconnect` {attempt} and `voice failed` {message}. The relay adds `voice session ready` {sessionId, photo} and `voice session ended` {sessionId}. `/ws/voice` writes them with `req.log.info`, so they go to the family server's terminal. No transcript, prompt, sheet or key is ever logged. |

Saving across a reconnect needs no change. When the stalled connection closes it saves the sheet's settled answers, and the
new one saves the sheet again when the chat ends. 学习情况 counts only the latest check of a sheet (D18, worksheet id = photo
hash), so the sheet counts once. A D64 that skipped answers already saved was tried and dropped: it made the latest check
hold only the new answers, which hid the rest (J18 caught it).

## 4. Tests and evals

- Unit: `watchdog.test.ts` (D61); `provider.test.ts` logs connect, reconnect and failure (D63); `relay.test.ts` logs ready and end, never text (D63).
- E2E: new journey J18 (`qa/e2e/journeys/j18-talk-stall.spec.ts`). A photo, then a fake voice session that hears her and goes silent
  after an unfinished caption → the notice → a new session about the same photo → she answers and the tutor replies.
  Feature file `j18-talk-stall.md`, README entry, `npm run feature-map`.
- No prompt change: no eval needed.
- Live: on the parent's go-ahead, a 聊一聊 try on the iPad after the family server restart.

## 5. Boundaries

- Always: one photo = one conversation (F6, R62); nothing she or the tutor said goes into the server log; the chat never stops silently.
- Ask first: live voice spend, the merge if `merge:safe` refuses, family-server restart.
- Never: reconnect in a loop; reconnect after she pressed 结束 or left the page.
