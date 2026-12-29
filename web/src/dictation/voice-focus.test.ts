import { describe, expect, it, vi } from 'vitest';
import { applyVoiceFocus, canMoveVoiceFocus, type VoiceFocusRefs } from './voice-focus';

const makeRefs = () => {
  const mk = (name: string) => ({ name, focus: vi.fn() });
  const edit = mk('edit');
  const waiting = mk('waiting');
  const again = mk('again');
  const stop = mk('stop');
  const cancel = mk('cancel');
  const trigger = mk('trigger');
  const copy = mk('copy');
  const inside = new Set<unknown>([edit, waiting, again, stop, cancel, trigger, copy]);
  const root = { contains: (el: unknown) => inside.has(el) };
  const refs = {
    root: { current: root }, trigger: { current: trigger }, cancel: { current: cancel },
    stop: { current: stop }, waiting: { current: waiting }, edit: { current: edit },
    copy: { current: copy }, again: { current: again },
  } as unknown as VoiceFocusRefs;
  return { refs, root, edit, waiting, again, stop, cancel, trigger, copy };
};

describe('useVoiceFocus focus stealing guard', () => {
  it('never steals focus when another field or button outside the voice panel has it', () => {
    const { refs, edit, waiting, again } = makeRefs();
    const diaryInput = { name: 'diary-textarea' } as unknown as Element;
    const otherBtn = { name: 'day-arrow' } as unknown as Element;
    const body = { name: 'body' } as unknown as HTMLElement;
    const docDiary = { activeElement: diaryInput, body };
    const docBtn = { activeElement: otherBtn, body };

    expect(canMoveVoiceFocus(refs.root.current, docDiary)).toBe(false);
    expect(applyVoiceFocus('waiting', 'result', false, false, refs, docDiary)).toBe(false);
    expect(applyVoiceFocus('listening', 'waiting', false, false, refs, docDiary)).toBe(false);
    expect(applyVoiceFocus('waiting', 'error', false, false, refs, docDiary)).toBe(false);
    expect(applyVoiceFocus('waiting', 'result', false, false, refs, docBtn)).toBe(false);
    expect(edit.focus).not.toHaveBeenCalled();
    expect(waiting.focus).not.toHaveBeenCalled();
    expect(again.focus).not.toHaveBeenCalled();
  });

  it('moves focus when it is inside this voice panel or on document.body', () => {
    const { refs, edit, waiting, again, stop } = makeRefs();
    const body = { name: 'body' } as unknown as HTMLElement;
    const html = { name: 'html' } as unknown as HTMLElement;

    expect(applyVoiceFocus('listening', 'waiting', false, false, refs, { activeElement: stop as unknown as Element, body, documentElement: html })).toBe(true);
    expect(waiting.focus).toHaveBeenCalledTimes(1);

    expect(applyVoiceFocus('waiting', 'result', false, false, refs, { activeElement: body, body, documentElement: html })).toBe(true);
    expect(edit.focus).toHaveBeenCalledTimes(1);

    expect(applyVoiceFocus('waiting', 'error', false, false, refs, { activeElement: html, body, documentElement: html })).toBe(true);
    expect(again.focus).toHaveBeenCalledTimes(1);

    expect(applyVoiceFocus('waiting', 'result', false, false, refs, { activeElement: null, body, documentElement: html })).toBe(true);
    expect(edit.focus).toHaveBeenCalledTimes(2);
  });
});
