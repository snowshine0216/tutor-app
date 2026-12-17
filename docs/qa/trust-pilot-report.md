# Phase 5 — Independent New-Project Pilot Report (`P01`–`P03`)

**Date:** 2026-12-17 · **Runtime:** Python 3.14.0 (stdlib only, zero third-party dependencies) · **Disposable repo:** `/Users/snow/Work/agent/trust-loop-pilot` (`571be6b`)

## 1. Pilot design & isolation (`P01`)

- Built a minimal, unrelated persistent-collection CLI (`cli.py`: `add --id --title`, `list`, atomic `fsync` + `os.replace` writes, duplicate-ID rejection) in Python 3 instead of Node/TypeScript.
- Bootstrapped with `node ~/.agents/scripts/trust-loop/bootstrap.mjs` — zero Tutor or Daybook paths, zero credentials, zero external packages, zero routine owner interventions.
- Added user journey `J0` (`verification/journeys/j0_add_list.py`) driving `cli.py` as a real subprocess against an isolated temporary store, paired with `scripts/verify.py` and `scripts/complete.py`.

## 2. Controlled verdicts (`P02`)

| Control case | Expected | Observed | Evidence |
|---|---|---|---|
| Good change (`571be6b`) | `PASS` | **PASS** | `make verify` (323 ms: `unit` 182 ms, `J0` 141 ms) + `complete.py` PASS |
| Broken change (duplicate-ID guard removed) | `FAIL` | **FAIL** | `unit` FAIL (169 ms) + `journey-J0` FAIL (151 ms) |
| Stale report (post-verify commit `db0b1c9`) | `UNPROVEN` | **UNPROVEN** | `complete.py`: `stale run: verdict commit 571be6b != HEAD db0b1c9` |
| Missing check (`J0/checks.json` deleted) | `UNPROVEN` | **UNPROVEN** | `complete.py`: `missing journey evidence J0/checks.json` |

## 3. Client-by-client independent grading (`P02`)

Evaluated on clean commit `571be6be18b07e2459547aab7646d45a1b637cff` (run `20261217T121427Z`) through `~/.agents/scripts/trust-loop/reviewer.mjs` with zero routine owner actions:

| Client / mode | Shell verification | Independent grade | Latency | Notes |
|---|---|---|---|---|
| `codex` (`exec --ignore-user-config --ephemeral -s read-only`) | PASS | **PASS** (3/3 MET rows) | 38.7 s | Qualified fresh read-only reviewer |
| `claude` (`-p --permission-mode plan --no-session-persistence`) | PASS | **PASS** (3/3 MET rows) | 19.6 s | Qualified fresh read-only reviewer |
| `antigravity` (`agy`) | PASS | **UNPROVEN** | 0 ms | Explicitly rejected as unqualified; no silent fallback |
| `shell-only` (no reviewer CLI) | PASS | **UNPROVEN** | 0 ms | Deterministic checks pass; independent grade stays `UNPROVEN` |

## 4. Reusable improvements fed back & empty-`$HOME` repeat (`P03`)

Four concrete improvements surfaced by the Python pilot were fed back into `~/.agents/scripts/trust-loop/`:

1. `verify-map.mjs`: explicit `Makefile` targets (`test:`, `check-fast:`, `verify:`) now take precedence over guessing `pytest`.
2. `bootstrap.mjs`: checks `runners['check-fast']` alongside `runners['check:fast']` so Makefile projects wire `make check-fast` automatically.
3. `bootstrap.mjs`: checks `findProjectVerifySkills` before creating `.claude/skills/verify-<dir>`, so cloning a bootstrapped repo into a differently named folder/worktree creates zero duplicate skills (`created: []`).
4. `doctor.mjs`: checks `Makefile` targets (`test`, `check-fast`, `verify`) when `package.json` is absent.

## 5. Prerequisites, timings & cross-project regression (`Checkpoint 5`)

- **Prerequisites:** Git, Python 3.11+ (pilot runtime), Node 24+ (only for optional global `bootstrap.mjs`/`doctor.mjs`/`reviewer.mjs` helpers; pilot's own `make verify` and `complete.py` run in pure Python with zero Node or personal config).
- **Empty-`$HOME` fresh clone repeat:** `make check-fast` (158 ms), `make verify` (337 ms), `scripts/complete.py` PASS; zero Tutor/Daybook paths or secrets found.
- **Original projects retested after global updates:** Global suite 12/12 PASS (95 ms); `doctor.mjs` PASS (0 issues) on both Tutor and Daybook; Tutor `npm run verify:checks` clean; Daybook `npm run check:fast` PASS (729 tests, 6.1 s).
