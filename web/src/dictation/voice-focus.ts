import { useLayoutEffect, useRef } from 'react';
import type { DictationSnapshot } from './store';

export type VoiceFocusRefs = {
  root: React.RefObject<HTMLDivElement | null>;
  trigger: React.RefObject<HTMLButtonElement | null>;
  cancel: React.RefObject<HTMLButtonElement | null>;
  stop: React.RefObject<HTMLButtonElement | null>;
  waiting: React.RefObject<HTMLDivElement | null>;
  edit: React.RefObject<HTMLTextAreaElement | null>;
  copy: React.RefObject<HTMLButtonElement | null>;
  again: React.RefObject<HTMLButtonElement | null>;
};

const pickTargetEl = (
  prev: DictationSnapshot['phase'], next: DictationSnapshot['phase'],
  inserted: boolean, missing: boolean, refs: VoiceFocusRefs,
): HTMLElement | null => {
  if (next === 'opening') return refs.cancel.current;
  if (next === 'listening') return refs.stop.current;
  if (next === 'waiting') return refs.waiting.current;
  if (next === 'result') return missing ? refs.copy.current : refs.edit.current;
  if (next === 'error') return refs.again.current;
  if (inserted) return refs.root.current?.closest('section, article')?.querySelector('textarea') ?? null;
  if (prev === 'opening' || prev === 'result' || prev === 'error') return refs.trigger.current;
  return null;
};

type FocusDoc = { activeElement?: Element | null; body?: HTMLElement | null; documentElement?: HTMLElement | null };
type FocusRoot = { contains?: (node: Node | null) => boolean } | null;

export const canMoveVoiceFocus = (
  root: FocusRoot,
  doc: FocusDoc | undefined = typeof document === 'undefined' ? undefined : document,
): boolean => {
  if (!doc) return false;
  const active = doc.activeElement;
  if (!active || active === doc.body || active === doc.documentElement) return true;
  return Boolean(root?.contains?.(active));
};

export const applyVoiceFocus = (
  wasPhase: DictationSnapshot['phase'], nextPhase: DictationSnapshot['phase'],
  inserted: boolean, missing: boolean, refs: VoiceFocusRefs,
  doc?: FocusDoc,
): boolean => {
  if (!canMoveVoiceFocus(refs.root.current, doc)) return false;
  const target = pickTargetEl(wasPhase, nextPhase, inserted, missing, refs);
  if (!target) return false;
  target.focus();
  return true;
};

export const useVoiceFocus = (
  mine: boolean, phase: DictationSnapshot['phase'], missing: boolean, recentlyInserted: boolean,
) => {
  const refs: VoiceFocusRefs = {
    root: useRef(null), trigger: useRef(null), cancel: useRef(null), stop: useRef(null),
    waiting: useRef(null), edit: useRef(null), copy: useRef(null), again: useRef(null),
  };
  const prev = useRef<{ phase: DictationSnapshot['phase']; inserted: boolean }>({
    phase: mine ? phase : 'idle', inserted: recentlyInserted,
  });
  useLayoutEffect(() => {
    const activePhase = mine ? phase : 'idle';
    const was = prev.current;
    prev.current = { phase: activePhase, inserted: recentlyInserted };
    if (activePhase === was.phase && recentlyInserted === was.inserted) return;
    if (activePhase !== was.phase || (recentlyInserted && !was.inserted)) {
      applyVoiceFocus(was.phase, activePhase, recentlyInserted, missing, refs);
    }
  });
  return refs;
};
