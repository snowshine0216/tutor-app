# Optional video demonstrations

The parent turns on 设置 → 视频小演示 (off by default). While it is on, 检查作业 explanations, 练一练 hints and 拍照读题 offer a five-second HappyWan demonstration, and in 聊一聊 she or the parent can ask for one by voice (tool `make_video`). While it is off, no button exists, the voice tool is not declared and `POST /api/video` answers 403. Each request uses 480P, the lowest supported resolution, and audio. The child or nearby parent explicitly presses the priced button. A small action and one question encourage the child to respond after watching.

Set `HAPPY_WAN_WORKSPACE_ID` and `DASHSCOPE_API_KEY` in the backend's gitignored `.env`, then restart the backend. The workspace and key must belong to Beijing. The host is constructed from the validated workspace ID. The photo itself is never sent for video generation. Only the selected short learning text is included.

The Beijing published rate checked on 2026-12-12 is ¥0.30 per output second. The five-second estimate is ¥1.50 and is recorded in the local cost ledger when a task is submitted, with `estimated: true` in its metadata. Actual billing, discounts and failed-task charges must be reconciled against Alibaba Cloud. Failed submissions record no estimated charge.

POST `/api/video` creates a task for `{ "topic": "short learning text" }`. GET `/api/video/status` reports configuration availability and the estimate. GET `/api/video/:taskId` polls a task created by this backend. Task metadata persists privately in `video-tasks.json` under the configured data directory. Duplicate topics reuse an unexpired pending or successful task. Result URLs expire after 24 hours. Failed generation can be explicitly requested again.

The clip length is five seconds. Provider processing generally takes minutes. The lesson remains usable during generation, and the page polls every 15 seconds while open. Navigating away stops polling without canceling the provider job. Returning to the same topic can recover its task through the generation action without submitting another job during its 24-hour lifetime.

The implementation is verified with fake API replies. A live video has not been generated as part of this change.

[HappyWan API reference](https://help.aliyun.com/zh/model-studio/happywan-video-generation-api-reference) and [published model prices](https://help.aliyun.com/zh/model-studio/happywan).
