// FIGURES_ENABLED off: the voice homework hand-over stages no crop, even if a sheet somehow carries a figure region.
import { describe, expect, it, vi } from 'vitest';

const graded = {
  worksheetId: 'w1', subject: 'math', title: 't', model: 'm', skipped: [],
  items: [{ occ: 0, n: 1, question: 'A', student_answer: '2', correct_answer: '2', is_correct: true, figure: { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] } }],
};
const staged: unknown[] = [];
vi.mock('../api', () => ({
  gradePhoto: async () => graded, getSettings: async () => ({ features: { figures: false } }),
  stageFigure: async (b: unknown) => { staged.push(b); return { ref: 'fig_x' }; },
}));
vi.mock('../photo', () => ({ shrinkPhoto: async () => ({ base64: 'AAAA', mime: 'image/jpeg' }), cropRegion: async () => ({ mime: 'image/png', base64: 'AAAA', dataUrl: '' }), wholePhotoCrop: async () => ({}) }));

describe('FIGURES_ENABLED off: voice homework', () => {
  it('FIGURES_ENABLED off: gradeForTool makes no staging request and hands over the sheet', async () => {
    const { gradeForTool } = await import('./ToolPanels');
    const reply = await gradeForTool(new File([''], 'p.jpg'));
    expect(reply.ok).toBe(true);
    expect(staged).toEqual([]);
  });
});
