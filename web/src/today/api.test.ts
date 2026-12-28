import { afterEach, expect, it, vi } from 'vitest';
import { putDay } from './api';
import { day, task } from './fixtures.test-helper';

afterEach(() => { vi.unstubAllGlobals(); });

it('puts the changed fields with keepalive so leaving the page can deliver the request', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(task));
  vi.stubGlobal('fetch', fetch);
  await expect(putDay(task.id, day, { note: '记下来' })).resolves.toEqual(task);
  expect(fetch).toHaveBeenCalledWith('/api/tasks/one/days/2026-12-28', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: '{"note":"记下来"}',
    keepalive: true,
  });
});
