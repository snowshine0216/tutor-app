# 拍照读题 · Open items

All deterministic findings **F1–F9** and the review counterexamples from [photo-reading-verification-f26840d.md](docs/qa/photo-reading-verification-f26840d.md) have been repaired on `fix/photo-reading-turns` with failing-first regression coverage bound to `R123`–`R134`.

## Remaining UNPROVEN items (require device or owner approval)

| Area | Status | What is needed |
|---|---|---|
| iPad Safari talking-mode volume & `audioSession` | **UNPROVEN** | Measure identical speech on the affected iPad in Safari with mic off, on, and stopped (check audible loudness, clipping, interruption, and `audioSession` restoration). |
| iPad Safari camera/library photo picker | **UNPROVEN** | Verify `capture="environment"` vs photo library, same-file re-selection, and tab hide/resume on the physical iPad. |
| Live paid vision / realtime voice | **UNPROVEN** | Owner-approved live spend for `s19-english-fills.png` vision recognition and live Doubao Seeduplex realtime turns. |
| Hosted CI / formal signed grade / merge | **UNPROVEN** | Push, hosted `verify-tutor` / `grade-tutor`, owner review, and family-server deployment wait for owner authorization. |

See [repair order and test commands](tasks/handoff-photo-reading-turns.md) and [checklist](tasks/todo-photo-reading-turns.md).
