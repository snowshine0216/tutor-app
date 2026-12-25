# Spec: 喵老师 v1 — web tutor with switchable brain models, voice, OCR lab and cost tracker

Status: **Answers received 2026-12-10, awaiting approval together with `tasks/plan.md`.**
Vendor docs (fetched 2026-12-10, source of truth for voice): `docs/vendor/doubao-seeduplex-api.md`,
`docs/vendor/doubao-seeduplex-must-read.md`, `docs/vendor/doubao-realtime-api.md` (older O2.0 protocol, fallback only).

## 1. Objective

Build the family tutor described in `CLAUDE.md` as a **web app** the child uses on the iPad and the parent tunes from
the Mac, with these parent requests on top:

1. **Voice** via Doubao realtime voice 3.0 (Seeduplex): listens, speaks, can be interrupted, and calls our tools.
2. **Brain** (reading worksheets, marking, explanations, practice questions) switchable between:

   | Model | ID | Price per 1M tokens | Verified |
   |---|---|---|---|
   | **DeepSeek Flash (practice default)** | `deepseek-flash` (V4.1-Flash, vision) | in $0.15 / out $0.60 off-peak; $0.30 / $1.20 peak; cache hit $0.003 / $0.006 | api-docs.deepseek.com pricing, 2026-12-10 |
   | Qwen 3.8 Flash (**grading default**) | `qwen3.8-flash` (China mainland / Beijing endpoint, matches the parent's key) | in ¥0.8 / cached in ¥0.1 / out ¥2.7 (CNY) | Parent's Bailian console, 2026-12-10 (rows logged before that used $0.113 / $0.382, ≈0.4 % higher) | |

   DeepSeek peak = Mon–Fri 01:00–04:00 and 06:00–10:00 UTC. Both accept images and have a thinking mode.
   Claude Haiku 5.5 is **out of v1** (parent decision); the provider interface keeps a slot for adding it back.
3. **Settings page**: switch brain model and thinking effort (per task) and the voice, plus the prototype's settings.
4. **Handwriting test page ("Lab")**: one worksheet photo through both models side by side; readings, speed, cost;
   saved ground truth turns it into a measured accuracy comparison.
5. **Cost / token tracker** covering brain calls and voice sessions.

**Success looks like:** the child photographs a worksheet, the cat reads it back, marks it (calculator-verified),
explains out loud, and makes six practice questions; the parent sees what each worksheet and each chat cost, and which
model reads her handwriting best.

Users: the child (7, Grade 1, Chinese-first) and the parent (engineer, admin). One family, one Mac, never published.

## 2. Capability map

| Module id | Responsibility | Depends on |
|---|---|---|
| `verify` | Deterministic math checking, ported from prototype (`evalExpr`, `toNum`, `truthOf`, `verify`, `rightAnswer`) | — |
| `store` | SQLite (`node:sqlite`) schema + migrations; `config` (env, provider availability) | — |
| `usage` | Price table, pure cost calculation (USD + CNY), ledger writes and aggregate queries | `store` |
| `brain` | `BrainProvider` interface, DeepSeek + Qwen adapters, effort mapping, prompts, `grade` / `regrade` / `practice` services | `verify`, `usage`, `store` |
| `settings` | Typed settings with defaults + validation, read/write API | `store` |
| `lab` | Side-by-side model runs, ground-truth fixtures, accuracy scoring | `brain`, `usage`, `store` |
| `memory` | Attempts, skill mastery, learner summary | `store` |
| `voice` | `VoiceProvider` interface, Seeduplex client + relay, persona, tool bridge | `brain`, `memory`, `settings`, `usage` |
| `web` | Child UI (Check, Practice, Talk) + parent UI (Dashboard, Settings, Lab, Costs) | HTTP/WS APIs |

Build order: `verify`, `store` → voice spike (fail fast on the riskiest integration) → `usage` → `brain` → `lab`
→ `settings`, Costs → Check, Practice, Dashboard → `voice` relay, Talk page, tools → iPad HTTPS.

## 3. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **Web app first** (Vite + React + TS, served by the backend); SwiftUI deferred to a later milestone on the same API. | Parent accepted 2026-12-10. Parent pages are naturally web; one codebase ships sooner. |
| D2 | Two settings slots, each with model + effort: **Grading (vision) default = Qwen 3.8 Flash**, **Practice & explanations default = DeepSeek Flash**; Claude out of v1. Qwen uses the Beijing endpoint by default (`DASHSCOPE_BASE_URL` overrides). | Parent decisions 2026-12-10 (grading switched to Qwen after the synthetic smoke: Qwen 5/5 readings, DeepSeek misread ">" as "<"). |
| D3 | **Unified effort** `off / low / medium / high`, mapped by one pure function (table below). Defaults: grading **low**, practice **low** (changed from off on 2026-12-10: DeepSeek with thinking off wrote a wrong formula for a 2-step word problem in 2/3 runs, low got it right). | One control for the parent; the calculator catches math errors so practice can stay cheap. |
| D4 | DeepSeek and Qwen via the `openai` SDK with `baseURL` (both OpenAI-compatible). JSON replies validated with `zod`; invalid → one retry → friendly error. The model's verdict never overrides `verify`. | One adapter shape, typed validation. |
| D5 | **Voice = Seeduplex** (`wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue`, header `X-Api-Key`, `session.model = "1.2.6.1"`, JSON text frames, Base64 audio). Uses native **function calling** for the four tools. | The only Doubao realtime version with function calling; JSON frames are far simpler than the O2.0 binary protocol. |
| D6 | Fallback if the key is not enabled for Seeduplex: O2.0 binary protocol + keyword intents + `ChatTTSText` (designed, not built in v1). | Keeps a path open without building it twice. |
| D7 | Costs stored in their native currency (USD for brain, CNY for voice); pages show both using an editable FX rate setting (default 7.10 CNY/USD). | Prices are quoted in different currencies; no silent conversion at write time. |
| D8 | `node:sqlite` (Node 24 built in); DB and lab photos in `backend/data/`, git-ignored. | No native build; the child's handwriting never enters git. |
| D9 | npm workspaces: `shared/` (verify + types, used by backend and browser), `backend/`, `web/`. | Practice answers are checked instantly in the browser by the same code. |
| D10 | iPad access over HTTPS via `tailscale serve` (installed on this Mac). | Safari only allows the microphone in a secure context. |
| D11 | Monthly budget warning exists but is **off by default** (0 = off). | Parent answer Q4. |
| D12 | **Calculator plausibility guard**: a Grade 1 arithmetic result must be a whole number ≥ 0. Otherwise the model's formula is wrong: the item is flagged `suspect` ("?" + ask a grown-up), never marked with that answer; practice questions with such a formula are dropped. Raw model replies are kept in the local usage log (`meta.reply`). | 2026-12-10 parent report: "应该是 5.5" on a 移多补少 word problem. Replica (12 runs): Qwen right 7/7 at every effort; DeepSeek thinking-off wrote `(19-7-1)÷2` in 2/3 runs, right with any thinking. Model slip, not a setting bug. |
| D14 | **Grading cache** (setting `cacheGrading`, off by default; "清除缓存" button): key = sha256(photo, subject, model, effort, prompt text); hits skip the model and the usage log but are re-verified by the calculator. Never used by the Lab or practice. Practice questions whose AI answer disagrees with the calculator are dropped. All settings are read per request (hot); the web header re-applies name/language on save. | Parent requests 2026-12-10. |
| D15 | **Grading per blank, no guessing**: each blank is its own item (`part` 算式 with an `equation` check — the child's own formula must be arithmetically true — and 答 with an arith check), so a correct first step gets credit. student/correct answers hold only the answer, no notes. Cut-off or covered questions are never completed by the model: they go to `skipped` and the Check page says "有 N 道题没拍全". Blank answers show grey ○ "还没写 · 应该是 X" (not ✗) with 听讲解/练一练, and count as a mistake (err `blank`, 没写): saved as attempts and practised (revised 2026-12-10 after parent report); decimal results are flagged suspect. | Darts-sheet report 2026-12-10. |
| D16 | **Printable sheet v2**: one compact A4 page — title band with the cat, 姓名/日期/得分, a yellow 小提示 box (`tip` from the practice reply: one method line, ≤ 2 worked examples whose equations are checked by the calculator — false ones dropped — and one ✗ common-mistake line), sections A 基础练习 (levels 1–3) / B 挑战一下 (4–6) as numbered cards, one question per row, with inline answer boxes, word problems get 列式 + 答 boxes, footer; answer key on page 2. Check and Practice state is kept across tab switches. | Parent request 2026-12-10. |
| D17 | **调用记录 (trace page, option A)** under 家长: every model call's full prompt, photo(s), raw reply, provider/model/effort, tokens, time and cost, from the usage ledger (`meta.prompt/images/reply`). Photos are saved once by content hash in `backend/data/trace/` (git-ignored, served only by `GET /api/trace/image/:name` with a strict name check). Replay (`POST /api/trace/:id/replay`, two-step confirm, purpose `replay` counted as parent spend) re-sends the same prompt and photo. Clear (`DELETE /api/trace`) removes prompts, replies and photos but keeps costs. A self-hosted Phoenix instance is allowed (see `docs/SPEC-tracing.md`). A third-party hosted tracing service is still not allowed. | Parent choice 2026-12-10; amended 2026-12-25. |
| D18 | **Skills and de-duplication in 学习情况**: skills gain 移多补少 and 解决问题（应用题）; the grader picks the skill a question really trains, uses one skill for all parts of a question (also enforced in code: first part wins), and writes a short new name when none fits. Worksheet id = hash of the photo, so re-checking the same photo replaces it: the summary counts only the latest check per sheet, then the latest answer per homework question — "same question" = same numbers in the same order and ≥ 80 % alike wording (character pairs, ignoring spacing, punctuation and bracketed word notes), because the model rewords a question on each check (`backend/src/memory/question.ts`); recent mistakes never repeat a question. Practice attempts all count. | Parent report 2026-12-10. |
| D19 | **A multi-step question is one problem**: steps marked with `part` (算式 / 答) and the same n are grouped; the Check score and saved attempts count problems. The attempt keeps the full question (longest step text) and lists only the wrong steps as "答：空着" → "答：3"; 学习情况 shows ✗ 她写的 / ✓ 应该是. Items without a part are never grouped (two sections may both have a "1."). Grade prompt has explicit rules for explanations a 7-year-old can follow (own names and numbers, one small step per sentence, act-it-out, no grown-up words, praise a right step first, full-sentence answer) with a worked example. | Parent report 2026-12-10. |
| D20 | **Doubao read-aloud** replaces the browser voice for spoken lines: `POST /api/speak` opens a muted Seeduplex session (read-aloud persona), sends `speech_text_buffer.commit`, streams a 24 kHz WAV header + PCM with no `Content-Length` as audio arrives (T125; `docs/SPEC-read-aloud-stream.md`), waits for the first audio before sending headers (502/503 JSON before any audio), ends on `audioDone`, and records purpose `speak` once afterwards. One producer per (text, voice, speed) shares chunks from the start with concurrent callers and keeps running if a reader leaves; silence limits are 15 s first / 10 s idle / 5 min total on the server and 20 s first / 12 s idle (no total limit) on the page. Complete clips cache in `backend/data/speak/` and replay as full WAV (`x-cache: hit`). The page plays streamed PCM via `web/src/audio/player.ts` after ~0.5 s buffer (collecting into the shared `<audio>` element if `AudioContext` is not running), manages `navigator.audioSession` during streaming, stops cleanly on error after audio starts, treats HTTP 200 non-WAV as an error, and times out silent browser speech after 5 s with `没有声音，请再点一次。`. Setting `readAloud` 豆包 / 浏览器 (default 豆包); latest line wins; the shared audio element is unlocked on the first tap for iPad Safari. | Parent: browser voice sounds bad; T125: Doubao now sends audio at speaking speed. |
| D21 | **`/ws/voice` relay** (T18): browser binary = 16 kHz int16 mic audio, JSON control `mute/unmute/interrupt/say/close`; relay → browser binary = 24 kHz int16 audio, JSON `ready/userText/botText/speechStarted/audioDone/error/closed`. Persona from Settings at connect (`voice/persona.ts`). Measured live 2026-12-10: first audio 1.7–1.8 s after the question; one turn ≈ ¥0.08 (persona text is cached by the service after the first turn). Seeduplex sends a turn's `response.done` (usage) 4–5 s after its audio and only while input audio keeps flowing, so `close()` keeps silent audio going until it arrives (max 8 s); otherwise the last turn would never be billed. Live check: `npm run voice:relay -w backend` (≈ ¥0.10). | T18 |
| D22 | **Talk page** (T19, `/talk`): mic opens first (permission prompt) and only then the voice socket, so no paid session idles; AudioWorklet (Blob URL) buffers exactly 20 ms at the device rate → box-filter downsample → 320-sample 16 kHz int16 frames; replies play from one AudioContext, scheduled back to back, flushed on `speechStarted`; cat mood = connecting→think, playing→talk. Captions: child ASR partials are cumulative *and revised* ("喵老师。" → "喵老师"), so each partial replaces the open line; tutor text appends, `done` sets the full text. Toggle 老师说话时也可以打断 (default on; off = mic frames not sent while the tutor plays, for loud speakers); 老师停一下 = interrupt. Leaving the page ends the session. Turn counter shows ≈ ¥0.08/turn. Live 2026-12-10 in headless Chrome (q1.wav injected as the mic): captions + guided reply + cat animation OK, one turn ¥0.080 in the ledger. Real-mic and speaker echo still need the parent's Mac/iPad check. | T19 |
| D23 | **Voice tools** (T20, `backend/src/voice/tools/`): `check_homework` runs on the page (photo → `/api/grade`, so cache, calculator and cost ledger are reused; the relay re-verifies the items with `verifyItem`, it never trusts the browser copy) and returns unsure readings first with no verdict, so the cat confirms before marking. `record_attempt(source, id, answer)` is the only judge: homework = confirmed/corrected reading re-marked by the calculator (answer key for non-math); practice = `rightAnswer`, hint after the 1st miss, answer after the 2nd, saved once (right only on the 1st try). `make_practice` never gives the voice model the answers. Homework from a voice session is saved as one batch (one ts, photo-hash worksheetId) when the session ends or the next sheet is checked; problems whose reading was never confirmed are left out. Parallel calls are answered in one `conversation.item.create`; unknown tool / bad args / failures → `{error}` result; the page has 5 min to send the photo. Live 2026-12-10 (synthetic sheet, Tingting TTS as the child): Doubao waited 21 s for grading without trouble; the tutor praised 3 right, asked “8+5，你写的是12，对吗？”, called record_attempt on “对的”, explained with sticks. A turn with the sheet in context ≈ ¥0.20 (plain ≈ ¥0.08). | T20 |
| D24 | **Server listens on 127.0.0.1** (setting `HOST`, default `127.0.0.1`). The iPad reaches it only through `tailscale serve` (tailnet-only HTTPS, not Funnel); production = `npm run build && npm start` on :8787. | The API has no login and spends money; binding all interfaces let anyone on the home Wi-Fi call it. |
| D25 | **Request guard** (`backend/src/guard.ts`): every HTTP and WebSocket request must carry a Host of this Mac (localhost / 127.0.0.1 / ::1) or a `*.ts.net` name, and any Origin must be one of those too; otherwise 403. | No login on the API: blocks DNS rebinding (reading the child's photos) and other web pages starting paid calls or voice sessions (T22 review). |
| D26 | **Voice review fixes** (T22): on 聊一聊 a wrong answer waits for her confirmation like an unsure reading (no ✗, no answer sent to the tutor before) — CLAUDE.md wins over D23's “unsure only”. One photo request at a time: a newer `check_homework` answers the older one as superseded; every photo (asked or offered) goes through one held path. A Doubao session ends on any fatal error and never reconnects afterwards; a hidden page ends the chat after 2 minutes (grace for the iPad camera). An arithmetic check the calculator cannot evaluate is `suspect`, never the model's verdict. | Review findings 2026-12-10; keeps paid sessions bounded and the calculator / confirm-first rules absolute. |
| D13 | Practice **defaults to the latest checked sheet's mistakes** (all wrong, non-suspect items, ≤ 10); the per-item 练一练 still targets one mistake; skill buttons remain. | Parent request 2026-12-10. |

Effort mapping (Qwen parameter names confirmed from official docs in task 8):

| Level | DeepSeek Flash | Qwen 3.8 Flash |
|---|---|---|
| off | `thinking:{type:"disabled"}` | `enable_thinking:false` |
| low | `thinking:{type:"enabled"}`, `reasoning_effort:"low"` | `enable_thinking:true`, `thinking_budget:1024` |
| medium | enabled, `reasoning_effort:"high"` | `thinking_budget:4096` |
| high | enabled, `reasoning_effort:"max"` | `thinking_budget:16384` |

## 4. Feature requirements

### 4.1 Check page (grading flow)
- Photo (camera or file) → shrink to 1600 px long side, JPEG 0.85 (prototype `shrink`) → `POST /api/grade`.
- Backend calls the grading model with the prototype's `gradePrompt` → zod-validated items → `verify` each.
- **Confirm step first**: items with `read_confidence < 0.75` are yellow; readings can be corrected; changed non-math
  items are re-marked with the prototype's regrade prompt; math is re-verified by code only.
- Results: ✓/✗, "已用计算器复核" tag, explanation (zh; en too for English items), hint, "练一练" per wrong item.
  Explanations are spoken by the cat's voice when a Talk session is open, else by browser speech synthesis.
- Attempts saved after confirmation.

### 4.2 Practice page
- 6 questions, levels 1–6, from a skill or a mistake (prototype `pracPrompt` + `fixItem`).
- Answers checked in the browser by `shared/verify`; hint after the first miss, answer after the second, never scolding.
- **Printable** A4 sheet (name / date / score + answer-key page) via print CSS → "Save as PDF".

### 4.3 Settings page (parent)
| Setting | Values | Default |
|---|---|---|
| Grading model | DeepSeek Flash, Qwen 3.8 Flash (greyed out with "set `X` in .env" when the key is missing) | Qwen 3.8 Flash |
| Grading effort | off / low / medium / high | low |
| Practice & explanations model | same | DeepSeek Flash |
| Practice effort | off / low / medium / high | low |
| Voice | curated child-friendly list (below) | Vivi 2.0 |
| Speech speed | −50 … 100 (Seeduplex `speed`) | −10 (a little slower for a 7-year-old) |
| Child's name, tutor's name, UI language, daily limit (0 = off) | as prototype | —, 喵老师, 中文, 0 |
| FX rate CNY per USD | number | 7.10 |
| Monthly budget warning (CNY, 0 = off) | number | 0 |
| Grading cache (+ clear button) | on / off | off |

A "test" button next to each model makes a tiny call and shows latency and cost. Settings save immediately.

Voice list (from `docs/6561/1257544`, the voices marked for S2S full-duplex; characters from existing cartoons
are excluded per `CLAUDE.md`): Vivi 2.0 `zh_female_vv_uranus_bigtts`, 小何 2.0 `zh_female_xiaohe_uranus_bigtts`,
云舟 2.0 `zh_male_m191_uranus_bigtts`, 小天 2.0 `zh_male_taocheng_uranus_bigtts`, 儿童绘本 2.0
`zh_female_xiaoxue_uranus_bigtts`, Tina老师 2.0 `zh_female_yingyujiaoxue_uranus_bigtts`, 温柔妈妈 2.0
`zh_female_wenroumama_uranus_bigtts`, 邻家女孩 2.0 `zh_female_linjianvhai_uranus_bigtts`, Dacey
`en_female_dacey_uranus_bigtts`, Stokie `en_female_stokie_uranus_bigtts`, Tim `en_male_tim_uranus_bigtts`.

### 4.4 Handwriting Lab page (parent)
- Upload a photo (or pick a saved fixture), choose subject, tick one or both models with an effort each → parallel runs.
- One column per run: each item's question / student answer / confidence, plus latency, tokens, cost. Disagreements
  between columns are highlighted.
- **Ground truth**: the parent types the true answers once → saved as a fixture (`backend/data/lab/<id>.{jpg,json}`).
  Runs on a fixture show **reading accuracy** (normalized exact match per item); an aggregate table shows
  model × effort → accuracy, avg latency, avg cost per worksheet across all fixtures.
- Lab calls are logged with `purpose = lab`, kept apart from the child's usage on the Costs page.

### 4.5 Costs page (parent)
- **Brain calls**: one `usage` row per call — time, provider, model, effort, purpose (`grade|regrade|practice|lab|ping`),
  input / cached-input / output / reasoning tokens (as reported), cost + currency (computed at call time, incl. DeepSeek
  peak/off-peak), latency, ok/error, worksheet or session id.
- **Voice**: one row per Seeduplex `response.done` usage report, priced from the parent's console price table
  (CNY per token, 2026-12-10):

  | Token type | ¥ / token | ¥ / 1M |
  |---|---|---|
  | input text | 0.00001 | 10 |
  | input audio | 0.00008 | 80 |
  | cached text | 0.000005 | 5 |
  | cached audio | 0.000005 | 5 |
  | output text | 0.00008 | 80 |
  | output audio | 0.0003 | 300 |

  Usage shape (recorded in the T4 spike, 2026-12-10, `backend/src/voice/seeduplex/__fixtures__/spike-session.jsonl`):
  `response.done.response.usage.input_token_details.{text_tokens, audio_tokens, cached_tokens_details.{text_tokens,
  audio_tokens}}` and `output_token_details.{text_tokens, audio_tokens}`; uncached and cached input are separate.
  Measured: ¥0.10 and ¥0.16 for the two spike turns (output audio dominates). Voice session minutes are logged as well.
- Page: today / 7 days / this month in CNY and USD; breakdown by model and by purpose; cost per worksheet; cost per
  voice minute; daily bar chart; recent-calls table.
- All prices live in one file (`backend/src/usage/prices.ts`) with source and date per row.

### 4.6 Talk page (voice)
- Browser mic → AudioWorklet → 16 kHz int16 PCM in 20 ms packets → our WebSocket → backend relay → Seeduplex
  (`input_audio_buffer.append`, real-time pacing, as the doc requires). Output `pcm_s16le` 24 kHz → browser playback.
- Interrupting: when `conversation.item.input_audio_transcription.started` arrives, the browser drops queued audio.
  Mic off → `input_audio_mute.commit`; on → `input_audio_unmute.commit` (the doc's keep-alive rule).
  Close with `session.close` and wait for `session.closed` before closing the socket (avoids error 55000001).
- Persona in `session.instructions`: the `CLAUDE.md` non-negotiables (Chinese default, English lessons in English,
  never scold, confirm readings before marking wrong, short warm sentences).
- Tools declared in `session.update.tools`; results returned with `conversation.item.create` (`role: "tool"`, same
  `call_id`, JSON string output):
  - `check_homework()` → the screen asks for a photo → grade → result lists low-confidence readings first so the cat
    confirms them out loud; the marked worksheet shows on screen.
  - `make_practice(skill, from_mistake?)` → six questions on screen; the cat reads the first one.
  - `get_learner_summary()` → weak skills, recent mistakes, what to review first.
  - `record_attempt(...)` → saves a result.
- The cat SVG animates while speaking (prototype CSS). Behind a `VoiceProvider` interface (Qwen-Omni later).

### 4.7 Parent dashboard
Prototype parent tab from real `attempts`: total, accuracy, active days (14 d), weakest skill, accuracy by skill,
common error types, recent mistakes, "practice this" buttons.

## 5. Tech stack
Node 24 + TypeScript (ESM, strict); Fastify 5 (`@fastify/websocket`, `@fastify/static`, `@fastify/multipart`);
`openai` SDK (DeepSeek, Qwen); `ws` (Seeduplex client); `zod`; `node:sqlite`; `dotenv`; Vite + React 19 +
React Router; Vitest. No CSS framework — port the prototype's CSS tokens and components.

## 6. Commands
```
npm install                      # root; installs all workspaces
npm run dev                      # backend (tsx watch, :8787) + web (vite, :5173, proxies /api and /ws)
npm test                         # vitest run in shared, backend, web — no network
npm run typecheck                # tsc --noEmit in every workspace
npm run test:live -- <provider>  # opt-in live smoke test (costs money; ALLOW_SPEND=1 + key)
npm run voice:spike -- <file.wav># terminal Seeduplex round trip; prints events, saves fixtures
npm run build && npm start       # web build served by backend on :8787
tailscale serve --bg 8787        # HTTPS for the iPad
```

## 7. Project structure
```
tutor-app/
  .env                          # yours, git-ignored (template: .env.example)
  shared/src/verify.ts, types.ts, skills.ts
  backend/src/
    server.ts, config.ts
    store/db.ts, migrations.ts
    usage/prices.ts, cost.ts (pure), ledger.ts
    brain/types.ts, effort.ts (pure), prompts.ts, parse.ts, providers/deepseek.ts, qwen.ts, registry.ts, grade.ts, practice.ts
    settings/schema.ts, repo.ts
    lab/score.ts (pure), fixtures.ts, run.ts
    memory/attempts.ts, summary.ts (pure)
    voice/types.ts, persona.ts, tools.ts, seeduplex/events.ts (pure), seeduplex/client.ts, relay.ts
    routes/*.ts
  backend/scripts/voice-spike.ts
  backend/data/                 # git-ignored: tutor.sqlite, lab/
  web/src/pages/{Check,Practice,Talk,Dashboard,Settings,Lab,Costs}.tsx, components/Cat.tsx, audio/*, api.ts, i18n.ts
  docs/SPEC.md, docs/vendor/*, tasks/plan.md, tasks/todo.md
  reference/prototype.html      # unchanged
```

## 8. Code style
Functional core, imperative shell. Example:
```ts
// brain/effort.ts — pure, unit-tested; adapters only spread the result into their request body
export type Effort = 'off' | 'low' | 'medium' | 'high';
const DEEPSEEK_EFFORT = { low: 'low', medium: 'high', high: 'max' } as const;
export const deepseekEffort = (e: Effort) =>
  e === 'off'
    ? { thinking: { type: 'disabled' as const } }
    : { thinking: { type: 'enabled' as const }, reasoning_effort: DEEPSEEK_EFFORT[e] };
```
Files < 200 lines, functions < 20 lines where practical, no stateful classes, I/O only in `providers/`, `store/`,
`routes/`, `seeduplex/client.ts`, `relay.ts`, and web `api.ts` / `audio/`.

## 9. Testing strategy
- **TDD**: Vitest, test next to source (`foo.ts` → `foo.test.ts`).
- Pure unit tests (no mocks): `verify` (CLAUDE.md cases 8+5, 15−9 blanks, 9 ○ 6+4, 十三, plus prototype samples),
  effort mapping, costs incl. DeepSeek peak boundaries and CNY voice pricing, zod parsing of good/garbled output,
  lab scoring, learner summary, Seeduplex event builders/parsers (vectors from the doc + spike recordings).
- Adapter tests on **recorded** responses (`__fixtures__/`); `npm test` never touches the network.
- Route tests with Fastify `inject`, a fake `BrainProvider`, in-memory SQLite.
- Live smoke (`npm run test:live`): one tiny call per provider, only with the parent's go-ahead.
- UI: pure view helpers unit-tested; pages checked in the browser at iPad width.

## 10. Boundaries
- **Always:** keys only from `.env` via `config.ts`; `npm test` + `npm run typecheck` before each commit; math verified
  in code; every model call and voice turn logged to `usage`; photos and DB out of git; small commits on a feature branch.
- **Ask first:** dependencies beyond §5; live API runs beyond one smoke call per provider; schema changes after v1;
  persona rule changes; adding a model or provider.
- **Never:** commit `.env`, photos or the DB; print keys; let a model verdict override `verify`; use an existing cartoon
  character or its voice; push to `main` or merge without the parent's go-ahead.

## 11. Success criteria (v1 done)
1. `npm test` and `npm run typecheck` pass; `verify` covers every CLAUDE.md case.
2. On the iPad (Tailscale HTTPS URL): photo → readings confirmed → marked results with explanations in < 20 s with the
   default model; a math item the model mis-marks is corrected by the calculator and tagged.
3. Practice makes 6 levelled questions, checks answers instantly, and prints a clean A4 sheet with an answer key.
4. Settings switches model and effort per slot; the next call uses them (visible in the Costs recent-calls table).
5. Lab runs one photo through both models in parallel and shows readings, latency, tokens and cost side by side; with
   ground truth saved it shows accuracy per model × effort across fixtures.
6. Costs totals equal the sum of logged rows; hand checks match to ¥0.0001 for one DeepSeek peak row, one off-peak
   row, one Qwen row and one voice row.
7. Talk: the child holds a Chinese and an English conversation with the cat, interrupts it, and asks it to check
   homework (tool call → photo → spoken result); the voice and speed can be changed in Settings.
8. A missing key disables only that provider, with a message naming the env variable.

## 12. Open questions
- ~~Q7 Seeduplex access~~ — confirmed by the parent and by the T4 spike (session, speech, tool call all worked).
