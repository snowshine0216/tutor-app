// The two notes of the J1 explanation-note journey (F08). The scripted pick names note 1, PICKED; the keyword search
// would choose BY_SEARCH for the sheet's wrong question (qa/src/explain-note-j1.test.ts), so the journey tells them apart.
export const PICKED = { subject: 'math', topic: '画点子图', note: '两堆圆点放在一起，再数一数。', state: 'learned' } as const;
export const BY_SEARCH = { subject: 'math', topic: '凑十法', note: '看大数，分小数，先凑成十。', state: 'learned' } as const;
