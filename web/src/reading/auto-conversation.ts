// The reader owns cancellation. The question and the auto setting must still be current at completion.
// `gate` (listen-gate.ts): while the question's crop is still uploading the start is held and re-checked once it settles. The
// completion is bound to the gate's generation when it is made (the playback begins): an invalidation since then voids it.
export const afterQuestion = <T>(question: T, enabled: boolean,
  current: () => { question: T; enabled: boolean; idle: boolean; start: () => void },
  gate?: { settled: () => boolean; generation: () => number; hold: (fire: () => void) => void }) => {
  if (!enabled) return undefined;
  const generation = gate?.generation();
  const attempt = () => {
    if (gate && gate.generation() !== generation) return;
    const now = current();
    if (now.enabled && now.idle && now.question === question) now.start();
  };
  return () => (gate && !gate.settled() ? gate.hold(attempt) : attempt());
};

// reading.next.listen: a one-use navigation intent. 下一题 arms it for the destination question; the first full Read
// there claims it, so the narration that interrupted a live chat still ends by listening. Any other move, a child turn,
// stop, auto-off or a new photo invalidates it, and a token from an earlier visit never matches the current one.
export type Where = { lesson: string; question: number };
export type NavState = { generation: number; intent: (Where & { generation: number }) | null };
export const NAV_START: NavState = { generation: 0, intent: null };
export const invalidate = (s: NavState): NavState => ({ generation: s.generation + 1, intent: null });
export const arm = (s: NavState, to: Where): NavState => {
  const generation = s.generation + 1;
  return { generation, intent: { ...to, generation } };
};
export const visitToken = (s: NavState, at: Where): string => `${at.lesson}:${at.question}:${s.generation}`;
export const claim = (s: NavState, at: Where): { state: NavState; token?: string } => {
  const i = s.intent;
  const valid = i !== null && i.lesson === at.lesson && i.question === at.question && i.generation === s.generation;
  return { state: { ...s, intent: null }, ...(valid ? { token: visitToken(s, at) } : {}) };
};
// The completion a full Read keeps: the claimed visit always; otherwise only when it did not interrupt a chat (R127).
export const pickCompletion = <F>(interrupted: boolean, claimed: F | undefined, ordinary: F | undefined): F | undefined =>
  claimed ?? (interrupted ? undefined : ordinary);
