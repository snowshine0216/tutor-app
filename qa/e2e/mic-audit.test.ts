import { describe, expect, it } from 'vitest';
import { auditHandoff, auditOneAtATime, type Log } from './mic-audit';

const FROM = { tracks: 0, playbacks: 0 };
const log = (tracks: Log['tracks'], playbacks: Log['playbacks']): Log => ({ tracks, playbacks });

describe('T107 review N13: the mic audit covers every page playback of a step', () => {
  it('fails the reviewer counterexample: a track born between two playbacks stays live through the second', { meta: { guards: ['R208.1'] } }, () => {
    const l = log([{ born: 15, ended: null }], [{ start: 10, end: 14 }, { start: 20, end: 25 }]);
    expect(auditHandoff(l, FROM, 1).join('\n')).toMatch(/live during page playback 2/);
  });

  it('passes the valid control: the only mic opens after the last playback ends', () => {
    const l = log([{ born: 26, ended: null }], [{ start: 10, end: 14 }, { start: 20, end: 25 }]);
    expect(auditHandoff(l, FROM, 1)).toEqual([]);
  });

  it('fails a mic that opens before the narration ends, and a playback that never ended', { meta: { guards: ['R208.2'] } }, () => {
    const early = log([{ born: 22, ended: null }], [{ start: 20, end: 25 }]);
    expect(auditHandoff(early, FROM, 1).join('\n')).toMatch(/live during page playback 1/);
    const open = log([{ born: 30, ended: null }], [{ start: 20, end: null }]);
    expect(auditHandoff(open, FROM, 1).join('\n')).toMatch(/playback 1 never completed or was cancelled/);
  });

  it('fails when nothing was read aloud, or the number of mic generations is wrong', () => {
    expect(auditHandoff(log([{ born: 5, ended: null }], []), FROM, 1).join('\n')).toMatch(/read the question aloud/);
    expect(auditHandoff(log([], [{ start: 1, end: 2 }]), FROM, 1).join('\n')).toMatch(/mic generations opened in this step: 0, expected 1/);
  });

  it('passes a retired older track and a replacement that opens after the last playback, and only steps since the mark count', { meta: { guards: ['R208.3'] } }, () => {
    const l = log([{ born: 1, ended: 9 }, { born: 30, ended: null }], [{ start: 2, end: 3 }, { start: 10, end: 12 }, { start: 20, end: 25 }]);
    expect(auditHandoff(l, { tracks: 1, playbacks: 1 }, 1)).toEqual([]);
    expect(auditHandoff(l, { tracks: 0, playbacks: 1 }, 2)).toEqual([]);
  });

  it('flags an older track that is still live during a playback of the step', () => {
    const l = log([{ born: 1, ended: 11 }, { born: 30, ended: null }], [{ start: 10, end: 12 }]);
    expect(auditHandoff(l, { tracks: 1, playbacks: 0 }, 1).join('\n')).toMatch(/live during page playback 1/);
  });

  it('one mic at a time: overlapping tracks and the live count are reported', { meta: { guards: ['R208.4'] } }, () => {
    expect(auditOneAtATime([{ born: 1, ended: 5 }, { born: 5, ended: null }], 1)).toEqual([]);
    expect(auditOneAtATime([{ born: 1, ended: 6 }, { born: 5, ended: null }], 1).join('\n')).toMatch(/two mic tracks were live at once/);
    expect(auditOneAtATime([{ born: 1, ended: null }, { born: 5, ended: null }], 2).join('\n')).toMatch(/live at once/);
    expect(auditOneAtATime([{ born: 1, ended: null }], 0).join('\n')).toMatch(/1 live mic tracks, expected 0/);
  });
});
