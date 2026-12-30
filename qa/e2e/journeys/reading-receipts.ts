import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { attempts } from './reading-actions';

// reading.receipt.source: exact text, and the absence of the opposite label, beside the 记为待复习题 control.
export const LABEL = { manual: '已手动加入学习情况', auto: '已自动加入学习情况' } as const;
export type Receipt = keyof typeof LABEL | 'none';

const image = (name: string) => fileURLToPath(new URL(`../../evals/grading/synthetic/${name}`, import.meta.url));

export const openQuestion = async (page: Page, name: string, focus = ''): Promise<string> => {
  await page.goto('/read');
  if (focus) await page.getByLabel('想看哪一题？').fill(focus);
  const done = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/read');
  await page.locator('input[type=file]:not([capture])').setInputFiles(image(name));
  await done;
  const firstRow = page.getByRole('region', { name: '题目列表' }).locator('button.q-row').first();
  await expect(page.locator('.read-along')).toBeVisible();
  if (await firstRow.isVisible()) await firstRow.click();
  const card = page.locator('.question-card .original');
  await expect(card).toBeVisible();
  return (await card.textContent()) ?? '';
};

export const expectReceipt = async (page: Page, kind: Receipt) => {
  const shown = page.locator('.study-later .receipt .ok');
  if (kind === 'none') await expect(shown).toHaveCount(0);
  else await expect(shown).toHaveText(LABEL[kind]);
  const other = kind === 'manual' ? LABEL.auto : kind === 'auto' ? LABEL.manual : null;
  if (other) await expect(page.locator('.read-along')).not.toContainText(other);
  await expect(page.getByText(/已(?:手动|自动)加入学习情况/)).toHaveCount(kind === 'none' ? 0 : 1); // one announcement only
  await expect(page.locator('.study-later .receipt')).toHaveAttribute('role', 'status');
};

export const askText = async (page: Page, text: string) => {
  const input = page.getByLabel('继续提问');
  await input.fill(text);
  await input.press('Enter');
  await expect(input).toHaveValue('');
};

export const rowsFor = async (page: Page, question: string) => (await attempts(page)).filter(a => a.question === question);

// One attempt, no extra failure increment, and nothing written as vocabulary.
export const expectSingleAttempt = async (page: Page, question: string) => {
  const rows = await rowsFor(page, question);
  expect(rows).toHaveLength(1);
  expect(rows[0].failCount ?? 1).toBe(1);
  const { entries } = await (await page.request.get('/api/knowledge')).json();
  expect(entries.some((e: { topic: string }) => e.topic.includes(question))).toBe(false);
};

const isHelpReceipt = (m: string | Buffer): boolean => {
  if (typeof m !== 'string') return false;
  try { const f = JSON.parse(m) as { type?: string; status?: string }; return f.type === 'mistakeSaved' && f.status === 'help'; } catch { return false; }
};

// Counts the help receipts the page's own socket dispatched (a listener added when the socket is made runs in the same
// dispatch as the app's handler), so "processed" is observed in the browser, not assumed.
const COUNT_RECEIPTS = `(() => {
  const Native = window.WebSocket;
  window.__qaHelpFrames = 0;
  const seen = (data) => {
    if (typeof data === 'string' && data.includes('mistakeSaved') && JSON.parse(data).status === 'help') window.__qaHelpFrames += 1;
  };
  window.WebSocket = class extends Native {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', (e) => seen(e.data));
    }
  };
})();`;

// A help receipt the server really emitted while the parent was saving by hand: the page's voice socket is proxied to the
// real server, every frame is forwarded at once except a `mistakeSaved` help receipt, which is captured and held until
// `release()`. Nothing is constructed here: if the server never emits it, `held()` stays 0 and the journey fails.
export const heldHelpReceipts = async (page: Page) => {
  let held: (() => void)[] = [];
  let releasing = false;
  await page.routeWebSocket(/\/ws\/voice/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { if (isHelpReceipt(m) && !releasing) held = [...held, () => ws.send(m)]; else ws.send(m); });
    ws.onClose(() => void server.close());
  });
  // After the route: Playwright's socket mock is installed by routeWebSocket, and this wraps the mock the page really uses,
  // so a frame is counted only when the proxy delivers it (wrapping the native socket under the mock would see it at once).
  await page.addInitScript(COUNT_RECEIPTS);
  return {
    held: () => held.length,
    release: () => { releasing = true; const sends = held; held = []; sends.forEach((send) => send()); },
    processed: (): Promise<number> => page.evaluate('window.__qaHelpFrames'),
  };
};
