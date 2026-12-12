// A synthetic stroke file for hanzi-writer (two strokes, a box and a cross), served in place of jsDelivr's
// hanzi-writer-data so 怎么写 works offline. The CDN is a production boundary; the app code above it stays real.
import type { Page } from '@playwright/test';

const DATA = {
  strokes: ['M 200 800 L 200 100 L 260 100 L 260 800 Z', 'M 200 800 L 830 800 L 830 740 L 200 740 Z'],
  medians: [[[230, 800], [230, 100]], [[200, 770], [830, 770]]],
  radStrokes: [],
};

export const serveStrokeData = async (page: Page): Promise<void> => {
  await page.route('**/hanzi-writer-data@*/**', (route) => route.fulfill({ json: DATA }));
};
