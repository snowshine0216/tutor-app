# T119 hosted mutation jobs: todo

Criteria: `tasks/acceptance.yaml` T119.

- [ ] **T119 Hosted mutation tests get their own jobs** · See `qa/evidence/T119.yaml` for evidence bindings.
  - Accept: PARTS `npm run mutate` is partitioned into `rest` and `qa-1`..`qa-4` covering every `qa/stryker.config.json` file once, matching `package.json` and the workflow matrix, with `mutate:part` stopping on first failure (unit); SKIP `QA_MUTATE_ELSEWHERE=1` skips only `mutate` leaving `ok: false`, refused by local gates, and `hosted-report` accepts only a clean matching-commit report with only `mutate` skipped (unit); HOSTED `verify.yml` runs the five matrix jobs, `mutate-tutor` aggregator, `approve-tutor` after `[verify, mutated, grade]`, pinned checkouts and time limits, with `REQUIRED_JOBS` updated (unit); H1 the parent agreed to the check fix; merge, deploy and restart not included (human).
