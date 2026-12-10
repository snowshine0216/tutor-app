// When to start the next reply chunk: straight after what is queued, or just after "now" if playback ran dry.
const LEAD_S = 0.05; // small lead so the first chunk never starts in the past

export const nextSlot = (now: number, queuedUntil: number, duration: number) => {
  const start = queuedUntil > now ? queuedUntil : now + LEAD_S;
  return { start: +start.toFixed(6), end: +(start + duration).toFixed(6) };
};
