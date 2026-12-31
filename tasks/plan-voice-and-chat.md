# Plan: hold to talk that works, and a tutor that answers (T189 to T191)

Spec: [SPEC-voice-and-chat.md](../docs/SPEC-voice-and-chat.md). Tasks: [todo-voice-and-chat.md](todo-voice-and-chat.md).

## Order

1. **T189 voice**, own PR. It is fully broken today, so it goes first.
2. **T190 chat in 帮我读懂**, own PR.
3. **T191 chat on 检查作业**, after the parent has tried T190.

## Where

| Task | Files |
|---|---|
| T189 | `web/src/voice/`: `ptt-state.ts`, `usePushToTalk.ts`, `PushToTalkButton.tsx`, `ptt.css`, new `talk-mic.ts` (one microphone per talk) and `PttPanel.tsx`; `web/src/check/talk-controller.ts`; the start buttons in `ReadAlong.tsx` and `Items.tsx`; journeys J28 and J30 |
| T190 | new `backend/src/understand/chat.ts` (prompt, call, check); `session.ts`, `turn.ts`; `shared/src/understand/` loses its step engine; `UnderstandTalk.tsx`; `qa/src/evals/understand/`; J30 |
| T191 | `shared/src/teach/engine.ts`, `backend/src/teach/speaker.ts` and `prompts.ts`; J28 |

## Stages

quick, full, replay: required. deep: required (`ptt-state` bounded model, mutation on the answer check). live: approved for T190 up to ¥2. hosted: optional. release: pending-authority, the parent merges and a merge goes live.

## Risks

| Risk | What we do |
|---|---|
| V3 is not the real cause on the iPad | T189 removes V1 to V3 together, gives each failure its own words and logs it, so one try on the iPad names what is left |
| No iOS Safari here (no Xcode), so no iPad proof before the merge | the parent tries it right after the merge; hold to talk cannot get worse than now, and typing stays |
| An open microphone makes the tutor's voice quieter on the iPad | listen in the IPAD check; if so, open at the tap and close while the tutor speaks |
| T184 (error messages) changes `usePushToTalk.ts`, `talk-controller.ts` and `changes.ts` too | T189 starts from `main`; whoever merges second rebases, keeping T184's texts |
| A free model says something wrong | calculator and answer check stay; the chats are recorded and replayed |
