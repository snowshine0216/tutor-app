import { useEffect, type RefObject } from 'react';
import type { TaskPhoto } from './api';

export type PhotoFocusGoal = { kind: 'ask' | 'cancel' | 'removed'; name: string; index: number };

const findButton = (root: HTMLElement, attr: 'photoAsk' | 'photoCancel', name: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].find((btn) => btn.dataset[attr] === name);

const focusCardToggle = (root: HTMLElement) => {
  root.closest('.today-task')?.querySelector<HTMLButtonElement>('button[aria-expanded]:not(:disabled)')?.focus();
};

const focusAfterRemoval = (root: HTMLElement, goal: PhotoFocusGoal, photos: readonly TaskPhoto[]) => {
  const same = photos.find((p) => p.name === goal.name)?.name;
  const target = same ?? photos[Math.min(goal.index, photos.length - 1)]?.name;
  const btn = target ? findButton(root, 'photoAsk', target) : undefined;
  if (btn) btn.focus(); else focusCardToggle(root);
};

const focusAfterAskOrCancel = (root: HTMLElement, attr: 'photoAsk' | 'photoCancel', name: string) => {
  const btn = findButton(root, attr, name);
  if (btn) btn.focus(); else focusCardToggle(root);
};

export const usePhotoFocus = (
  rootRef: RefObject<HTMLDivElement | null>,
  goalRef: RefObject<PhotoFocusGoal | null>,
  confirming: string | undefined,
  busy: boolean,
  photos: readonly TaskPhoto[],
) => {
  useEffect(() => {
    const goal = goalRef.current; const root = rootRef.current;
    if (!goal || !root) return;
    if (goal.kind === 'ask' || goal.kind === 'cancel') {
      goalRef.current = null;
      focusAfterAskOrCancel(root, goal.kind === 'ask' ? 'photoCancel' : 'photoAsk', goal.name);
      return;
    }
    if (busy) { focusCardToggle(root); return; }
    goalRef.current = null;
    focusAfterRemoval(root, goal, photos);
  }, [busy, confirming, goalRef, photos, rootRef]);
};
