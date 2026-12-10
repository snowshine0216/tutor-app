import { describe, it, expect } from 'vitest';
import { TOOL_SPECS } from './specs';

describe('voice tool declarations (session.tools)', () => {
  it('declares the four SPEC tools with JSON-schema object parameters', () => {
    expect(TOOL_SPECS.map((t) => t.name)).toEqual(['check_homework', 'make_practice', 'get_learner_summary', 'record_attempt']);
    TOOL_SPECS.forEach((t) => {
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.parameters).toMatchObject({ type: 'object', properties: expect.any(Object) });
    });
  });
  it('record_attempt needs source, id and answer', () => {
    const rec = TOOL_SPECS.find((t) => t.name === 'record_attempt');
    expect(rec?.parameters.required).toEqual(['source', 'id', 'answer']);
  });
});
