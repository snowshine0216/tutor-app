# T153 Checks in proportion to the change

Spec: [SPEC-blast-radius](../docs/SPEC-blast-radius.md). Criteria: `tasks/acceptance.yaml` T153.

- [ ] **T153 Checks in proportion to the change**
  - [x] Policy, level and reach (pure), `npm run blast`
  - [x] `npm run verify` runs what the level needs, and says what it left out
  - [x] `verify:done`, grade, hosted report and `merge:safe` work out the level again
  - [x] GitHub verification, grade and mutation selection, and the nightly full run
  - [x] Small hosted owner approval: nothing to exempt, the GitHub environment has no protection rules (checked 2026-12-27); R275.9 unchanged
  - [x] The last 20 PRs classified, seeded faults, documents
  - [ ] Review, full verify, independent grade
  - Accept: LEVEL, REACH, SELECT, TRUST, MERGE, NIGHT and FAULTS (unit), H1 (human).
