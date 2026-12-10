# v1 verification (SPEC §11)

Status per success criterion. ✅ = verified with the evidence shown; “parent” = the parent's run on the iPad (2026-12-10, reported all fine), with log rows where the log shows it.
iPad address: from `tailscale serve status` (see README, "Use on the iPad").

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Tests + typecheck pass; `verify` covers every CLAUDE.md case | ✅ 2026-12-10 | `npm test`: shared 70, backend 274, web 97 passed; `npm run typecheck` clean. CLAUDE.md cases in `shared/src/verify.test.ts`. |
| 2 | iPad: photo → readings confirmed → marked results < 20 s; calculator corrects a mis-marked math item | ✅ parent 2026-12-10 (time over target) | Parent: works on the iPad. Log: Check grade row 72 (Qwen low) **20.4 s**; 聊一聊 held-photo grade row 81 **34.5 s** — both above the 20 s target. Attempts saved: 8 problems from 2 worksheets. No calculator-override case seen in this run (covered by unit tests and the T20 run). |
| 3 | Practice: 6 levelled questions, instant checks, clean A4 print with answer key | ✅ parent 2026-12-10 | Parent: works on the iPad. Log: practice row 76 (DeepSeek low, 7.8 s). Print: parent check; earlier headless 2-page A4 PDF (T16). |
| 4 | Settings switches model + effort per slot; next call uses them (Costs recent calls) | ✅ parent 2026-12-10 (no log trace) | Parent reports fine. Every brain call logged during the iPad run (rows 71–84) used the defaults (grading Qwen low, practice DeepSeek low), so the switch is not visible in the log. API-verified in T12 (`settings.test.ts`: the next call uses the saved model + effort). |
| 5 | Lab: one photo through both models side by side; accuracy per model × effort with ground truth | ✅ parent 2026-12-10 (no log trace) | Parent reports fine. No Lab run was logged after 14:21 today, so the iPad Lab run is not visible in the log. API-verified in T10/T11 (Qwen off 100 %, DeepSeek off 80 % on the synthetic fixture). |
| 6 | Costs totals = sum of rows; hand checks to ¥0.0001 for DeepSeek peak, off-peak, Qwen, voice | ✅ 2026-12-10 | Month summary ¥2.538216 = sum of 70 DB rows ¥2.538216 (diff 0). Hand checks, all diff 0: DeepSeek peak row 11 (14:15 local = 06:15 UTC Thu; 353 in / 2231 out → $0.002783); off-peak row 1 (1181 / 3490 → $0.002271); Qwen row 2 (1591 / 1663 → $0.000815); voice row 50 (cached text 2216, audio in 78, text out 68, audio out 185 → ¥0.078260). Rates from `backend/src/usage/prices.ts` as they were when each row was logged. Qwen rows logged before the CNY price fix use $0.113 / $0.382; from then on ¥0.8 / ¥0.1 cached / ¥2.7 (parent's Bailian console). |
| 7 | Talk: Chinese + English conversation, interruption, "check homework" by voice; voice + speed from Settings | ✅ parent 2026-12-10 | Parent: works on the iPad. Log: voice turns rows 78–84; photo given from the library first, graded (row 81), then handed to `check_homework` and discussed (rows 82–84). Read-aloud (`speak`) rows 71–77 use the Settings voice. English lesson, barge-in and the voice / speed change: parent check (not distinguishable in the log). |
| 8 | A missing key disables only that provider, naming the variable | ✅ 2026-12-10 | Server started with `DEEPSEEK_API_KEY` empty: `/api/health` → deepseek `{available:false, missing:"DEEPSEEK_API_KEY"}`, qwen and doubao available; `POST /api/practice` → `{code:"provider_unavailable", missing:"DEEPSEEK_API_KEY"}` with no model call. |

## HTTPS setup (T21)
- Production build served by the backend: `npm run build && npm start` → `/` and `/talk` return the page, unknown `/api/*` → 404 JSON.
- Server now listens on `127.0.0.1` (setting `HOST`); a request to the Mac's Wi-Fi address is refused.
- `tailscale serve --bg 8787`: ✅ 2026-12-10 — tailnet-only HTTPS proxy to `127.0.0.1:8787`, Let's Encrypt certificate (valid to 2027-03-10), `/api/health` → 200 over HTTPS from the Mac.

## Parent run on the iPad
2026-12-10 19:17–19:25, iPad Air over `https://<mac>.ts.net`: parent reports every check fine. Known follow-ups: grading time 20–35 s vs the 20 s target; the Settings switch and the Lab run left no log rows from this session.

### 2026-12-10 — iPad findings
- Photo library could not be used: every photo input had `capture="environment"`, which on iPad Safari opens the camera
  directly (its library thumbnail does nothing). Fixed: Check, 聊一聊 and Lab now show 📷 拍照 and 🖼️ 从相册选 as two buttons
  (`web/src/components/PhotoPick.tsx`, test in `PhotoPick.test.tsx`).
- 聊一聊 had no photo entry until the tutor called `check_homework`. Added: during a chat a “给喵老师看作业” bar
  (📷 / 🖼️) is always shown; the photo is graded at once and held, and the tutor's next `check_homework` call is answered
  with it immediately (`web/src/talk/held.ts` + test). Persona: “我拍好了” also triggers `check_homework`.
  Seeduplex has no text-query event, so the tutor still needs her to say it — the screen tells her what to say.
