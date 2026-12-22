// Test harness for the figure tests: a server over a scratch SQLite file and a scratch data dir, reopenable
// (close + open the same files) for restart checks. Fake providers only; never the live data folder.
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config';
import { buildServer, type ServerOptions } from '../server';
import { openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';
import { qkeyOf } from './occurrences';
import { b64 } from './test-images';

export type World = { app: FastifyInstance; db: Db; config: Config; close: () => Promise<void> };

// The figure tests run with the feature explicitly ON (FIGURES_ENABLED=1); flag-off.test.ts opens its worlds with testConfig({}).
const figuresOn = (): Config => testConfig({ FIGURES_ENABLED: '1' });

export const openWorld = async (config: Config = figuresOn(), opts: ServerOptions = {}): Promise<World> => {
  const db = openDb(join(config.dataDir, 'tutor.db'));
  const app = await buildServer({ db, config, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) }, opts);
  return { app, db, config, close: async () => { await app.close(); db.close(); } };
};

export const reopen = async (w: World): Promise<World> => { await w.close(); return openWorld(w.config); };

export const ATTEMPT = {
  source: 'homework', subject: 'math', skill: '观察物体', question: '数一数，有几个正方体？', student: '2', correct: '4', right: false, err: 'careless',
};

// What the server would have recorded when it read the photo (T107 review #6): occurrence `occ` of `scope` holds `question`.
// n and part are display data and default to occ and ''.
type Occ = { scope: string; occ: number; n?: number; part?: string; question?: string };
export const seedOccurrence = (w: World, { scope, occ, n = occ, part = '', question = ATTEMPT.question }: Occ): void => {
  const seq = (w.db.prepare('SELECT COALESCE(MAX(seq) + 1, 0) AS s FROM figure_occurrences WHERE scope=? AND occ=?').get(scope, occ) as { s: number }).s;
  w.db.prepare('INSERT INTO figure_occurrences (scope, occ, seq, n, part, qkey) VALUES (?,?,?,?,?,?)').run(scope, occ, seq, n, part, qkeyOf(question));
};

// Stages a crop for an occurrence; the occurrence is recorded first unless the caller already did (or passes seed: false).
export const stage = (w: World, occ: Occ & { seed?: boolean }, bytes: Buffer, mime = 'image/png') => {
  const { seed = true, scope, occ: id } = occ;
  if (seed && !(w.db.prepare('SELECT 1 AS x FROM figure_occurrences WHERE scope=? AND occ=?').get(scope, id))) seedOccurrence(w, occ);
  return w.app.inject({ method: 'POST', url: '/api/figures', payload: { scope, occ: id, mime, image: b64(bytes) } });
};

export const stageRef = async (w: World, occ: Occ & { seed?: boolean }, bytes: Buffer): Promise<string> => (await stage(w, occ, bytes)).json().ref as string;

export const postAttempts = (w: World, attempts: object[]) => w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts } });
export const history = async (w: World) => (await w.app.inject('/api/attempts?size=100')).json();
export const count = (w: World, table: string): number => (w.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
