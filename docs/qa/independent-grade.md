# Independent Tutor readiness grade

`gate` verifies an externally prepared, signed criterion review. It makes no model or network calls and never signs, commits, merges or authorizes release. `verify:done` remains the local evidence verdict. A complete task also needs the independent gate and any reserved human/hosted decisions.

Register each task in [the acceptance registry](../../tasks/acceptance.yaml) before collecting evidence. Use one unique `id:kind` per approved criterion. The registry fixes the identities and proof types. The spec and task list define the intended outcomes. The 37 historical sets were frozen from `e9b9a51` and have not been independently reconstructed from their original specs. T103 follows the seven Tutor requirements plus H1. Do not regenerate expectations from a submission.

Local judgment, grade requests and hosted authentication compare submitted IDs and kinds with the registry. The policy digest includes the registry, verification source, linked skill target, canonical skill files, baselines, correction and coverage records, hooks, workflows and build configuration. The full branch diff determines policy review even when a task declares a narrower evidence window. A dated parent entry records review in the existing workflow. It cannot independently authenticate the owner. Trusted signing and hosted approval remain separate requirements.

```sh
npm run gate -- T999 --request
npm run gate -- T999 --grade /outside-checkout/grade.json
npm run gate -- T999 --hosted --grade /outside-checkout/grade.json
```

The npm script delegates to `tsx qa/src/grade-cli.ts`. Set `TUTOR_BUILDER_ID` to the builder's externally controlled identity. Verification additionally requires `TUTOR_REVIEWER_ID` and `TUTOR_GRADE_PUBLIC_PEM` (an Ed25519 public key in PEM/SPKI format). The builder and reviewer must differ. These identities and the public key must come from trusted operator/CI configuration; values supplied by the candidate cannot establish independence. Missing trust or reviewer output fails closed as UNPROVEN.

`--request` emits `{status:"UNPROVEN",context:{...}}` and exits **1**, including when a valid request is produced. It requires clean committed task evidence, no outstanding parent acceptance, a clean passing report for HEAD, every full verification step and command, and passed execution results. It is a request for review, never a passing grade. Save its output outside the candidate checkout.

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

The context contains `task`, full 40-character `candidate`, `builderId`, `criteria`, `policyDigest`, `runId`, `runStartedAt` and `evidenceDigest`. All are signed. The statement has exactly these context fields and the fields above; unknown fields fail. Every expected criterion from the task's evidence file must occur exactly once in both `criteria` and `results`. NOT_MET, UNPROVEN, missing evidence/finding/counterexample, nonempty unresolved risks, a grade predating the run or a non-independent reviewer cannot pass.

The external signing service returns `{ "statement": {...}, "signature": "base64 Ed25519 signature" }`. Sign UTF-8 canonical JSON of `statement`: recursively sort object keys by their lexical order, retain array order, encode primitives using JSON, and emit no whitespace. `gradeBytes` implements this format for verification and disposable tests. The trusted signer must use its own trusted implementation, never execute candidate code with access to a signing key. Keep real private keys entirely outside candidate code, its environment, checkout, tests and artifacts. Test keys are generated ephemerally in memory and confer no production trust.

The evidence digest hashes the original task evidence YAML, report and test-result bytes, then every actual referenced test/log/eval/review artifact and all journey screenshots, traces and videos. It also requires and hashes `corrections.json`, `grading.json`, `practice.json`, `reading.json` and `worksheets.json` in the verify run directory. Artifact references and hashes form a canonical manifest; changing contents invalidates the grade. Missing files, directory references and paths/symlinks escaping their artifact root fail. `@run/` paths resolve under the verified run; other references resolve under the repository.

The policy digest covers tracked `qa/` files excluding `qa/evidence/`, `qa/verdicts/` and `qa/runs/`, the correction ledger, verification skill, Git hooks, hosted workflows, feature definitions, package manifests and lockfiles, TypeScript configurations, AGENTS/CLAUDE instructions, and the QA/trust-loop specifications. The exact candidate SHA additionally binds every committed requirement and implementation file. Policy changes need separate trusted review; a candidate-controlled policy or key cannot authorize itself.

For hosted CI (`grade-tutor`) and `pre-push`, commit each task's signed envelope in a dedicated grade-only tip commit touching only `qa/verdicts/<task>.json` (binding `candidate` to the implementation parent SHA, aligned with Daybook's model) and register the single static `TUTOR_GRADE_PUBLIC_PEM` repository variable (`TUTOR_REVIEWER_ID`, `TUTOR_BUILDER_ID` and `TUTOR_SIGNED_GRADES` remain optional overrides). Missing `TUTOR_GRADE_PUBLIC_PEM` or missing/tampered verdicts fail closed as UNPROVEN.

Local verification recomputes all bindings and prints PASS only on a valid signed review of the current evidence. `--hosted` authenticates the signed statement against HEAD, current policy, expected task criterion IDs and configured identities, without ignored local artifacts. It prints **AUTHENTICATED**, not a local rerun claim. The hosted workflow must separately require fresh isolated verification and the externally configured trust anchor. A signature proves who attested the digest; it does not reproduce the old run or prove an agent actually used a fresh read-only session. The trusted external reviewer is responsible for those assertions. This offline adapter does not launch or qualify a live reviewer.

Acceptance controls live in `qa/src/grade*.test.ts`: disposable Ed25519 positive controls; candidate, run, policy and artifact tampering; omitted/duplicate/unknown criteria; missing/foreign trust; self-review; stale, dirty, partial and skipped reports; and local/hosted executable CLI checks. Production signing, a real independent grade, paid review and hosted activation remain separate evidence requirements.
