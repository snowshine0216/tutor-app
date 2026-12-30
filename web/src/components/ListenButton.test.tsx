import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListenButton, listenState } from './ListenButton';

describe('listenState (D33)', () => {
  it('this line loading / playing, another line loading, or its text still coming → busy', () => {
    expect(listenState({ key: 'a', state: 'loading' }, 'a')).toBe('loading');
    expect(listenState({ key: 'a', state: 'playing' }, 'a')).toBe('playing');
    expect(listenState({ key: 'b', state: 'loading' }, 'a')).toBe('blocked');
    expect(listenState({ key: 'a', state: 'idle' }, 'a', true)).toBe('loading');
  });
  it('free otherwise — also while another line is already playing (the new line replaces it)', () => {
    expect(listenState({ key: 'b', state: 'playing' }, 'a')).toBe('idle');
    expect(listenState({ key: '', state: 'idle' }, 'a')).toBe('idle');
  });
  it('does not block listen buttons while the talk is preparing its own line', { meta: { guards: ['R404.30'] } }, () => {
    expect(listenState({ key: '', state: 'loading' }, 'read:en:hi')).toBe('idle');
    expect(listenState({ key: '', state: 'playing' }, 'written:0:zh')).toBe('idle');
  });
});

describe('ListenButton', () => {
  const html = (state: Parameters<typeof ListenButton>[0]['state']) =>
    renderToStaticMarkup(<ListenButton state={state} label="听讲解" loading="准备中…" playing="正在讲…" onClick={() => {}} />);
  it('is disabled with a spinner while loading, so a second tap does nothing', () => {
    const h = html('loading');
    expect(h).toContain('disabled');
    expect(h).toContain('aria-busy="true"');
    expect(h).toContain('spinner');
    expect(h).toContain('准备中…');
  });
  it('is disabled while its line plays and while another line loads', () => {
    expect(html('playing')).toContain('disabled');
    expect(html('playing')).toContain('正在讲…');
    expect(html('blocked')).toContain('disabled');
    expect(html('blocked')).toContain('请稍等');
  });
  it('lets a waiting listen button stay still, while the tapped one still spins', { meta: { guards: ['R404.31'] } }, () => {
    expect(html('blocked')).not.toContain('spinner');
    expect(html('loading')).toContain('spinner');
  });
  it('is a normal button when idle', () => {
    const h = html('idle');
    expect(h).not.toContain('disabled');
    expect(h).toContain('听讲解');
  });
});
