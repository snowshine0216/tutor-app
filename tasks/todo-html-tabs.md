# HTML tabs acceptance

- [x] Can a parent add two named files one at a time and open either after reload?
- [x] Do invalid files and duplicate or reserved names leave saved data unchanged?
- [x] Can inline scripts run without access to the parent document?
- [x] Are remote subresources blocked?
- [x] Does replacement preserve the tab name, ID, order and other file?
- [x] Does cancellation preserve the tab while confirmed deletion persists across reload?
- [x] Do the controls fit desktop and 390 px phone widths?
- [x] Does the generated feature map include the J9 workflow?

## Focused acceptance evidence

- The two HTML cases in `backend/src/routes/settings.test.ts` passed against temporary SQLite.
- Chrome passed `J9 named HTML tabs` on the built app. Local trace and screenshots are in `qa/runs/20261230-112355-745043e-e2e/`.
- A separate Chrome check with a commented head tag confirmed that the browser blocked a remote image before network access. Local output is in `qa/runs/html-probe4.log`.
- All three tests in `qa/src/feature-map.test.ts` passed after regeneration.

Publication requires a separate verification run on the committed revision.
