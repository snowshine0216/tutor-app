import { describe, expect, it } from 'vitest';
import { GRADE_1, type GradePack } from '@tutor/shared';
import { summarize } from '../memory/summary';
import { fakeVoice } from './fake-provider';
import { startRelay } from './relay';

const browser = () => ({
  sendJson: () => undefined,
  sendBinary: () => undefined,
  close: () => undefined,
});

const settings = { tutorName: '喵老师', childName: '小雨', voice: 'v1', speed: -10 };

describe('relay voice tool grade pack wiring', () => {
  it('passes gradePack to toolSpecsFor when declaring relay voice tools', { meta: { guards: ['R364.18'] } }, async () => {
    const f = fakeVoice();
    const gradePack: GradePack = { ...GRADE_1, id: 'g-test', practiceSkillExamples: ['测试例子甲', '测试例子乙'] };
    const tools = {
      practice: async () => { throw new Error('unused'); },
      learner: () => summarize([], new Date()),
      save: () => undefined,
      gradePack,
    };
    const r = await startRelay({ socket: browser(), provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools });
    await r.onClose();
    const practice = f.opened[0].tools?.find((t) => t.name === 'make_practice');
    const skill = (practice?.parameters as { properties?: { skill?: { description?: string } } })?.properties?.skill?.description ?? '';
    expect(skill).toContain('测试例子甲');
    expect(skill).toContain('测试例子乙');
    expect(skill).not.toContain('移多补少');
  });
});
