import { EventEmitter } from 'node:events';
import type { Page } from '@playwright/test';
import { expect, it } from 'vitest';
import { consoleErrors } from './journeys/steps';

it('T57 C12-6: HTTP failures on /api/speak count even when the browser logs no console error', () => {
  const page = new EventEmitter();
  const errors = consoleErrors(page as unknown as Page);
  for (const status of [200, 404, 500]) {
    page.emit('response', { url: () => 'http://localhost/api/speak?text=test', status: () => status });
  }
  expect(errors).toEqual(['HTTP 404 /api/speak', 'HTTP 500 /api/speak']);
});
