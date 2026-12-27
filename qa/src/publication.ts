import { tasksIn } from './merge';

export const requirePublications = (input: string, head: string, messages: string[], review = true) => {
  const updates = input.split('\n').filter(Boolean);
  if (!updates.length) return [];
  for (const row of updates) {
    const [, sha, target] = row.split(' ');
    if (!target || sha !== head) throw new Error('only the checked-out candidate tip can be published');
    if (/^refs\/heads\/(main|master|m2021)$/.test(target)) throw new Error('protected branch requires owner review');
  }
  const tasks = tasksIn(messages);
  if (review && !tasks.length) throw new Error('no registered task in outgoing commits');
  return review ? tasks : [];
};
