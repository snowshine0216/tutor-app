# Capability Map: Knowledge Tags, Diary Media, Talk UX & Phoenix Fixes

Approved by the parent on 2026-12-30.

| Module id | Task | Responsibility | Depends on | Spec |
|---|---|---|---|---|
| `knowledge-term-tags` | T173 | Grade / semester tag (`一年级` or `一年级 上半学期`, etc.) on knowledge points, rollback-safe backfill to `一年级 上半学期`, and filtering in 知识库 | — | [SPEC-knowledge-term-tags.md](SPEC-knowledge-term-tags.md) |
| `diary-media-r2` | TBD | Diary photos (≤10/day) and videos (≤5/day, ≤2 min) on `今天`: client photo compression + browser video poster, direct-to-R2 presigned upload/playback (separate private bucket, no 30-day lock), multi-select bulk remove | — | TBD |
| `teach-phoenix-trace` | TBD | Fix T149/T155 Phoenix gaps: attach recognized transcripts to `teach-asr` spans and unify `session.id` across `teach-plan`, `teach-read`, `teach-speak`, `teach-asr`; keep Diary dictation text-redacted | T155 merged | TBD |
| `talk-push-to-talk` | TBD | Reusable WeChat-style press-and-hold voice button (release to send, slide to cancel) + typing alongside it, gated by a `设置` toggle (default ON), wired into `检查作业` Teaching Talk and `拍照读题` (defer `聊一聊`) | T155 merged | TBD |
| `read-teach-talk` | TBD | Single-page "snap → pick 1 question → Teaching Talk" in `拍照读题`, gated by a parent toggle in `设置`, reusing T149/T155 engine + `TalkPanel` + push-to-talk on top of T159's question list | T155, T159, `talk-push-to-talk` | TBD |

## Build Order

1. `knowledge-term-tags` and `diary-media-r2` (independent; start directly from `main`)
2. Wait for in-flight **T155** (`feat/t155-teaching-talk-page`) to land on `main`
3. `teach-phoenix-trace` → `talk-push-to-talk`
4. Wait for **T159** (clickable question list in `拍照读题`) → `read-teach-talk`
