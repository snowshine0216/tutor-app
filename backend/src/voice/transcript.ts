// Voice transcript types and per-session child transcript buffer (never stores partials or audio).
export type VoiceTurn = { who: 'child' | 'tutor'; text: string };

const MAX_TEXT = 20_000;

export const makeTurnBuffer = () => {
  let turns: VoiceTurn[] = [];
  return {
    childFinal: (raw: string) => {
      const text = raw.trim().slice(0, MAX_TEXT);
      if (text) turns = [...turns, { who: 'child', text }];
    },
    take: () => { const out = turns; turns = []; return out; },
  };
};
