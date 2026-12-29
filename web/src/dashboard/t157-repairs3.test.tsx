import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { KeepProvider } from '../keep';
import { DashboardDraftGuard } from './DashboardDraftGuard';
import { newQuestionId } from './add-question';
import { freshAddKept, hasUnsavedDashboardDraft } from './draft-store';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const withNoRandomUuid = (fn: () => void) => {
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
  try { fn(); }
  finally {
    if (origDesc) Object.defineProperty(globalThis, 'crypto', origDesc);
  }
};

describe('T157 third repair round unit tests', () => {
  it('renders DashboardDraftGuard and creates server-valid ids when crypto.randomUUID is missing', { meta: { guards: ['R394.37'] } }, () => {
    const spy = vi.spyOn(Math, 'random');
    withNoRandomUuid(() => {
      const html = renderToStaticMarkup(<KeepProvider><DashboardDraftGuard /></KeepProvider>);
      expect(html).toBe('');
      expect(hasUnsavedDashboardDraft({})).toBe(false);
      expect(spy).not.toHaveBeenCalled();

      const id = newQuestionId();
      expect(id).toMatch(UUID_RE);
      expect(freshAddKept(true).id).toMatch(UUID_RE);
    });
    spy.mockRestore();
  });
});
