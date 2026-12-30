import { expect, it } from 'vitest';
import { done, entry, lesson, recognitions, setup } from './learning-support';

it('updates knowledge without changing accuracy and consults it before explaining', async () => {
  const { db, provider, app, post } = await setup(['{"items":[{"i":0,"hint_zh":"先看十格框？"}]}']);
  expect((await post('/api/knowledge', { ...entry, state: 'review' })).statusCode).toBe(200);
  await post('/api/knowledge', entry);
  await post('/api/knowledge', { ...entry, subject: 'english', topic: 'polite', note: 'another subject' });
  expect((await app.inject('/api/knowledge')).json().entries).toHaveLength(2);
  expect((await post('/api/knowledge', { ...entry, topic: ' ' })).statusCode).toBe(400);
  expect((await post('/api/knowledge', { ...entry, state: 'unknown', suggested: true })).json().state).toBe('learned');
  await post('/api/explain', { subject: 'math', worksheetId: 'x', items: [{ question: '8+4', student: '10', correct: '12' }] });
  expect(provider.calls.at(-1)!.prompt).toContain(entry.note); // the explanation follows the note pick (F08)
  expect(provider.calls.every((c) => !c.prompt.includes('another subject'))).toBe(true);
  expect(db.prepare('SELECT count(*) AS n FROM attempts').get()).toMatchObject({ n: 0 });
  await done(app, db);
});

it('reads once, keeps printed choices without saving until review', async () => {
  const { post, provider, db, app } = await setup([JSON.stringify(lesson)]);
  const result = await post('/api/read', { image: 'photo', focus: '第1题' });
  expect(result.statusCode).toBe(200);
  const { subject, meaning: _meaning, ...question } = lesson; // a flat one-question reply is question 1 (D66)
  expect(result.json()).toMatchObject({ subject, questions: [{ n: 1, ...question }] });
  expect(result.json().questions[0]).not.toHaveProperty('answer');
  expect(provider.calls).toHaveLength(1);
  const { id } = result.json();
  expect(db.prepare('SELECT student FROM attempts').all()).toEqual([]);
  const review = await post('/api/read/review', { id, n: 1 });
  expect(review.json()).toMatchObject({ saved: true, mistake: { question: lesson.sentence } });
  await done(app, db);
});

it('retries a truncated matching lesson before showing it', async () => {
  const { post, app, db, provider } = await setup([JSON.stringify({ ...lesson, options: [], prompt: '你觉得它大概是' }), JSON.stringify(lesson)]);
  const result = (await post('/api/read', { image: 'photo' })).json();
  expect(result.questions[0].options).toEqual(lesson.options);
  expect(provider.calls).toHaveLength(2);
  await done(app, db);
});

it('reading.receipt.source: a review that records nothing is an explicit retryable failure, never saved: true', { meta: { guards: ['R184.1'] } }, async () => {
  const { post, db, app } = await setup([JSON.stringify(lesson)]);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  const first = await post('/api/read/review', { id, n: 1 });
  expect(first.json()).toMatchObject({ saved: true, id, mistake: { status: 'review', n: 1, question: lesson.sentence } });
  db.exec('INSERT INTO deleted_attempts(id) SELECT id FROM attempts'); // the session attempt is gone: nothing can be recorded
  const lost = await post('/api/read/review', { id, n: 1 });
  expect(lost.statusCode).toBe(409);
  expect(lost.json()).toEqual({ saved: false, code: 'not_recorded', retryable: true });
  await done(app, db);
});

it('accepts an English lesson without keywords and rejects an unreadable page', async () => {
  const { post, app, db } = await setup([JSON.stringify({ ...lesson, keywords: [] }), '{"unreadable":true}']);
  expect((await post('/api/read', { image: 'photo' })).statusCode).toBe(200);
  expect((await post('/api/read', { image: 'photo' })).statusCode).toBe(502);
  await done(app, db);
});

it('F4 (R61): the knowledge boxes on the page come back as points, are asked for in the prompt, and are optional', { meta: { guards: ['R61.1'] } }, async () => {
  const points = [{ text: '知识点总结 Where are you from? → I am from + 国家', explain: '别人问你从哪里来，就用 I am from 加国家来回答。' }];
  const { post, provider, app, db } = await setup([JSON.stringify({ ...lesson, points }), JSON.stringify(lesson)]);
  const read = await post('/api/read', { image: 'photo', focus: '' });
  expect(read.json()).toMatchObject({ points });
  expect(provider.calls[0].prompt).toMatch(/知识点总结[^\n]*解题方法提示[^\n]*points/);
  expect((await post('/api/read', { image: 'photo', focus: '' })).json()).toMatchObject({ points: [] });
  await done(app, db);
});

it('figure.attach: review accepts an explicit missing marker and records the known visual question as missing', { meta: { guards: ['R186.5'] } }, async () => {
  const { post, db, app } = await setup([JSON.stringify(lesson)], { FIGURES_ENABLED: '1' });
  const a = (await post('/api/read', { image: 'photo' })).json().id as string;
  expect((await post('/api/read/review', { id: a, n: 1, figure: { missing: true } })).statusCode).toBe(200);
  expect(db.prepare('SELECT missing, figure_id FROM attempt_figures').all()).toEqual([{ missing: 1, figure_id: null }]);
  const bad = await post('/api/read/review', { id: a, n: 1, figure: { missing: false } });
  expect(bad.statusCode).toBe(400);
  await done(app, db);
});

it('T107 review #5: each recognition has its own lesson id, but the same photo bytes give the same source identity and another photo another', { meta: { guards: ['R190.3'] } }, async () => {
  const { a, b, c, page } = await recognitions();
  expect(page.features).toEqual({ figures: true });
  expect(page).not.toHaveProperty('source');
  expect(a.id).not.toBe(b.id);
  expect(a.source).toMatch(/^[0-9a-f]{64}$/);
  expect(b.source).toBe(a.source);
  expect(c.source).not.toBe(a.source);
});
