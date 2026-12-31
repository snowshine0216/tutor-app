# Capability Map: Knowledge Tags, Diary Media, Talk UX & Phoenix Fixes

Approved by the parent on 2026-12-30.

| Module id | Task | Responsibility | Depends on | Spec |
|---|---|---|---|---|
| `knowledge-term-tags` | T178 (shipped, PR #74) | Grade / semester tag (`一年级` or `一年级 上半学期`, etc.) on knowledge points, rollback-safe backfill to `一年级 上半学期`, and filtering in 知识库 | — | [SPEC-knowledge-term-tags.md](SPEC-knowledge-term-tags.md) |
| `diary-media-r2` | T174 | Diary photos (≤10/day) and videos (≤5/day, ≤2 min) on `今天`: client photo compression + browser video poster, direct-to-R2 presigned upload/playback (separate private bucket, no 30-day lock), multi-select bulk remove | — | [SPEC-diary-media-r2.md](SPEC-diary-media-r2.md) |
| `teach-phoenix-trace` | T175 | Fix T149/T155 Phoenix gaps: attach recognized transcripts to `teach-asr` spans and unify `session.id` across `teach-plan`, `teach-read`, `teach-speak`, `teach-asr`; keep Diary dictation text-redacted | T155 merged | [SPEC-teach-phoenix-trace.md](SPEC-teach-phoenix-trace.md) |
| `talk-push-to-talk` | T176 | Reusable WeChat-style press-and-hold voice button (release to send, slide to cancel) + typing alongside it, gated by a `设置` toggle (default ON), wired into `检查作业` Teaching Talk and `拍照读题` `帮我读懂` (defer `聊一聊`) | T155, T151 merged | [SPEC-talk-push-to-talk.md](SPEC-talk-push-to-talk.md) |
| `knowledge-grade-semester-split` | T179 | Delta on T178: split 知识库 editor selector & filter into two compact selects (`年级`: 一年级–六年级; `学期`: 全部 / 上半学期 / 下半学期) backed by `grade` + `semester` columns on `knowledge_details` (dual-writing `term` for rollback safety) | T178 merged | [SPEC-knowledge-grade-semester-split.md](SPEC-knowledge-grade-semester-split.md) |
| `read-teach-talk` | TBD | Single-page "snap → pick 1 question → Teaching Talk" in `拍照读题`, gated by a parent toggle in `设置`, reusing T149/T155 engine + `TalkPanel` + push-to-talk on top of T159's question list | T155, T159, `talk-push-to-talk` | TBD |

## Build Order

1. `knowledge-term-tags` (T178 — shipped in PR #74)
2. Complete verification & PRs for `diary-media-r2` (T174) → `teach-phoenix-trace` (T175) → `talk-push-to-talk` (T176)
3. `knowledge-grade-semester-split` (T179 — delta on T178; independent of T174–T176)
4. `read-teach-talk` (after T176 lands on `main`)
