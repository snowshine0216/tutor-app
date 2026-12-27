# Worksheet question types (T144)

- [ ] **T144 One topic's missing question type never loses the whole English worksheet**
  - Accept: TYPES a question counts for every form it has, in the app and the eval (unit); SHEET requested types are checked on the whole sheet, with one repair (unit); ROUTE `/api/practice` returns the whole multi-topic sheet (unit); REPLAY the two failed production runs replay cleanly for free (eval); H1 the parent makes a multi-topic English worksheet on the live app (human)
- [x] Fix merged in #50 without verification, at the parent's request (production blocker)
- [x] Regression checks: production replies in `qa/evals/worksheet/replies.json`, the route test, the eval checker test
- [ ] Clean-tree `npm run verify`, independent grade
- [x] The parent made the worksheet in 练一练 after the deploy and it works (2026-12-27)
