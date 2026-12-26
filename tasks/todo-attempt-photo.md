# T127 The worksheet photo in 学习情况

Spec: `docs/SPEC-attempt-photo.md`. Criteria: `tasks/acceptance.yaml` T127. The parent accepted the plan on 2026-12-25.

- [ ] **T127 A row in 答题记录 shows its worksheet photo, and 编辑 can add, change or remove it**
  - Accept: LINK a row saved from 检查, voice homework or 拍照读题 has its page photo without a tap, and older rows get it at the next start while the file exists (unit); KEEP automatic linking never replaces a picture the parent chose or removed, and 清除调用记录 removes no linked picture (unit); DELETE a shared file goes with its last visible row, and is then no longer served (unit); READ a read writes nothing, and only a file used by an active row is served (unit); UPLOAD a file that is no valid JPEG within the limits is refused and changes nothing (unit); SAFE a failed link never fails a save or the start (unit); PAGE the thumbnail, the enlarged view, the failed state with 重试 and 配图 in 编辑 work at 1280 and 390 px (ui); H1 the parent accepted the plan, with seeing it on real rows as the open task below (human).
- [x] Server: table, link, routes, clean-up, indexes, reworded carry-over, post-COMMIT error safety
- [x] Page: thumbnail, enlarged view, 编辑 (skips PATCH when text unchanged)
- [x] Journey, feature files, feature map
- [ ] Review, full verify, independent grade, PR
- [ ] After the merge: the parent opens the two ①②③④ rows of 2026-12-24 and sees their sheet
- [ ] After the merge: the parent runs the installer again (`docs/SOP-deploy.md` section 8), because a merge does not change the backup command on the server, and checks that the next photo copy contains `photos/`
- [ ] Before `FIGURES_ENABLED` is ever turned on (T108): carry a picture over by figure as well as by words (spec, limits)
- [ ] Later: tell the parent when an open 编辑 belongs to a row that a newer check replaced
- [ ] Later: after a partial restore, copy a missing sheet page back from trace/ when a row names it
- [ ] Later: 8-(3+2) and 8-3+2 count as one question in 学习情况, because question matching drops brackets (older than T127)
- [ ] Later: 答题记录 shows the old text when a picture upload failed after the text was saved and the parent opens 编辑 on another row without closing the first
