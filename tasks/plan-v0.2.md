# Implementation Plan: 喵老师 v0.2

Spec: `docs/SPEC-v0.2.md` (D27–D34). Tasks: `tasks/todo-v0.2.md`. Branch: `snowshine0216/speed-up-grade-and` (from `main` v0.1.0);
one scoped commit per task; PR to `main` at the end, merged only with the parent's go-ahead.

## Dependency graph
```
T23 baseline + compact grade ── T24 /api/explain ── T25 Check page uses explain ─┐
                                        └─────────── T29 voice: explain in verdicts ┤
T26 reader state + ListenButton ─────────────────── (T25, T32 use it) ─────────────┤
T27 isHelpQuestion + persona/guard ── T28 show_writing tool + Strokes ─────────────┤
T30 shared pinyin + chinese subject ── T31 语文 grading ── T32 怎么写/怎么拼 on Check ┤
T33 usage calls query ── T34 费用 + 调用记录 lists ──────────────────────────────────┤
T35 attempts history ── T36 学习情况 list ──────────────────────────────────────────┤
                                                                     T37 verify + review + PR
```

## Phases
**A — Speed (R1):** T23, T24, T25 → Checkpoint A: measured grade time, Check page shows marks then explanations.
**B — Listen (R4):** T26 (small, unblocks the loading state reused in A/C).
**C — Talk help (R2):** T27, T28, T29 → Checkpoint C: guard tests green; live Talk check by the parent.
**D — 语文 (R3):** T30, T31, T32 → Checkpoint D: one real 语文 photo checked end to end.
**E — Parent lists (R5):** T33, T34, T35, T36 → Checkpoint E: three lists page/filter in the browser at iPad width.
**Release:** T37 review, CHANGELOG v0.2.0, push, PR.

Phases B, C, D, E are independent after A's T23 (prompt file) — single agent, executed in the order above.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Compact prompt changes reading accuracy | High | Lab fixtures re-run before/after (T23); same rules text, only output fields removed |
| Explain call adds cost | Low | Text-only, wrong items only, DeepSeek low ≈ $0.001; visible in 费用 as `explain` |
| Qwen misreads handwritten pinyin tone marks | Med | Confirm step (yellow when unsure), `samePinyin` tolerant compare, parent check on a real sheet |
| Voice model still records a help question | Med | Code guard D29 is the last line, unit-tested |
| Stroke data CDN unreachable | Low | Strokes component falls back to a large static character + the text explanation |
| OFFSET paging slow | Low | ledger < 10k rows for years at family scale; `usage_ts` index |
