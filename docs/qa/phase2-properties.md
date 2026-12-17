# B15 seeded shared invariants

`shared/src/phase2-properties.test.ts` uses seeds `1`, `17`, `20261217`, `4294967295` with 128 generated values per seed.
The 32-bit LCG uses multiplier 1664525 and increment 1013904223. Every assertion carries the seed and concrete input,
so the first failing example is retained in the test report. Runs are repeatable; no provider, network or child data is used.

| Executed test | Bound and independent expectations |
|---|---|
| B15 seeded pinyin preserves numbered and diacritic equivalence without losing tone | 2,048 generated syllable/tone cases, eight reference syllables; numbered/marked/NFD equivalence, normalization idempotence, distinct tones, ü/v/u: spellings and split tone |
| B15 seeded speech preserves printed Chinese and nested counters while spelling English | 512 cases over eleven reference spellings from zero through one hundred; English spelling/idempotence, Chinese/time preservation, frozen nested input and numeric counters |
| B15 seeded calculator overrides incorrect model verdicts and respects precedence | 512 generated expressions, operands 0–20 and multiplier 0–5; host integer arithmetic oracle, parentheses, division by zero, comparison, conflicting model keys/verdicts and frozen inputs |
| B15 seeded worksheet diversity rejects number swaps and preserves valid variety under permutations | 512 generated six-question pages; numbered duplicate stems fail, three valid templates pass before/after permutation, explicit no-options requirement accepts/rejects paired controls |

## Selected mutation demonstration

Only disposable copies under ignored `qa/runs/b15-properties/` were mutated. The registered checkout's production files
were unchanged. Each copy includes `shared/` plus `tsconfig.base.json` in its parent. A clean copy passed all four tests;
each of four injected defects failed exactly its corresponding test. JSON reports contain the seed and failing input.

| Copy | Source replacement | First reproducible counterexample (seed 1) | Result |
|---|---|---|---|
| pinyin-tone | `pinyin.ts`: `MARKS[v][tone - 1]` → `MARKS[v][tone % 4]` | `nü1`: expected `nǖ`, got `nǘ` | killed |
| speech-number | `spoken.ts`: `ONES[n] ?? String(n)` → `ONES[n + 1] ?? String(n)` | `There are 9 cards.`: expected nine, got ten | killed |
| calculator-add | `verify.ts`: `op === '+' ? v + r : v - r` → `op === '+' ? v - r : v - r` | `18＋3×5`: expected 33, got 3 | killed |
| diversity-limit | `practice-diversity.ts`: both `stems.filter((x) => x === s).length > 2` → `... > 6` | Six numbered additions `9+2` through `14+2` lost the duplicate-stem finding | killed |

The first failures above were reduced manually and checked against each normal/mutated pair with the retained
`minimal.ts` driver: `a1` (shortest valid numbered syllable), `0 cats.` (zero-count speech), `0+1` (a binary arithmetic
expression), and six questions with exactly three duplicated addition stems and three distinct templates. Six questions
is the math guard's activation bound; three duplicates is the smallest count violating its two-per-template limit.
The reduced diversity page is `1+1=?`, `2+2=?`, `3+3=?`, `1+□=2`, `小猫有1条鱼，又得到2条，一共几条？`,
`比1多2的是几？`. Its only normal finding is the duplicate-stem violation; the mutant incorrectly accepts it.
No automated or exhaustive shrinking is claimed. The demonstration covers four selected faults;
it is not a full mutation score or an exhaustive proof over Mandarin, language or arithmetic inputs.

Run the normal checks:

```sh
npm test -w shared -- src/phase2-properties.test.ts
PATH="/Users/snow/.pyenv/shims:$PATH" npm test
npm run typecheck
```

For each disposable copy, apply exactly the replacement above, then run
`npx vitest run --root qa/runs/b15-properties/<copy>/shared src/phase2-properties.test.ts --reporter=json`.
The normal copy must exit zero with four passing tests. Each mutant must exit one with exactly the named property failing;
a transform/import failure is not a killed mutation. Vitest writes `.vitest/json/output.json` below the copy's shared root.
The executed driver, copies and reports are retained at `~/Work/qa-runs/trust2-58879f1/voice/b15-properties/`.
