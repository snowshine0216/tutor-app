# Changelog

All notable changes to 喵老师 (family homework tutor). Dates are local (Asia/Shanghai).

## [0.1.0] - 2026-12-10

First version for the family: a web app on the Mac and on the iPad (Safari over Tailscale HTTPS).

### Added
- **检查作业 (Check):** photograph a worksheet (camera or photo library); the reading is confirmed before any mark;
  every arithmetic and >/</= answer is re-checked by the calculator; explanations and hints per mistake; blank
  answers shown as "not written yet" with the solution.
- **练一练 (Practice):** six questions from easy to hard for a skill or a recent mistake, checked instantly, with a
  printable A4 sheet (tip box, answer key on page 2).
- **聊一聊 (Talk):** real-time voice chat with the cat tutor (Doubao realtime voice), interruptible, with captions.
  The tutor can check homework by voice (photo → marked sheet on screen → spoken explanation), make practice and
  read the learner summary; it confirms her reading before saying an answer is wrong.
- **学习情况 (Dashboard):** attempts per skill, recent mistakes, what to review first.
- **家长 (Parent):** Settings (model and effort per slot, voice and speed, names, grading cache), Costs (¥ and $ per
  call, by model / purpose / day, budget warning off by default), Lab (both models side by side on one photo, with
  ground truth and accuracy), 调用记录 (every model call's prompt, photo, reply, tokens and cost).
- Read-aloud of the cat's lines with the Doubao voice.
- iPad access over `tailscale serve` (README, "Use on the iPad").

### Security
- API keys live only in the backend's `.env`; a missing key turns off only that provider and names the variable.
- The server listens on 127.0.0.1 and refuses any request whose Host or Origin is not this Mac or the tailnet.
- The child's photos, handwriting and the database stay in the git-ignored `backend/data/`.

### Fixed (found in the iPad run and the release review)
- iPad could not pick a photo from the library; 聊一聊 had no photo button until the tutor asked.
- Voice sessions could be left open (and billed) after a slow start or an error; a hidden page now ends the chat.
- Some model formulas the calculator could not evaluate kept the model's verdict; now they ask a grown-up ("?").
- Qwen 3.8 Flash costs are logged in CNY (¥0.8 in / ¥0.1 cached / ¥2.7 out per 1M tokens).

### Known
- Grading takes 20–35 s on real photos (target < 20 s).
- English lessons, interrupting and voice / speed changes were checked by the parent only (not visible in logs).
