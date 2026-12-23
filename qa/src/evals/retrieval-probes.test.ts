// F08: the replay gate's scripted picks. The one case here has one note that the search also finds, so none of the
// changes below shows in it: only the scripted picks can fail the run.
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import * as rank from '../../../backend/src/memory/note-rank';
import * as app from '../../../backend/src/memory/notes';
import { setSchema } from './retrieval';
import { parseRetrievalArgs } from './retrieval-args';
import { longNotePrompt } from './retrieval-jobs';
import { runLive } from './retrieval-live';
import { retrievalReport } from './retrieval-run';

const set = setSchema.parse({
  notes: [{ id: 'M1', subject: 'math', topic: '凑十法', note: '先凑成十' }],
  cases: [{ id: 1, subject: 'math', question: '8 + 5 =', right: ['M1'] }],
});
const dir = mkdtempSync(join(tmpdir(), 'probes-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = (name: string, value: unknown) => { writeFileSync(join(dir, name), JSON.stringify(value)); return join(dir, name); };

const record = async () => {
  const provider = fakeProvider(['{"items":[{"i":0,"notes":[1]}]}']);
  const { records } = await runLive([{ name: 'made-up', set }], parseRetrievalArgs(['retrieval', '--mode', 'live', '--budget', '5', '--repeats', '3']),
    { env: { ALLOW_SPEND: '1' }, envFileText: '', provider: () => provider, log: () => {}, now: () => new Date() });
  file('prompts.json', { 1: createHash('sha256').update(provider.calls[0].prompt).digest('hex'), 'long-note': await longNotePrompt() });
  return { cases: file('cases.json', set), replies: file('replies.json', records) };
};
const recorded = await record(); // fake model, no spend
const gate = () => retrievalReport(recorded.cases, join(dir, 'absent.json'), recorded.replies);

type Chosen = app.ChosenNotes;
type Change = (c: Chosen, searched: Chosen) => Chosen;
const also = (c: Chosen, more: Chosen) => [...c.notes, ...more.notes.filter((n) => !c.notes.some((m) => m.id === n.id))];
const changes: Record<string, Change> = {
  'none discarded': (c, searched) => (c.notes.length ? c : searched),
  'pick ignored': (_c, searched) => searched,
  'extra note added': (c, searched) => ({ ...c, notes: also(c, searched) }),
  'order changed': (c) => ({ ...c, notes: [...c.notes].reverse() }),
  'second note dropped': (c) => ({ ...c, notes: c.notes.slice(0, 1) }),
};
/** Whether the gate passes while every chosen note list goes through `change` on its way out of the app. */
const passesWith = async (change: Change) => {
  const real = app.chooseForItems;
  const spy = vi.spyOn(app, 'chooseForItems').mockImplementation(async (entries, subject, items, pick) =>
    (await real(entries, subject, items, pick)).map((c, k) => change(c, app.chooseNotes(entries, { ...items[k], subject }))));
  try { return (await gate()).passed; } finally { spy.mockRestore(); }
};

it('fails when the app changes a pick in a way the made-up cases cannot show', { meta: { guards: ['R242.8'] } }, async () => {
  expect(await passesWith((c) => c)).toBe(true);
  const names = Object.keys(changes);
  const passed: boolean[] = [];
  for (const name of names) passed.push(await passesWith(changes[name]));
  expect(Object.fromEntries(names.map((name, k) => [name, passed[k]]))).toEqual(Object.fromEntries(names.map((name) => [name, false])));
});

it('fails when the keyword search stops finding the note of the scripted picks', { meta: { guards: ['R242.9'] } }, async () => {
  const spy = vi.spyOn(rank, 'searchNotes').mockReturnValue([]);
  try {
    expect((await gate()).lines.join('\n')).toContain('FAIL scripted: the keyword search no longer finds');
  } finally { spy.mockRestore(); }
});
