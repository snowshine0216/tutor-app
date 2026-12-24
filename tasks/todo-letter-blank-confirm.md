# T112 and T112b: todo

Plan: [plan-letter-blank-confirm.md](plan-letter-blank-confirm.md) · Spec: [SPEC-letter-blank-confirm.md](../docs/SPEC-letter-blank-confirm.md)
Started 2026-12-24.

## Phase 0 · Prepare
- [x] **P0.1 Branch.** `feat/t112-blank-confirm` from `4e36007`, squashed and rebased on `main`. Accept: typecheck and all tests pass.
- [x] **P0.2 T113's own records removed.** Accept: `npm run verify:checks` passes without a new ledger row or case list.
- [ ] **P0.3 Guard list.** Every guarded letter test whose result changes, old and new. Accept: the parent has seen it.
- [ ] **P0.4 Records.** Spec, plan, todo and handoffs on the branch; the parent's answers in the spec; T112 and T112b in `tasks/acceptance.yaml`.

## Phase 1 · Failing tests
- [ ] **P1.1 B1 conversations.** Accept: fails on the P0.1 code, and its judge does not import the app's reader.
- [ ] **P1.2 Carried-over cases.** Accept: every row of the spec's section 11 and of both review files is in the table or named as left out, with a reason.
- [ ] **P1.3 B2 list.** Accept: made from `main`, fixed seeds, passes on `main`.

## Phase 2 · T112 (PR 1)
- [ ] **P2.1 Blank.** Accept: one list of right answers; the clue decides between readings.
- [ ] **P2.2 Reader.** Accept: no result called wrong; 180 words of talk under 50 ms.
- [ ] **P2.3 Turn.** Accept: only its yes branch makes a `Confirmed` value.
- [ ] **P2.4 Connect.** Accept: one save function; B1, B2, B4, B7, B8 pass.
- [ ] **P2.5 Delete the replaced code.** Accept: nothing unused is left; B1 and B2 still pass.
- [ ] **P2.6 Early Codex review of the structure.**
- [ ] **P2.7 B9 browser step, replay, mutations, feature file, evidence.**
- [ ] **P2.8 The parent commits the changed guards.**
- [ ] **P2.9 Full verify, grade, push, PR.** The merge waits for the parent.

## Phase 3 · T112b (PR 2), after PR 1 is merged
- [ ] **P3.1 Answer format** (B3).
- [ ] **P3.2 Unclear steps** (B5).
- [ ] **P3.3 One letter at a time** (B6).
- [ ] **P3.4 Same checks as P2.6 to P2.9.**
