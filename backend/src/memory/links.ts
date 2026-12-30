import type { FigureFeature } from '../figures/feature';
import type { Entry } from '@tutor/shared';
import { listAttempts, listAttemptsWithSaved, type Attempt } from './attempts';
import { latestHomework } from './summary';
import { listKnowledge } from './knowledge';
import type { Db } from '../store/db';

type Answer = Pick<Attempt, 'id' | 'subject' | 'question' | 'skill'>;
type Decision = { attemptId: string; knowledgeId: number; linked: number };
export const clean = (s: string) => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');

export const setLink = (db: Db, attemptId: string, knowledgeId: number, linked: boolean) =>
  db.prepare(`INSERT OR REPLACE INTO knowledge_links(attemptId,knowledgeId,linked)
    SELECT a.id, d.id, ? FROM attempts a JOIN knowledge_details d ON d.subject=a.subject
    WHERE a.id=? AND d.id=? AND NOT EXISTS(SELECT 1 FROM deleted_attempts WHERE id=a.id)`).run(Number(linked), attemptId, knowledgeId).changes === 1;

// Explicit yes/no survives a reload or title change. Only exact same-subject matches count automatically.
const matcher = (db: Db) => {
  const normalized = new Map<number, string>();
  const decisions = db.prepare('SELECT * FROM knowledge_links').all() as Decision[];
  const overrides = new Map(decisions.map(d => [d.attemptId + ':' + d.knowledgeId, Boolean(d.linked)]));
  return (a: Answer, k: Entry) => {
    if (a.subject !== k.subject) return false;
    const chosen = overrides.get(a.id + ':' + k.id);
    if (chosen !== undefined) return chosen;
    const topic = normalized.get(k.id) ?? clean(k.topic);
    normalized.set(k.id, topic);
    if (topic === clean(a.skill) || topic === clean(a.question)) return true;
    const skill = clean(a.skill);
    if ((topic.length >= 2 && clean(a.question).includes(topic)) || (skill.length >= 2 && topic.includes(skill))) return 'suggest';
    return false;
  };
};

export const topicLookup = (db: Db) => {
  const entries = listKnowledge(db);
  const match = matcher(db);
  return (row: Answer) => entries.filter(entry => match(row, entry) === true);
};

export const withTopics = (db: Db, rows: Answer[]) => {
  const entries = listKnowledge(db);
  const match = matcher(db);
  return rows.map(row => {
    const groups = Map.groupBy(entries, k => match(row, k));
    return { ...row, links: groups.get(true) ?? [], suggestions: (groups.get('suggest') ?? []).slice(0, 3).map(({ id, topic }) => ({ id, topic })) };
  });
};

export const relatedAnswers = (db: Db, feature: FigureFeature, entries: Entry[]) => {
  const attempts = latestHomework(listAttempts(db, feature));
  const match = matcher(db);
  return entries.map(k => attempts.filter(a => match(a, k) === true));
};

export const forTopic = (db: Db, feature: FigureFeature, id: number) => {
  const entry = listKnowledge(db).find(k => k.id === id);
  return entry ? relatedAnswers(db, feature, [entry])[0] : [];
};

export const forTopicWithSaved = (db: Db, feature: FigureFeature, id: number) => {
  const entry = listKnowledge(db).find(k => k.id === id);
  if (!entry) return [];
  const match = matcher(db);
  return latestHomework(listAttemptsWithSaved(db, feature)).filter(a => match(a, entry) === true);
};

export const linkedMistakes = (db: Db, feature: FigureFeature, entries: Entry[]) =>
  relatedAnswers(db, feature, entries).flatMap((rows, i) => rows.filter(a => !a.right).slice(0, 3)
    .map(({ question, student, correct }) => ({ question, student, correct, knowledgeId: entries[i].id })));

export const withStats = (db: Db, feature: FigureFeature, entries: Entry[]) => {
  const groups = relatedAnswers(db, feature, entries);
  return entries.map((k, i) => {
    const wrong = groups[i].filter(a => !a.right);
    const recent = wrong.slice(0, 3).map(({ id, question, day }) => ({ id, question, day }));
    return { ...k, stats: { total: groups[i].length, wrong: wrong.length, recent } };
  });
};
