import { describe, it, expect } from 'vitest';
import { CALL_KEYS, callFields } from './fields';

describe('callFields (费用 · 调用明细 and 调用记录 filters)', () => {
  it('offers day range, type (用途), model, kind and success', () => {
    const f = callFields({ models: ['qwen3.8-flash'], purposes: ['grade', 'explain'] });
    expect(f.map((x) => x.key)).toEqual(['from', 'to', 'purpose', 'model', 'kind', 'ok']);
    expect(CALL_KEYS).toEqual(['from', 'to', 'purpose', 'model', 'kind', 'ok']);
    const purpose = f.find((x) => x.key === 'purpose');
    expect(purpose?.type === 'select' && purpose.options).toEqual([['grade', '批改作业'], ['explain', '讲解错题']]);
  });
});
