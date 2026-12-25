// Shared AudioContext lifecycle for iPad Safari: resumes on 'suspended' or 'interrupted' and on every pointerdown.
type EventTargetLike = { addEventListener: (type: string, listener: () => void, options?: AddEventListenerOptions) => void };

const needsResume = (state: string): boolean => state !== 'running' && state !== 'closed';

export const createAudioLifecycle = (o: { create: () => AudioContext | null }) => {
  let ctx: AudioContext | null = null;
  const ensure = (): AudioContext | null => {
    if (!ctx || ctx.state === 'closed') ctx = o.create();
    return ctx;
  };
  const prepare = () => {
    const current = ensure();
    if (current && needsResume(current.state)) void current.resume().catch(() => undefined);
  };
  const bindPointerDown = (target: EventTargetLike) => {
    target.addEventListener('pointerdown', prepare, { capture: true });
  };
  return { ensure, prepare, bindPointerDown };
};
