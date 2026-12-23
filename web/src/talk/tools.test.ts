import { describe, it, expect } from 'vitest';
import { toolsReduce, NO_TOOLS, toolStatus, practiceMark, type ToolEvent, type ToolView } from './tools';

const set = { setId: 's', subject: 'math' as const, skill: '加法', items: [], tip: null, model: 'm' };
const run = (evs: Parameters<typeof toolsReduce>[1][], from: ToolView = NO_TOOLS) => evs.reduce(toolsReduce, from);

describe('Talk page tool view', () => {
  it('check_homework asks for a photo until it is sent; then the tutor is looking until the tool is done', () => {
    const asked = run([{ type: 'tool', name: 'check_homework', callId: 'c1' }]);
    expect(asked.photo).toEqual({ callId: 'c1' });
    expect(toolStatus(asked)).toMatch(/拍一张/);
    const sent = toolsReduce(asked, { type: 'photoSent' });
    expect(sent.photo).toBeNull();
    expect(toolStatus(sent)).toMatch(/在看/);
    expect(toolStatus(toolsReduce(sent, { type: 'toolDone', names: ['check_homework'], callIds: ['c1'] }))).toBe('');
  });
  it('finishing an older check_homework does not hide the photo request of a newer one', () => {
    const v = run([
      { type: 'tool', name: 'check_homework', callId: 'a' },
      { type: 'tool', name: 'check_homework', callId: 'b' },
      { type: 'toolDone', names: ['check_homework'], callIds: ['a'] },
    ]);
    expect(v.photo).toEqual({ callId: 'b' });
  });
  it('B2 (R53): a clip started by make_video is shown with its topic', () => {
    const task = { taskId: 't1', status: 'PENDING', estimateCny: 1.5 };
    expect(run([{ type: 'show', view: 'video', topic: '用积木凑十', task }]).video).toEqual({ topic: '用积木凑十', task });
    expect(NO_TOOLS.video).toBeNull();
  });
  it('shows the marked sheet with readings still to confirm', () => {
    const v = run([{ type: 'show', view: 'sheet', subject: 'math', title: '口算', items: [], pending: [2] }]);
    expect(v.sheet).toEqual({ subject: 'math', title: '口算', items: [], pending: [2] });
  });
  it('shows a practice set and marks each answer: right, hint after a miss, wrong after the second', () => {
    const v = run([
      { type: 'tool', name: 'make_practice', callId: 'p' },
      { type: 'show', view: 'practice', set },
      { type: 'toolDone', names: ['make_practice'], callIds: ['p'] },
      { type: 'show', view: 'practiceMark', id: 1, verdict: { right: true } },
      { type: 'show', view: 'practiceMark', id: 2, verdict: { right: false, hint: 'h' } },
      { type: 'show', view: 'practiceMark', id: 3, verdict: { right: false, correct_answer: '8' } },
      { type: 'show', view: 'practiceMark', id: 4, verdict: { error: 'x' } },
    ]);
    expect(v.practice?.marks).toEqual({ 1: 'right', 2: 'hint', 3: 'wrong' });
    expect(v.busy).toEqual([]);
  });
  it('ending the conversation clears waiting states but keeps the sheet and practice on screen', () => {
    const v = run([{ type: 'tool', name: 'check_homework', callId: 'c1' }, { type: 'show', view: 'practice', set }, { type: 'ended' }]);
    expect(v).toMatchObject({ busy: [], photo: null, practice: { set } });
  });
  it('record_attempt is quick and shows no busy status; unrelated messages change nothing', () => {
    const v = run([{ type: 'tool', name: 'record_attempt', callId: 'r' }, { type: 'botText' }]);
    expect(toolStatus(v)).toBe('');
    expect(practiceMark(undefined)).toBe('');
  });
  it('shows a character or word she asked about (show_writing, D30); a new one replaces it', () => {
    const a = toolsReduce(NO_TOOLS, { type: 'show', view: 'writing', kind: 'hanzi', text: '树' } as ToolEvent);
    expect(a.writing).toEqual({ kind: 'hanzi', text: '树' });
    expect(toolsReduce(a, { type: 'show', view: 'writing', kind: 'word', text: 'apple' } as ToolEvent).writing).toEqual({ kind: 'word', text: 'apple' });
  });
});

describe('F6 (R62): a new photo', () => {
  it('reset clears every panel and the photo request; the new sheet then shows with its boxes', { meta: { guards: ['R62.4'] } }, () => {
    const before = run([{ type: 'tool', name: 'check_homework', callId: 'c1' }, { type: 'show', view: 'practice', set }]);
    const after = run([{ type: 'reset' }, { type: 'show', view: 'sheet', subject: 'english', title: 'My school', notes: ['知识点总结 …'], items: [], pending: [] }], before);
    expect(after.practice).toBeNull();
    expect(after.photo).toBeNull();
    expect(after.sheet).toMatchObject({ title: 'My school', notes: ['知识点总结 …'] });
  });
});
