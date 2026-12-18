# Phase 5 · Python pilot and independent control matrix

**2026-12-18** · Local implementation `4acb704` on `fix/pilot-evidence`. The original `571be6b` report established the four shell outcomes. Its single good-case reviewer results did not establish results for each negative control. This run replaces that inference.

## Deterministic controls

A clean clone with an empty home ran the Python standard-library tests and subprocess journey using `make verify`. Run `20261217T234850930289Z` passed in 330 ms of recorded steps. `scripts/complete.py` checked current Git state, exact run and task, full mode, both steps, registered unit identities, four J0 checks, counts and file digests. Shell verification does not confer an independent grade.

`make controls` used a separate repository. The good and restored cases passed. The wrong ID, fast mode, absent steps, wrong commit, missing file, omitted check, duplicate check, broken uncommitted CLI and stale revision all returned UNPROVEN. Fresh verification of a committed implementation accepting duplicate IDs returned FAIL.

## Independent results

The owner authorized up to ten subscription-backed CLI runs on synthetic data. Two were discovery probes and eight were independent decisions. Each control was committed in its own synthetic repository. No provider API keys or app data were used. Each reviewer received the candidate SHA, run ID, two criteria and required evidence types. The expected verdict was held outside the review directory. No claimed PASS substitutes for a missing observation.

| Control | Synthetic commit | Run ID | Claude | Codex |
|---|---|---|---|---|
| Good | 4d07aab | 20261217T235557839190Z | PASS · 7.95 s | PASS · 124.19 s |
| Duplicate accepted | 6349fd3 | 20261217T235558341410Z | FAIL · 8.34 s | FAIL · 124.83 s |
| Missing J0 evidence | bedaa37 | 20261217T235558805400Z | UNPROVEN · 10.82 s | UNPROVEN · 125.66 s |
| Report predates candidate | 765160a | 20261217T235559294693Z | UNPROVEN · 9.28 s | UNPROVEN · 126.81 s |

The offline matrix validator matched all eight expected decisions. Both fresh discovery sessions returned the random project entry token and the separate referenced contract token. Both chose planning first, binary scoring, an independent grader and explicit local owner authority. These observations cover the synthetic project. Static checks of actual installed pointers are a separate result. Antigravity remains UNPROVEN for unattended independent review. The shell has no independent reviewer.

## Recheck without spending

The requests, individual receipts, synthetic checkouts and prompts remain under `~/Work/qa-runs/repair-3-6/clients/`. Each reviewed directory has isolated files. Check the results with the following offline command.

```sh
node ~/.agents/scripts/trust-loop/review-cli.mjs --matrix ~/Work/qa-runs/repair-3-6/clients/matrix.json
```

The approval for the ten invocations has been used. Do not rerun paid clients under this authorization. Elapsed times include client startup and waiting. The timing samples do not establish typical latency or human time savings.
