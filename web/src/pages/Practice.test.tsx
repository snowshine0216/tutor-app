import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@tutor/shared', async (orig) => {
  const actual = await orig<typeof import('@tutor/shared')>();
  const testPack = {
    ...actual.GRADE_1,
    id: 'g-test',
    skills: { math: ['测试数学技能'], chinese: ['测试语文技能'], english: ['Test English Skill'] },
  };
  return {
    ...actual,
    gradePack: (id?: string) => (id === 'g-test' ? testPack : actual.GRADE_1),
  };
});
vi.mock('../tutor', () => ({
  useTutor: () => ({
    lang: 'zh', childName: '', grade: 'g-test',
    say: () => undefined, think: () => undefined,
  }),
}));
vi.mock('../check/LastCheck', () => ({
  useLastCheck: () => ({ last: null, usedId: null, markUsed: () => undefined }),
}));

import { KeepProvider } from '../keep';

describe('Practice skill chips', () => {
  it('takes skill chips from the active grade pack', { meta: { guards: ['R364.34'] } }, async () => {
    const { Practice } = await import('./Practice');
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(KeepProvider, null, createElement(Practice))));
    expect(html).toContain('测试数学技能');
    expect(html).toContain('测试语文技能');
    expect(html).toContain('Test English Skill');
    expect(html).not.toContain('20以内的进位加法');
  });
});
