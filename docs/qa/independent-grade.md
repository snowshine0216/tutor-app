# Independent Tutor readiness grade

`gate` verifies an externally prepared, unsigned reviewer statement. The verdict is an unsigned statement bound to the candidate: it proves what was reviewed, not who reviewed it. It makes no model or network calls and never commits, merges or authorizes release. `verify:done` remains the local evidence verdict. Medium and Large need the independent gate and any reserved human or hosted decisions. Small needs no independent grade and the local gate checks its selected run.

Register each task in [the acceptance registry](../../tasks/acceptance.yaml) before collecting evidence. Use one unique `id:kind` per approved criterion. The registry fixes the identities and proof types. The spec and task list define the intended outcomes. The 37 historical sets were frozen from `e9b9a51` and have not been independently reconstructed from their original specs. T103 follows the seven Tutor requirements plus H1. Do not regenerate expectations from a submission.

Local judgment, grade requests and hosted authentication compare submitted IDs and kinds with the registry. The policy digest includes the registry, verification source, linked skill target, canonical skill files, baselines, correction and coverage records, hooks, workflows and build configuration. The full branch diff determines policy review even when a task declares a narrower evidence window. A dated parent entry records review in the existing workflow. It cannot independently authenticate the owner. Trusted signing and hosted approval remain separate requirements.

```sh
npm run gate -- T999 --request
npm run gate -- T999 --grade /outside-checkout/grade.json
npm run gate -- T999 --hosted --grade /outside-checkout/grade.json
```

The npm script delegates to `tsx qa/src/grade-cli.ts`. Set `TUTOR_BUILDER_ID` to the builder's externally controlled identity. There is no configured reviewer: `TUTOR_REVIEWER_ID` and `TUTOR_GRADE_PUBLIC_PEM` are no longer read. The reviewer id is the statement's own `reviewer.id`. It is self-declared, and the check only guarantees that it is non-empty and differs from the builder id, so the owner decides whether to trust the reviewer who wrote the statement. A missing or malformed statement fails closed as UNPROVEN.

`--request` emits `{status:"UNPROVEN",context:{...}}` and exits **1**, including when a valid request is produced. It requires clean committed task evidence, no outstanding parent acceptance, a clean passing report for HEAD, every required verification step and command at the recomputed level, and passing execution results. Medium and Large run only the mutants of touched files locally (with `reading` keeping its rule), while GitHub still runs touched sets on Medium and all five parts on Large. `--full`, `main` and a failed classification run every set locally. It is a request for review, never a passing grade. Save its output outside the candidate checkout.

A trusted reviewer starts a fresh read-only context outside the builder's session, inspects original requirements, candidate diff and actual artifacts, challenges the behavior with a counterexample, and prepares a schema-1 statement. It copies every context field unchanged and adds:

```json
{
  "schema": 1,
  "reviewer": {
    "id": "configured-reviewer-identity",
    "sessionId": "distinct-fresh-review-session",
    "freshContext": true,
    "readOnly": true
  },
  "issuedAt": "2026-12-17T01:00:00.000Z",
  "counterexample": "Concrete attempted counterexample and observed outcome",
  "unresolvedRisks": [],
  "results": [
    {
      "id": "C1",
      "status": "MET",
      "evidence": ["tests.json and the exact artifact references inspected"],
      "finding": "What was checked and why it establishes this criterion"
    }
  ]
}
```

The context contains `task`, full 40-character `candidate`, `builderId`, `criteria`, `policyDigest`, `runId`, `runStartedAt` and `evidenceDigest`. All are bound by the statement. The statement has exactly these context fields and the fields above; unknown fields fail. Every expected criterion from the task's evidence file must occur exactly once in both `criteria` and `results`. NOT_MET, UNPROVEN, missing evidence/finding/counterexample, nonempty unresolved risks, a grade predating the run, a reviewer without `freshContext` and `readOnly`, or a non-independent reviewer cannot pass.

The reviewer writes `{ "statement": {...} }`. There is no signature. The verifier ignores an extra `signature` field, so older verdicts (T103 to T105) that carry one remain valid as historical data. `gradeBytes` is still the canonical JSON used for the policy digest.

The evidence digest hashes the original task evidence YAML, report and test-result bytes, then every actual referenced test/log/eval/review artifact and all journey screenshots, traces and videos. It also recomputes the correction guards from the candidate commit, compares them with the merge base and hashes that inventory. It requires and hashes `checks.json`, `corrections.json`, `grading.json`, `practice.json`, `reading.json` and `worksheets.json` in the verify run directory. Artifact references and hashes form a canonical manifest; changing contents invalidates the grade. Missing files, directory references and paths/symlinks escaping their artifact root fail. `@run/` paths resolve under the verified run; other references resolve under the repository.

The policy digest covers tracked `qa/` files excluding `qa/evidence/`, `qa/verdicts/` and `qa/runs/`, the correction ledger, verification skill, Git hooks, hosted workflows, feature definitions, package manifests and lockfiles, TypeScript configurations, AGENTS/CLAUDE instructions, and the QA/trust-loop specifications. The exact candidate SHA additionally binds every committed requirement and implementation file. Policy changes need separate trusted review; a candidate-controlled policy or key cannot authorize itself.

For Medium and Large in hosted CI (`grade-tutor`) and `pre-push`, commit each task's verdict in a dedicated grade-only tip commit touching only `qa/verdicts/<task>.json` (binding `candidate` to the implementation parent SHA). `TUTOR_BUILDER_ID` and `TUTOR_SIGNED_GRADES` (name kept for compatibility) remain optional overrides. Missing or mismatched verdicts fail closed as UNPROVEN.

Local verification recomputes all bindings and prints PASS only on a valid reviewer statement for the current evidence. `--hosted` checks the statement against HEAD, current policy, expected task criterion IDs and the builder identity, without ignored local artifacts. It prints **AUTHENTICATED**, not a local rerun claim; the name reflects the binding checks, not a signature. The hosted workflow must separately require fresh isolated verification. The statement does not reproduce the old run or prove an agent actually used a fresh read-only session. This offline adapter does not launch or qualify a live reviewer.

Acceptance controls live in `qa/src/grade*.test.ts`: an unsigned statement bound to the candidate; candidate, run, policy and evidence tampering; omitted/duplicate/unknown criteria; a reviewer equal to the builder or without an id; self-review; stale, dirty, partial and skipped reports; and local/hosted executable CLI checks. A real independent review and hosted activation remain separate evidence requirements.
