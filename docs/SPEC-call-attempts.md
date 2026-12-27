# SPEC: record per-attempt HTTP timings and provider host

On 2026-12-26 worksheet photo calls to Qwen took 30–77 s instead of ~10 s because the server used the Beijing endpoint from
outside China over a lossy link (~18% packet loss). Because the OpenAI SDK (`maxRetries: 1` in
`backend/src/brain/providers/openai-compatible.ts`) retries silently and only total `latencyMs` is stored, the call records
could not distinguish a slow call from a failed-and-retried call. Branch `feat/t142-call-attempts`. Guards start at `R356`.

## Required behaviour

- **ATTEMPTS.** Each model call records every HTTP attempt the SDK makes, in order: total duration in ms (`ms`, until the
  response body has been read completely, cancelled, or failed), optional time to response headers (`headersMs`), and outcome
  (`outcome`: integer HTTP status 100–599, or fixed category `'network' | 'timeout' | 'aborted'`). A body failure after a
  `2xx` is recorded as `'network' | 'timeout' | 'aborted'` (never as a success); a deadline during the body is `'timeout'`.
  A non-`2xx` response whose body is read or cancelled keeps its HTTP status, unless the attempt was stopped first. An attempt
  that is stopped by a timeout, deadline or caller ends at that moment, even when its body notices later or never. No attempt is left unsettled when a call
  finishes. Successful calls, failed calls, and calls stopped by their deadline all record them (including an in-flight
  attempt when the deadline wins `Promise.race`).
- **HOST.** The record also holds the provider host name only (`host`, lower-case `URL.hostname`, for example
  `dashscope.aliyuncs.com`), so regions can be compared later. A stored value that is not exactly a hostname is dropped.
- **SAFE.** Never record an API key, header, full URL, query string, path, userinfo, request body, or raw error text in
  `attempts` or `host`. Both write and trace-read sanitize these fields.
- **STORE.** Keep one `usage` row per model call. Store `host` and `attempts` in the existing `meta` JSON column. No database
  migration. `clearTraceText` continues to clear `meta` as before.
- **PAGE.** The parent's call detail view (`web/src/trace/Detail.tsx`) displays retried or failed attempts in short Chinese,
  for example `共请求 2 次：第 1 次 60 秒超时，第 2 次 12 秒成功`. Older rows without `attempts` show nothing new. A single
  attempt that succeeded (`2xx`) needs no extra line. When `host` is present it is shown inline on the `模型` row.
- **UNCHANGED.** Retry count (`maxRetries: 1`), timeouts (`120_000` ms SDK, `150_000` ms photo server), cost, prompts, and
  model settings do not change.
- **ISOLATION.** Concurrent calls on the same provider must never mix their attempts. Each call uses a per-request SDK clone
  via `client.withOptions({ fetch })` bound to its own `AttemptTracker`.

## Out of scope

Database schema changes, changing retry/timeout policy, Phoenix span metadata changes, and live/paid provider calls.

## Tests

Failing first against a local fake HTTP server or injected `fetch`:
- Retry (500 → 200), non-retryable failure (400), network error, SDK timeout, caller abort, deadline winning `Promise.race`.
- Host extraction strips credentials, port, path, query, fragment; non-URL produces `undefined`.
- Safety assertions confirm no secret, header, full URL, query, body, or raw error text appears in `attempts`/`host`.
- Concurrent calls with interleaved timing and retries never cross-contaminate.
- One usage row per call stored in `meta` JSON, returned by `/api/trace/:id`, cleared by `DELETE /api/trace`.
- Trace detail formatting and rendering for multi-attempt, single-failure, single-success, and legacy rows.
- J9 browser journey step on the private trace server for retried vs single-success rows across 1280 and 390 px.
