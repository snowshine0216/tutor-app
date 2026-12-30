# J29 Diary photos and videos

The child or parent can attach photos and short videos to a diary day on 今天 using a dedicated private R2 bucket (backed by local fake R2 offline), adjust daily caps in 设置 (including setting a cap to 0 to disable new uploads while preserving existing items), see a clear refusal message for over-limit batches, zoom photos, stream videos via HTTP Range 206, remove one item, and multi-select/unselect items for bulk removal.

## Sub-features

- `j29-media-settings` adjusts 每日最多照片数, 每日最多视频数 and 单个视频上限 (MB) in 设置, including setting photos to 0 to disable 添加照片 with a clear hint while keeping existing items viewable and deletable, then restoring the limit.
- `j29-media-upload` compresses and uploads multiple photos and a short MP4 video with a poster thumbnail directly via presigned PUT URLs, showing live counters (照片 X/N · 视频 Y/M) and refusing an over-limit batch with a clear message.
- `j29-media-view` opens a photo lightbox zoom and a video player modal (`preload="metadata"`) streaming via HTTP Range 206 from the local fake R2 server, with zero `<video>` elements in the gallery grid before opening.
- `j29-media-delete` confirms single removal from the viewer and multi-select/unselect bulk removal with `全选` / `取消全选` and inline confirmation, persisting across reload at 1280 and 390 px with no horizontal scroll.

## How to get to it (user POV)

1. Open 设置 → 日记照片与视频 to adjust daily photo/video caps (0–50 / 0–20) and per-video MB limit (10–500). Setting a cap to 0 blocks new uploads while keeping existing items viewable and deletable.
2. Open 今天, scroll to 今天的日记, and tap 添加照片 or 添加视频 to attach files directly via presigned URLs.
3. Tap a photo thumbnail to zoom, or a video thumbnail (with duration badge) to open the video player.
4. Tap 选择 to enter multi-select mode, tap items or 全选 / 取消全选, tap 删除所选 (N), and confirm inline.

## Driving it with Playwright

Run `npm run verify:e2e -- --grep 'J29 '`. The QA server (`qa/e2e/server.ts`) boots the local offline fake R2 server with CORS, SigV4 verification, and HTTP Range 206 support. Uses a fixed isolated day in 2027 so it never collides with J24, J26, or J27.

## Gotchas

Only run against the offline fake R2 started by `qa/e2e/server.ts`. Real Cloudflare R2 requires the CORS policy in `docs/SOP-deploy.md` §14.
