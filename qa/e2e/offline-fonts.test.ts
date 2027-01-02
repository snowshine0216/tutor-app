import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bootFakeServer, stripExternalFonts } from './server';

const SAMPLE_HTML = [
  '<!doctype html><html><head>',
  '  <meta name="viewport" content="width=device-width,initial-scale=1" />',
  '  <title>喵老师作业辅导</title>',
  '  <link rel="preconnect" href="https://fonts.googleapis.com" />',
  '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
  '  <link href="https://fonts.googleapis.com/css2?family=ZCOOL+KuaiLe&display=swap" rel="stylesheet" />',
  '  <script type="module" crossorigin src="/assets/app.js"></script>',
  '  <link rel="stylesheet" crossorigin href="/assets/index.css">',
  '</head><body><div id="root"></div></body></html>',
].join('\n');

const makeFakeDist = () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-fake-dist-'));
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), SAMPLE_HTML);
  writeFileSync(join(dir, 'assets', 'app.js'), 'console.log("ok");\n');
  return dir;
};

describe('offline E2E Google Fonts stripping', () => {
  it('removes Google Fonts preconnect and stylesheet links while preserving other head tags', () => {
    const out = stripExternalFonts(SAMPLE_HTML);
    expect(out).not.toContain('fonts.googleapis.com');
    expect(out).not.toContain('fonts.gstatic.com');
    expect(out).toContain('<meta name="viewport" content="width=device-width,initial-scale=1" />');
    expect(out).toContain('<title>喵老师作业辅导</title>');
    expect(out).toContain('<script type="module" crossorigin src="/assets/app.js"></script>');
    expect(out).toContain('<link rel="stylesheet" crossorigin href="/assets/index.css">');
  });

  it('serves stripped / and symlinked /assets/app.js from bootFakeServer without prebuilt web/dist', async () => {
    const fakeDist = makeFakeDist();
    const s = await bootFakeServer({ env: {}, webSourceDir: fakeDist });
    try {
      const html = await s.app.inject({ method: 'GET', url: '/', headers: { host: '127.0.0.1:8788' } });
      expect(html.statusCode).toBe(200);
      expect(html.body).toContain('<title>喵老师作业辅导</title>');
      expect(html.body).not.toContain('fonts.googleapis.com');
      expect(html.body).not.toContain('fonts.gstatic.com');
      const asset = await s.app.inject({ method: 'GET', url: '/assets/app.js', headers: { host: '127.0.0.1:8788' } });
      expect(asset.statusCode).toBe(200);
      expect(asset.body).toContain('console.log("ok")');
    } finally {
      await s.close();
      rmSync(fakeDist, { recursive: true, force: true });
    }
  });
});
