# Call attempts recording plan

Scope is T142 in `docs/SPEC-call-attempts.md`. Base is `597e6c3a08d4956b5729299a717326f8ece7e385` on `feat/t142-call-attempts`.

| Slice | Acceptance evidence |
|---|---|
| ATTEMPTS | Per-request `client.withOptions({ fetch })` wrapper + `AttemptTracker` records every HTTP attempt in order for success, failure, SDK timeout, caller abort, and deadline-aborted calls. |
| HOST | `safeHost(baseURL)` stores only lower-case hostname in `meta.host`. |
| SAFE | Write- and read-side sanitizers allow only integer status 100–599 or fixed category strings and safe hostname strings. |
| STORE | `call.ts` merges `host` and `attempts` into existing `usage.meta` JSON; one row per model call; no DB migration. |
| PAGE | `web/src/trace/attempts.ts` formats short Chinese summary; `Detail.tsx` hides it for legacy rows and single successful attempts. |
| JOURNEY | J9 trace detail case drives a retried call and a single-success call on the private trace server at 1280 and 390 px. |

## Verification stages

- Quick required: focused Vitest runs while iterating (red then green).
- Full required: `npm run typecheck`, backend test suite, web test suite, `npm run feature-map`, `npm run verify:checks`.
- Deep required: concurrent interleaved calls test, deadline-race in-flight attempt finalization, sanitizer edge cases.
- Replay excluded: no prompt, parser, or eval behavior changes.
- Live excluded: local fake HTTP server and injected `fetch` only; never set `ALLOW_SPEND`.
- Hosted pending authority: reviewer commits and runs full CI / E2E.
- Release excluded: worktree handoff only; no commits, push, PR, merge, or deploy.
