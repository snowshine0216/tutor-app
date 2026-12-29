import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { task } from '../today/fixtures.test-helper';
import { todayLine } from '../today/view';
import { DiarySection } from './DiarySection';
import { createDiaryStore, type DiarySnapshot } from './store';

const makeDiary = (snapshot: Partial<DiarySnapshot>) => {
  const store = createDiaryStore(undefined, '2026-12-28');
  return { store, state: { ...store.snapshot(), ...snapshot } };
};

describe('DiarySection markup and bubble text', () => {
  it('renders today heading, placeholder, maxLength and status', () => {
    const html = renderToStaticMarkup(<DiarySection day="2026-12-28" today="2026-12-28" diary={makeDiary({
      weeks: { '2026-12-28': { load: 'ready' } },
      entries: { '2026-12-28': { text: '今天很好', version: 1, dirty: false, composing: false, status: 'saved', mergedNotice: false } },
    })} />);
    for (const part of ['今天的日记', 'aria-label="日记"', 'placeholder="今天发生了什么？可以打字，也可以用说的。"', 'maxLength="5000"', '已保存']) {
      expect(html).toContain(part);
    }
  });

  it('disables textarea when load fails and does not repeat other-day failed notices', { meta: { guards: ['R392.23'] } }, () => {
    const html = renderToStaticMarkup(<DiarySection day="2026-12-28" today="2026-12-28" diary={makeDiary({
      weeks: { '2026-12-28': { load: 'failed' } },
      entries: { '2026-12-27': { text: '旧', version: 0, dirty: true, composing: false, status: 'failed', mergedNotice: false } },
    })} />);
    expect(html).not.toContain('12月27日的日记还没保存。');
    for (const part of ['日记没有加载出来。', 'disabled=""']) expect(html).toContain(part);
  });

  it('shows merge notice, too_long panel and lifts maxLength above 5000', () => {
    const html = renderToStaticMarkup(<DiarySection day="2026-12-27" today="2026-12-28" diary={makeDiary({
      weeks: { '2026-12-21': { load: 'ready' } },
      entries: { '2026-12-27': { text: '乙'.repeat(5001), version: 2, dirty: true, composing: false, status: 'too_long', mergedNotice: true, tooLongOther: '另一台文字' } },
    })} />);
    for (const part of ['这天的日记', '另一台设备也写了这天的日记，两段都放在这里了。', '两台设备都写了很多，放不下。请删短一点再保存。', '另一台文字']) {
      expect(html).toContain(part);
    }
    expect(html).not.toContain('maxLength="5000"');
  });

  it('invites writing the diary in the bubble only when all tasks are done and today diary is empty', () => {
    const doneTask = { ...task, done: true };
    expect(todayLine([doneTask], true)).toBe('今天的任务都做完啦！来写日记吧。');
    expect(todayLine([doneTask], false)).toBe('今天的任务都做完啦！');
    expect(todayLine([{ ...task, done: false }], true)).toBe('今天有 1 件事，已经做完 0 件。');
  });
});
