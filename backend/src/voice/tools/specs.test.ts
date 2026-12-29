import { describe, it, expect } from 'vitest';
import { GRADE_1, type GradePack } from '@tutor/shared';
import { TOOL_SPECS, toolSpecsFor } from './specs';

describe('voice tool declarations (session.tools)', () => {
  it('declares the SPEC tools plus show_writing (D30) with JSON-schema object parameters', () => {
    expect(TOOL_SPECS.map((t) => t.name)).toEqual(['check_homework', 'make_practice', 'get_learner_summary', 'record_attempt', 'show_writing', 'read_sheet_text', 'get_method']);
    TOOL_SPECS.forEach((t) => {
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.parameters).toMatchObject({ type: 'object', properties: expect.any(Object) });
    });
  });
  it('record_attempt needs source, id and answer, and is not for questions she asks', () => {
    const rec = TOOL_SPECS.find((t) => t.name === 'record_attempt');
    expect(rec?.parameters.required).toEqual(['source', 'id', 'answer']);
    expect(rec?.description).toMatch(/怎么写[^。]*不要调用/);
  });
  it('B2 (R53): make_video is declared only when 视频小演示 is on', { meta: { guards: ['R53.4'] } }, () => {
    expect(toolSpecsFor({ video: false })).toEqual(TOOL_SPECS);
    const on = toolSpecsFor({ video: true });
    expect(on.map((t) => t.name)).toContain('make_video');
    expect(on.find((t) => t.name === 'make_video')?.parameters.required).toEqual(['topic']);
  });
  it('show_writing needs text and kind', () => {
    expect(TOOL_SPECS.find((t) => t.name === 'show_writing')?.parameters.required).toEqual(['text', 'kind']);
  });
  it('reads make_practice skill examples and practice maths rule from the active grade pack', { meta: { guards: ['R364.13'] } }, () => {
    const pack: GradePack = {
      ...GRADE_1,
      id: 'g-test',
      mathAnswerRule: 'TEST_MATH_ANSWER_RULE',
      practiceSkillExamples: ['测试技能甲', '测试技能乙'],
    };
    const specs = toolSpecsFor({ video: false, gradePack: pack });
    const desc = (specs.find((t) => t.name === 'make_practice')?.parameters.properties as Record<string, { description?: string }>).skill?.description ?? '';
    expect(desc).toContain('测试技能甲');
    expect(desc).toContain('测试技能乙');
    expect(desc).not.toContain('移多补少');
    expect((GRADE_1 as GradePack).mathAnswerRule).toBe('Maths answers are whole numbers, or >, < or = for comparisons.');
  });
});

it('F7 (R58): check_homework is not called when her words are an option of the open question', { meta: { guards: ['R58.6'] } }, () => {
  const d = TOOL_SPECS.find((t) => t.name === 'check_homework')?.description ?? '';
  expect(d).toMatch(/选项[^。]*不要调用[^。]*record_attempt/);
});
