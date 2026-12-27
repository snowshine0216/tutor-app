# 喵老师 — family homework tutor

A patient AI tutor for one Grade 1 child (Math, English and 语文): checks a photographed worksheet, explains by voice,
and makes practice sheets. Family use only. Project rules: `CLAUDE.md`; decisions: `docs/SPEC.md`.

## Run on the Mac

```bash
npm install
cp .env.example .env        # then fill in the keys yourself; .env never goes into git
npm run dev                 # backend :8787 + web :5173 → http://localhost:5173
npm test && npm run typecheck
```

A missing key turns off only that provider; the app names the variable to add.

## Use on the iPad

Safari only allows the microphone on an HTTPS page, so the iPad reaches the Mac through Tailscale.
The page is private to your tailnet (`tailscale serve`, not Funnel): nothing is on the public internet.

**Once:**
1. Install Tailscale on the Mac and the iPad and sign in to the same account on both.
2. On the Mac run `tailscale serve --bg 8787`. The first time, it prints a link to turn on Serve (and HTTPS
   certificates) for the tailnet — open it, approve, and run the command again. The setting survives restarts.
3. `tailscale serve status` prints the address, `https://<mac-name>.<tailnet>.ts.net`.

**Each time:**
1. On the Mac, stop `npm run dev` if it is running (it uses the same port), then:
   ```bash
   npm run build && caffeinate -i npm start   # caffeinate keeps the Mac awake while the app runs
   ```
2. On the iPad, make sure Tailscale is connected, open the address in Safari, and allow the microphone the first
   time you open 聊一聊 if follow-up is enabled. Optional: Share → Add to Home Screen for a full-screen app.
3. When finished, press Ctrl-C on the Mac.

The server listens on `127.0.0.1` only, so other devices on the Wi-Fi cannot reach it; Tailscale forwards the
iPad's requests locally. To stop sharing completely: `tailscale serve reset`.

**If something is wrong:**
- Page does not load: is Tailscale on (both devices) and is `npm start` running? `curl -s localhost:8787/api/health`.
- "not found" instead of the app: the dev server is running, not `npm start` — the dev server does not serve the page.
- No microphone on 聊一聊: Safari → Settings for this website → Microphone → Allow.

## Follow-up questions

Follow-up is off by default. The 聊一聊 tab and the typed and voice follow-up controls in 拍照读题 are hidden.
To enable them, add `TUTOR_FOLLOWUP_ENABLED=1` to `.env` and restart the tutor server.

## Verify changes

Use Node 24 on macOS. The full suite uses installed Chrome, Playwright's FFmpeg, Python 3 with Pillow,
the system Chinese fonts and Poppler (`pdfinfo` and `pdftotext`). No provider keys are needed for verification.

```bash
npm ci
npx playwright install ffmpeg
npm run verify
npm run scorecard -- --check
```

Check the [QA guide](qa/README.md) for setup, evidence and free model replays.
The [playbook](docs/qa/playbook.md) explains the five rules with examples.
See the [changelog](CHANGELOG.md) for release history. The [worksheet guide](docs/worksheet-tutor.md)
covers 拍照读题, 知识库, selected mistakes and private evals. [Video setup](docs/video-demonstrations.md)
is optional. The [release checklist](docs/qa/release-0.5.0.md) covers the family server upgrade and rollback.
The [VPS SOP](docs/SOP-deploy.md) covers first install, Cloudflare Access, backups and Phoenix on the server.
