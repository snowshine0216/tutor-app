import { SILENCE_PROMPT_MS } from '@tutor/shared';

export const silenceClock = (send: () => void, now = () => performance.now()) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 0, start = 0;
  const visible = (on: boolean) => {
    if (!on && timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      remaining = Math.max(0, remaining - (now() - start));
    }
    if (on && remaining > 0 && timer === undefined) { start = now();
      timer = setTimeout(() => { timer = undefined; remaining = 0; send(); }, remaining);
    }
  };
  const cancel = () => { clearTimeout(timer); timer = undefined; remaining = 0; };
  return {
    cancel, visible,
    arm: (on: boolean) => { cancel(); remaining = SILENCE_PROMPT_MS; visible(on); },
  };
};
