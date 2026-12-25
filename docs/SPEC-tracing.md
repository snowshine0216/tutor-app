# SPEC: Tutor traces in Phoenix (T124)

Accepted by the parent on 2026-12-25. Plan and reasons: [plan-tracing-pr.md](../tasks/plan-tracing-pr.md).

## 1. Settings

- `PHOENIX_URL`, `PHOENIX_API_KEY`, `PHOENIX_PROJECT`, read by `loadConfig`. All unset: tracing is off. Some set: startup fails with a message naming the missing variable, never a value.
- `PHOENIX_URL` is `http://` on a loopback host, or `https://`. Anything else is refused at startup. `PHOENIX_PROJECT` is letters, digits, `-` and `_`.
- The key goes only in the `Authorization` header. It is never logged, returned by an API or stored.
- `testConfig()` and the QA server ignore these variables from the real environment.

## 2. Recording (Tutor's database)

- The `usage` table stays the only copy inside Tutor. No event files.
- A new nullable column `usage.code` holds the app commit, written by `recordUsage`. The commit is the 40-hex folder name under `releases/` in the running path, otherwise `dev`. It survives clearing.
- The previous app release must still open and use a migrated database, because rollback keeps the live database.
- Voice: `meta.turns` is a list of `{ who: 'child' | 'tutor', text }` in spoken order. Final transcripts and lines the app speaks itself are kept, partial ones are not. Texts wait in memory until the next voice usage row and are written with it. At the end of a session, texts still waiting are written as one voice row with zero tokens and cost. Each final text is stored once. No audio.
- `/api/speak`: the spoken text is stored as the reply of the row, for paid calls only. Video: the prompt.
- Each text is cut at 20,000 characters.
- Voice rows have no `prompt`, so replay stays refused by the server and is not offered by the page.

## 3. Sending

- One loop, started by `buildServer` only when tracing is on, stopped by `onClose`. It wakes about every 10 seconds, never overlaps itself, and never throws into the app. Request handlers never wait for it.
- One-row table `trace_export`: last sent usage id, rows skipped, pending clear time. At the first start with tracing on, the position is the newest existing usage id, so older calls are not sent.
- A batch is at most 50 rows in id order. `POST {url}/v1/projects/{project}/spans` with JSON, 10 s timeout. Phoenix answers 202, which means queued only. The loop then reads `GET …/spans?span_id=…` and moves the position only when every span of the batch is found.
- `trace_id` and `span_id` are derived from a random database id (kept in `trace_export`) and the usage id, so the same row always gets the same ids and two databases never collide.
- Phoenix refuses a whole batch when one span is a duplicate or invalid (HTTP 400). Duplicates count as arrived. An invalid row is skipped and counted. All other rows are still sent.
- Network errors, timeouts, 401, 403, 5xx: keep the position, retry with a growing delay up to 5 minutes, log one warning without content or key when the state changes.
- One usage row is one trace with one root span of kind `LLM`: name = purpose; end = `ts`, start = `ts - latencyMs`; status `ERROR` with the message for a failed call.
- Attributes: `input.value`, `output.value`, `llm.model_name`, `llm.provider`, `llm.token_count.prompt|completion|total`, `session.id` = `ref` when present, `metadata` = usage id, effort, cost, currency, code, photo links. For voice, input is the child's text and output the tutor's text, with the ordered turns in `metadata`.
- Photo links are `https://{TUTOR_PUBLIC_HOST}/api/trace/image/{name}`, or the local address without a public host. Photo bytes are never sent.
- Before sending, every configured key value (all providers and Phoenix) of at least 8 characters is replaced by `[redacted]` in every string of the span, error messages included.

## 4. Clearing

- `DELETE /api/trace` clears Tutor as today. When this database has ever had tracing on, it also saves, in the same transaction, the clear time and moves the position to the newest usage id. It returns at once.
- While a clear is pending the loop sends nothing. It calls `DELETE {url}/v1/projects/{project}/traces?start_time=1970-01-01T00:00:00Z&end_time={clear time}`, then checks that no trace older than the clear time remains, and only then removes the mark. A 404 for the project counts as empty. Because Phoenix stores in the background, the check must pass twice, at least 5 seconds apart.
- A batch being sent when the parent clears cannot survive: the loop finishes that batch first, does not move the position back, then clears.
- A second clear while one is pending keeps the later time. The mark survives a restart. If tracing is off, the mark stays and the page says so.

## 5. Status and page

- `GET /api/trace/status`: `{ enabled, waiting, skipped, clearing, lastError }`, where `lastError` is a short code, never content.
- The 调用记录 page shows: off, all sent, N waiting, or “Phoenix 待清除”. After a clear it says 已清除 for Tutor's own part, and says it for Phoenix only when `clearing` is false.
- It says that nightly server backups keep a copy for up to 14 days, and encrypted off-server backups keep text for up to 90 days and photos for up to 35 days.
- “只存在这台电脑上…不会上传” is replaced by wording that is true on the server and with tracing on or off.
- A voice row shows the turns as 她 / 猫老师.
- D17 in `docs/SPEC.md` is amended: a self-hosted Phoenix is allowed. A third-party hosted service is still not.

## 6. Limits

- No new dependency. Modules under 200 lines, functions under 20 lines.
- Phoenix's own nightly backups and Tutor's keep cleared data for up to 14 days; Tutor's encrypted off-server copies keep cleared text for up to 90 days and cleared photos for up to 35 days.
- A voice chat open during a clear can write a sentence spoken just before it.
