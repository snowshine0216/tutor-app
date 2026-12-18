# 拍照读题 repair plan for review

Draft, 18 December 2026. Investigation baseline `c4ad805` on `fix/trust-audit-3-6`, with the same tracked tree as main at `9328b4c`. No repairs or test changes yet. [Execution checklist](todo-photo-reading-turns.md).

The goal is one visible, audible outcome for each action on the current question. The work covers 拍照读题 and the checks that exercise it. Preserve the calculator, language policy, first-answer history, safeguards against guessing and existing behavior on other pages. This revises the English fill-in restriction in [D71](../docs/SPEC-v0.6.5.md) and refines when [reading review](../docs/SPEC-reading-review.md) asks a follow-up.

## What the evidence establishes

Read-only inspection of the 17 December Singapore-time usage records, matching worksheet generation outputs and stored attempts was paired with in-memory replay through the current parser, voice kit and relay. The family server started before the latest relay and storage changes. The records lack final-versus-interim speech events, tool invocations, browser settings and live audio. Do not infer those from usage counts. Keep private material out of fixtures and commits.

| Report | Finding and evidence | Proposed enforcement |
|---|---|---|
| Answers in #1–4 | Reading records 778, 796 and 815 classified Q5, 13, 14, 15 and 17 as fills with empty keys. All five returned unchecked on replay. The matching generated exercises had answers. Q11 with printed choices accepted “Do”. #2 repeats #1, so keep both Do variants. | One typed, server-only answer policy for speech, tools, text and storage. |
| Redundant prompts and stalled Yes in #5–6 | In auto mode a final Yes after the understanding check produced zero moves and reads. After the next-question prompt a final Yes produced one of each. Interim yes, repeated 耶下一题下一题 and auto-off produced zero. The hearing label is consistent with interim input. The exact second Yes event is unknown. A one-item replay asked for the next item. | One question order and one pending action for the turn. Eliminate navigation by matching the tutor's prose. |
| Meaning and review in #7 | The matching Lucy question was saved at 19:35:42 as an undeleted blank review. The word chip proves the UI detected the word. The response skipped its meaning. The save banner sits above the card and the lower review button only knows about its own clicks. | A help action with a specific target and a shared per-question save receipt. |
| Read during talk and replacing photos | In Chrome at 390, 820 and 1280 px, tapping Read left the socket open. With A's speech request held, uploading B gave a fresh lesson and closed A's socket, but B's Read stayed disabled until A's audio was released. The three matching photo calls succeeded in 17.9–21.8 s. This proves a stall path, not every reported freeze. | One playback owner per active lesson, cancellation on replacement and bounded request lifetimes. |
| Quiet talk | Talk uses raw PCM through Web Audio with the mic open. Read uses a separate audio element or browser speech. No explicit attenuation was found. Six cached read-aloud clips peaked around −4.1 to −3.5 dBFS. These are not measurements of live talk. | Device and signal checks first. Select a playback or routing change only from measured evidence. |

Local synthetic browser evidence is in `output/playwright/photo-reading-diagnosis/` with screenshots, traces and videos. The delay was applied to the first speech request. The second image used a distinct scripted brain response. These runs diagnose the old behavior only.

## Design and decision points

### 1. Check the answer once

The D71 safeguard in `8875e25` prevented a valid Chinese answer being marked wrong. It tells the reader to omit fill keys and `backend/src/brain/reading.ts` discards them anyway. `shared/src/reading-check.ts` can only extract options, arithmetic and comparisons. Later worksheets added more open responses (R94). The tool's unchecked instruction asks the child to check again. Even for a choice, the delayed fallback in `backend/src/voice/relay.ts` is cancelled by any model reply, including an irrelevant hint. This repeats R73/R89. Changing the prompt alone cannot get through these gates.

Use a server-only discriminated answer specification for calculator, choice, constrained English response and unresolved tasks. Keep keys and accepted variants out of the public lesson and voice instructions. Prefer a verified worksheet key when uniquely linked to the full exercise. Never use private usage logs as a runtime answer bank. For arbitrary photos request the target, supporting text and variants in the existing read call. Validate against the printed pattern, dialogue or passage. Reject inconsistent evidence. For open phrasing accept supported equivalents, and ask for clarification when evidence cannot establish correctness. Never call an answer wrong on a speculative model key. Preserve R76 for ambiguous blanks, matching, independent multi-part tasks and Chinese fills.

Use one pure decision for the current lesson and question before free-form responses. Extract a single proposed answer from bilingual framing and acknowledgments, preserving negation and competing guesses. Handle letter runs and full words, printed dialogue prefixes, singular/plural in comprehension and equivalent polite replies. Distinguish a repeated context blank from a second independent answer. Give the verdict once even when tools are absent, duplicated or late. Confirm an uncertain reading before negative feedback. Grade an explicit answer plus 下一题 before moving once. A clear skip alone creates no mistake.

### 2. Make the next action explicit

`verdictRule` and the voice persona currently request both a next-question invitation and a comprehension check. The direct reply path invites a next question unconditionally. The tool and regex paths in `backend/src/voice/tools/reading.ts` can disagree with the rotated UI order in `web/src/reading/steps.ts`. The socket captures auto mode only at connect. R74/R75/R90 cover parts of this, but the current checks do not prove the whole spoken transition.

Use the same ordered question IDs for buttons and voice. Track whether the tutor is waiting for an answer, teaching response, next confirmation or finished. Bind each pending action to the lesson, question and turn. Emit at most one closing prompt. Skip the understanding check when teaching is complete. In a live chat, a final affirmative to either completion prompt advances and reads the next question and all options once, even if auto-start is off. Preserve a genuine intermediate teaching step when one remains. A bare Yes to an exercise stays an answer. The one-question auto flow reads once and stops without opening a chat. A final question never invites another. Explicit follow-up stays available.

Consume one final speech event per turn. Do not advance on partial recognition. Give a visible retry on missing final input, preserve the pending action on recovery and reject stale events. Keep focus acknowledgments from cancelling the new audio. Acknowledge mode changes during a live session. Test the rendered card, server focus, captions and audio together.

### 3. Explain and show the saved question

`backend/src/routes/voice.ts` records help on final input, but only math has a controlled guide. `FollowUp.tsx` extracts the word for a separate vocabulary button. `Remember.tsx` has private manual-save state. Resolve explicit meaning requests before grading surrounding guesses. Explain the requested word in context first, for example “before 在这里是‘在……之前’。” Then allow a retry without revealing the answer. A general 什么意思 gets the current question's meaning. Keep vocabulary opt-in.

Show the server-confirmed save beside the relevant turn and in the review control. Save once per lesson question across speech, text and tools, keep the first answer and preserve existing later-session refresh and help-then-correct history rules. Check the dashboard and attempts API, including failed writes and delayed receipts. Never imply success on failure.

### 4. Give each lesson control of its own audio

`ReadButton.tsx` starts the reader without stopping chat. `ReadAlong.tsx` treats global speech returning to idle as completion. `TutorProvider` retains its loading lock across lesson replacement. `Read.tsx` waits for decoding and fetch with no client deadline. R62 addressed a different page. J11 ends voice before retrying the same photo.

End live or connecting chat, flush queued sound and stop mic/reconnect work before manual Read. An interrupting reread must not reopen chat when it ends. Keep auto-start for a successful fresh multi-question read. Tie completion to a specific request and distinguish successful playback, cancellation and error. On replacement retire previous requests, playback, timers and pending turns. Ignore late callbacks. Release controls on timeouts and expose retry without duplicating a paid request. Keep duplicate-tap protection for the current request.

### 5. Isolate loudness before choosing a gain

Play the same synthetic clip through the reader and talk player on the affected iPad Safari at fixed settings with mic off, on and stopped. Compare incoming PCM level, rendered level, peak headroom and audible speaker output with the same route. If capture changes output, address audio session routing and restoration. If the signal itself is weak, normalize in one output stage with peak limiting. Do not stack boosts or change mic sensitivity. Require no clipping, no audible overlap, no broken interruption, normal volume after closing chat and an audible device comparison. Types and browser screenshots cannot prove speaker loudness. Leave device acceptance unproven until measured.

## Review boundary

The proposed defaults distinguish an intermediate teaching check from a completed one, treat manual Read during chat as a hard stop, and end single-question auto playback without starting the mic. No new paid call, production restart, data migration, baseline edit or release is proposed. Implementation awaits review.
