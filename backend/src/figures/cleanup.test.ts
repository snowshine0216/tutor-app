import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../brain/reading';
import { recordTurn } from '../memory/reading';
import { openDb } from '../store/db';
import { STAGING_TTL_MS } from './expiry';
import { stageFigure } from './store';
import { ATTEMPT, count, openWorld, postAttempts, stageRef, type World } from './test-harness';
import { png } from './test-images';

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });
const files = (dir: string) => (existsSync(join(dir, 'figures')) ? readdirSync(join(dir, 'figures')) : []);
const later = () => new Date(Date.now() + STAGING_TTL_MS + 60_000);

describe('figure.attach: T107 review #12 expired staging is cleaned without waiting for another valid stage', () => {
  it('T107 review #12: an abandoned upload is gone after the clock advances and the server starts', async () => {
    const first = await openWorld();
    await stageRef(first, { scope: 'w1', occ: 1 }, png(1));
    const kept = await stageRef(first, { scope: 'w1', occ: 2 }, png(2));
    await postAttempts(first, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref: kept, occ: 2 } }]);
    expect([files(first.config.dataDir).length, count(first, 'figures')]).toEqual([2, 2]);
    await first.close();
    world = await openWorld(first.config, { now: later });
    expect([files(world.config.dataDir), count(world, 'figures')]).toEqual([[`${kept}.png`], 1]); // the linked crop stays
  });
  it('T107 review #12: a bounded unreffed interval sweeps again while the server runs, and closing the server clears it', async () => {
    let tick: (() => void) | undefined;
    const handle = { unrefCalled: false, cleared: false, unref() { handle.unrefCalled = true; return handle; } };
    let delay = 0;
    let clock = new Date();
    const w = world = await openWorld(undefined, {
      now: () => clock,
      schedule: (fn, ms) => { tick = fn; delay = ms; return handle; },
      cancel: () => { handle.cleared = true; },
    });
    await stageRef(w, { scope: 'w1', occ: 1 }, png(1));
    expect(count(w, 'figures')).toBe(1);
    expect([delay > 0, delay <= STAGING_TTL_MS, handle.unrefCalled]).toEqual([true, true, true]);
    clock = later();
    tick?.();
    expect([count(w, 'figures'), files(w.config.dataDir)]).toEqual([0, []]);
    await w.close();
    world = undefined;
    expect(handle.cleared).toBe(true);
  });
});

const sentence = '数一数，有几个正方体？';
const lesson = (id: string): KeyedLesson => ({ id, ...parseLesson(JSON.stringify({ subject: 'math', questions: [{ sentence, options: ['2', '4', '6'], kind: 'choose', answer: '4', keywords: [{ word: '正方体', meaning: '六个面都是正方形' }], meaning: '数一数', prompt: '几个？' }] })) });

describe('figure.attach: T107 review #12 a replaced reading crop is pruned with its link', () => {
  it('T107 review #12: replacing a reading crop removes the old file and row once nothing references it', () => {
    const db = openDb(':memory:');
    const dir = mkdtempSync(join(tmpdir(), 'tutor-test-rc-'));
    const page = { lesson: lesson('L1'), turns: [], recorded: new Map<number, string>(), solved: new Map<number, string>() };
    const stage = (seed: number) => stageFigure(db, dir, { scope: 'L1', occ: 1, bytes: png(seed), mime: 'image/png' }, new Date());
    const a = stage(1);
    recordTurn(db, page, 1, { kind: 'review' }, new Date(), a.id, { dataDir: dir });
    const b = stage(2);
    recordTurn(db, page, 1, { kind: 'help' }, new Date(), b.id, { dataDir: dir });
    expect(files(dir)).toEqual([b.file]);
    expect((db.prepare('SELECT id FROM figures').all() as { id: string }[]).map((r) => r.id)).toEqual([b.id]);
  });
});
