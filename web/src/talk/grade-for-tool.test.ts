// T107 review #4: gradeForTool stages the diagram crops and hands the voice tools a sheet that keeps each item's occurrence id
// but no figure data; the server (figure_occurrences) decides which occurrences were visual.
import { describe, expect, it, vi } from 'vitest';

const graded = {
  features: { figures: true },
  worksheetId: 'w1', subject: 'math', title: 't', model: 'm', skipped: [],
  items: [
    { occ: 0, n: 1, question: 'A', student_answer: '2', correct_answer: '2', is_correct: true, figure: { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] } },
    { occ: 1, n: 2, question: 'B', student_answer: '3', correct_answer: '3', is_correct: true, figure: { kind: 'uncertain' } },
  ],
};
const staged: { scope: string; occ: number }[] = [];
vi.mock('../api', () => ({ gradePhoto: async () => graded, stageFigure: async (b: { scope: string; occ: number }) => { staged.push({ scope: b.scope, occ: b.occ }); return { ref: 'fig_x' }; } }));
vi.mock('../photo', () => ({ shrinkPhoto: async () => ({ base64: 'AAAA', mime: 'image/jpeg' }), cropRegion: async () => ({ mime: 'image/png', base64: 'AAAA', dataUrl: '' }), wholePhotoCrop: async () => ({}) }));

describe('T107 review #4: what the browser gives the voice tools', () => {
  it('T107 review #4: the sheet keeps occurrence ids and no figure or visual marker; only the diagram is staged, the uncertain one never uploads', { meta: { guards: ['R195.2'] } }, async () => {
    const { gradeForTool } = await import('./ToolPanels');
    const reply = await gradeForTool(new File([''], 'p.jpg'));
    expect(reply.ok).toBe(true);
    const text = JSON.stringify(reply);
    for (const secret of ['figure', 'visual', 'regions', 'uncertain', 'fig_x']) expect(text).not.toContain(secret);
    expect((reply as { sheet: { items: { occ: number }[] } }).sheet.items.map((i) => i.occ)).toEqual([0, 1]);
    expect(staged).toEqual([{ scope: 'w1', occ: 0 }]);
  });
});
