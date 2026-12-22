# Handoff — T107 verification pilot, follow-ups and T108

## Active work

- **Goal and accepted scope.** T107 is the pilot of the verification plan: 0a (context resolver), 0b (Claude pre-write delivery), fix A (下一题 → 读题目和选项 listens once) and fix B (manual vs automatic receipt).
  - The parent split fix C (original figure in 学习情况) into **T108** on 2026-12-22. Its code stays behind `FIGURES_ENABLED` (default off), and T108 starts with a design spec.
- **Spec and tasks.**
  - Part 1, the pilot: [plan-verification-pilot.md](../../tasks/plan-verification-pilot.md).
  - Part 2, guards, selection and the 87 sub-features, with a revised order: [plan-verification-guards.md](../../tasks/plan-verification-guards.md).
  - [todo-t107](../../tasks/todo-t107-verification-pilot.md).
  - T108 stub: [plan-figure-history.md](../../tasks/plan-figure-history.md) and [todo-figure-history.md](../../tasks/todo-figure-history.md).
  - Criteria: `tasks/acceptance.yaml` T107 `[CTX1, CTX2, A1, A2, B1, B2, FLAG, REPLAY, H1]` and T108 `[C1, C2, C3, H1]`. Evidence: `qa/evidence/T107.yaml`.
- **Branch.** `feat/t106-verification-pilot`, rebased onto `origin/main` `1d8c863`. Not pushed, no PR. The reviewed candidate is `e48dba4`; the backup of the pre-rebase state is `backup/t107-pre-rebase` (`6e94da3`).
- **Pending parent action.** The plan split is staged and must be committed by the parent, because the S4/G2 gate-change rule blocks agents:

  ```sh
  QA_APPROVED_GATE_CHANGE=1 git commit -m "docs(tasks): split the verification plan into the pilot (first three fixes) and the guards plan, with a revised implementation order"
  ```

## Evidence and decisions

- **Full verification.** `npm run verify` PASS on `e48dba4`: 7/7 steps, 2,695 tests, 42 browser cases, offline replays at ¥0, mutation pass.
  - Report: `qa/runs/20261222-030100-e48dba4/report.md` (git-ignored).
  - `npm run verify:done -- T107` reports PROVEN.
  - `npm run gate -- T107 --request` returned UNPROVEN, as a review request does.
- **Independent review** (Codex `gpt-6.3-astra`, medium, read-only; files are outside the repo in `~/Work/agent/t106-gate/`).
  - Round 1 on `84aae9c`: 17 findings. Round 2 on `329dce6`: 17 new. Round 3 on `e48dba4`: CHANGES REQUESTED with 12 new.
  - Round-3 criteria: MET — CTX1, A1, B1, REPLAY, H1. NOT_MET — CTX2, A2, B2, FLAG.
  - The independent gate has therefore **not** passed. Closure is not claimed.
- **Accepted decisions.**
  - The task ID was renumbered T106 → T107 because main owns T106. Ledger rows from this branch are R183–R211.
  - `REPLAY:eval` was registered after implementation (commit `ae41c8c`).
  - The fix C split, and `FIGURES_ENABLED` defaulting off.
  - Migrations 9–12 stay. They are additive, and Codex replayed them from v8 safely.
- **Lesson.** Most red full runs (about 6–7 minutes each) were ledger and evidence bookkeeping failures: Vitest-only bindings, titles containing `:` or `;`, prefix titles, wrong evidence kinds. Run `npm run check:fast` plus the offline correction-proof and `verify:done` checks before each full run. Order 1 (code guards) removes this class of failure.
- **Known gaps.**
  - Live client cold-start delivery, the Codex client and Bash writes are UNPROVEN for 0b. Several subagents edited files through Bash and so bypassed delivery.
  - Hosted CI, live localisation and release are not run.
  - Pre-existing flake: `backend/src/voice/seeduplex/provider.test.ts` › 4xx under load.

## Open round-3 findings and their structural fixes

Each cluster is fixed once at its structural root (architecture → types → check → test). The alternative is patching each counterexample, and the review history shows that each patch exposes the neighbouring case.

| Cluster | Findings | Structural fix |
|---|---|---|
| Manual-review provenance | M1 (and the history of #2, N1) | Persist *who* saved the review as its own field (e.g. `reviewSource: 'manual' \| null`), separate from the answer outcome in `err`. Today `err` carries both, so every answer order overwrites one or the other. Decide once, in a pure rule table shared by the decision and an independent oracle, then test both event orders and later sessions. Reading-model property: manual provenance is monotonic until explicit removal. |
| Guard path model | M2, M12 (and #10, N8) | One `resolveTarget()` that walks components in order (lstat/readlink per component, keeping `..` after links) and returns a branded `CanonicalTarget { logical, physical, unresolved }`. `classify()` accepts only that type, so a raw string cannot be classified. Rules match whole path components (`backend/data` but not `backend/database.ts`). |
| Delivery acknowledgement | M3 (and #14, N12) | A small state machine per key: render the brief first, then claim `pending` with an exclusive create, emit, then mark `delivered`. A `pending` record older than N seconds is retried. A record counts as delivered only after the brief is emitted. Document the boundary: emitting the deny reason is the acknowledgement, which the client contract cannot confirm. |
| Flag inertness | M4, M6, M10, M11 (FLAG) | A null-object `FigureFeature`, chosen once at startup. When off, the attempt loader's projection never selects figure identity (no joins), route schemas are the origin/main ones, and voice payloads come from a typed `PublicLesson` projection (no spreads). The web reads the flag from each settings response (no permanent cache) and never blocks grade delivery on it. One flag-off contract suite asserts origin/main parity across restart and an on→off transition. |
| Listen gate ordering | M5 (and #7, N5) | Fold invalidation and release into one reducer step per commit: events go into a single queue that is drained in one effect, with invalidations applied before releases. The held start carries the generation it was created under. Unit-test simultaneous settle + invalidate in one commit. |
| QA tooling trust | M7, M8, M9 | C10 receives trusted base blobs on a separate typed channel (never the candidate file map). Provenance findings are not inline-suppressible. Measure functions through a generic AST visitor, parameters and defaults included. Journey coverage comes from **runtime** step attachments recorded per case (already in the run artifacts), with static analysis kept only as a pre-check. |

## Shipping assessment (for the parent)

- **With the flag off, the family-facing changes are:**
  - fix A and fix B;
  - manual-review precedence after a correct answer (N1);
  - the listen gate as a pass-through;
  - the voice allowlist;
  - rejection of the unknown `diagram` payload;
  - empty figure tables created by migrations 9–12.
- **Open findings that can touch the family with the flag off:**
  - M1, a data-precedence edge case. It is unverified whether origin/main already had it; check before merging.
  - M5, a rare race.
  - M10, a validation difference for `figure:null`, which the web does not send.
- M2, M3, M7–M9 and M12 affect developer tooling only. M4 and M6 need the flag to have been on at some point, which has never happened in production.
- **Merging now would override the independent review verdict.** That is the parent's decision. `npm run merge:safe` does not apply: this is not a low-risk PR.

## Resume

Remaining work in dependency order (see part 2's "Implementation order"):

1. The parent commits the staged plan split.
2. The parent decides: push the branch and open a PR now (and merge by override), or finish the follow-ups first.
3. A short design note for the six structural fixes above, reviewed first.
4. Implementation, red test first, as T107 follow-up commits.
5. Full verify, then Codex round 4.
6. Then Order 1 (code guards), with T108's design in parallel.

Environment notes:

- Use `~/.local/bin/codex` (v0.179.0). The nvm `codex` on PATH is broken.
- Full verify needs the three untracked drafts (`tasks/handoff-evaluation-plans.md`, `tasks/plan-eval-workflow.md`, `tasks/plan-tutor-tracing-evals.md`) moved out of the tree and then restored.
- `TUTOR_BUILDER_ID=agent-builder` for gate requests.
- No secrets are needed.

Exact next action: the parent runs the commit command above, then replies with the shipping decision.
