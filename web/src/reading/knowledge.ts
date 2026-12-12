import type { Knowledge } from '@tutor/shared';

export const stateLabels = { learned: '已学会', review: '需要复习', unknown: '还不认识' };
export const practiseTopic = ({ id, subject, topic, note }: Knowledge) => ({
  knowledgeId: id, subject, skill: topic.length <= 60 ? topic : subject === 'english' ? '读懂句子' : '读懂题意',
  focus: [topic, note].filter(Boolean).join(' · ').slice(0, 600),
});
