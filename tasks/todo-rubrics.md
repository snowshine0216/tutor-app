# T129 rubric cards, label sheets and agreement

Spec: `docs/SPEC-rubrics.md`. Plan: [plan B](plan-tutor-error-analysis.md). Criteria: `tasks/acceptance.yaml` T129.

- [x] **T129 The six rubrics can be approved, labelled by two readers and compared**
  - Accept: CARDS the six cards load from one file with plan B's wording, and changed wording without a new version is refused (unit); SHEET both readers get the same fresh examples, a repeated or already labelled example is left out, and nothing on a sheet gives a verdict away (unit); AGREE the report gives agreement and failures caught as separate counts, lists every disagreement and empty label, and names an agent reader (unit); VERSION labels of another version never count, and counts of two versions are never added (unit); CODE on the cards' own examples the code check flags no PASS and flags each FAIL it is meant to find (unit); SAFE a draft card, a voice card, a file outside `qa/evals/practice/` and an existing sheet are refused, and nothing calls a model (unit); H1 the parent reviewed the scope and the card wording (human).
- [x] Step 1 cards, versions and loader
- [x] Step 2 examples and label sheets
- [x] Step 3 agreement report, status, command
- [x] Step 4 `docs/qa/rubrics.md`, plan B points to the cards, evidence file
- [x] Step 5 the parent agreed to the scope and the wording on 2026-12-25; the six cards are version 1.0
- [x] Review, full verify, independent grade
- [x] The parent and an agent reader labelled G-leak batch 1

Later, each with its own go-ahead:

- [ ] The parent and a second reader label batch 1 of E-method
- [ ] Record the verdict with the voice turns, then check V-progress and V-letter by code. After T127 and T128 are merged
- [ ] Weekly pick: every flagged conversation and ten ordinary ones. After the Phoenix export exists
