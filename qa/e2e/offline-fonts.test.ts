import { describe, expect, it } from 'vitest';
import { bootFakeServer, stripExternalFonts } from './server';

const SAMPLE_HTML = [
  '<!doctype html><html><head>',
  '  <meta name="viewport" content="width=device-width,initial-scale=1" />',
  '  <title>喵老师作业辅导</title>',
  '  <link rel="preconnect" href="https://fonts.googleapis.com" />',
  '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
  '  <link href="https://fonts.googleapis.com/css2?family=ZCOOL+KuaiLe&display=swap" rel="stylesheet" />',
  '  <script type="module" crossorigin src="/assets/index.js"></script>',
  '  <link rel="stylesheet" crossorigin href="/assets/index.css">',
  '</head><body><div id="root"></div></body></html>',
].join('\n');

describe('offline E2E Google Fonts stripping', () => {
  it('removes Google Fonts preconnect and stylesheet links while preserving other head tags', () => {
    const out = stripExternalFonts(SAMPLE_HTML);
    expect(out).not.toContain('fonts.googleapis.com');
    expect(out).not.toContain('fonts.gstatic.com');
    expect(out).toContain('<meta name="viewport" content="width=device-width,initial-scale=1" />');
    expect(out).toContain('<title>喵老师作业辅导</title>');
    expect(out).toContain('<script type="module" crossorigin src="/assets/index.js"></script>');
    expect(out).toContain('<link rel="stylesheet" crossorigin href="/assets/index.css">');
  });

  it('serves / from bootFakeServer without external Google Fonts links', async () => {
    const s = await bootFakeServer({ env: {} });
    try {
      const res = await s.app.inject({ method: 'GET', url: '/', headers: { host: '127.0.0.1:8788' } });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('<title>喵老师作业辅导</title>');
      expect(res.body).not.toContain('fonts.googleapis.com');
      expect(res.body).not.toContain('fonts.gstatic.com');
      expect(res.body).toContain('/assets/');
    } finally { await s.close(); }
  });
});
