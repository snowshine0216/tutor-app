export type TalkBubble = { who: 'tutor' | 'child'; text: string; label?: string };

const HEAR = '正在听你说';
const THINK = '喵老师在想';

const dropLabel = (list: readonly TalkBubble[], label: string) => list.filter(item => item.label !== label);

export const hearStart = (list: readonly TalkBubble[]): TalkBubble[] =>
  [...dropLabel(list, HEAR), { who: 'child', text: '…', label: HEAR }];

export const hearText = (list: readonly TalkBubble[], text: string): TalkBubble[] =>
  [...dropLabel(list, HEAR), { who: 'child', text }];

export const hearDrop = (list: readonly TalkBubble[]) => dropLabel(list, HEAR);

export const thinkOn = (list: readonly TalkBubble[]): TalkBubble[] =>
  [...dropLabel(list, THINK), { who: 'tutor', text: '…', label: THINK }];

export const thinkOff = (list: readonly TalkBubble[]) => dropLabel(list, THINK);

const lastTutor = (list: readonly TalkBubble[]) => [...list].reverse().find(item => item.who === 'tutor' && !item.label);

export const tutorSaid = (list: readonly TalkBubble[], text: string): TalkBubble[] => {
  const clean = thinkOff(list);
  if (!text || lastTutor(clean)?.text === text) return clean;
  return [...clean, { who: 'tutor', text }];
};

export const childSaid = (list: readonly TalkBubble[], text: string): TalkBubble[] => {
  const clean = hearDrop(list);
  const last = [...clean].reverse().find(item => item.who === 'child');
  if (!text || last?.text === text) return clean;
  return [...clean, { who: 'child', text }];
};

export const saidByChild = (event: { type: string; text?: string; part?: string }) => {
  if (event.type === 'child') return event.text ?? '';
  if (event.type === 'tap') return event.part ?? '';
  if (event.type === 'dont_understand') return '我不懂';
  return '';
};
