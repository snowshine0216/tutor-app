// Test harness for the figure tests: a server over a scratch SQLite file and a scratch data dir, reopenable
// (close + open the same files) for restart checks. Fake providers only; never the live data folder.
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';
import { b64 } from './test-images';

export type World = { app: FastifyInstance; db: Db; config: Config; close: () => Promise<void> };

export const openWorld = async (config: Config = testConfig({})): Promise<World> => {
  const db = openDb(join(config.dataDir, 'tutor.db'));
  const app = await buildServer({ db, config, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  return { app, db, config, close: async () => { await app.close(); db.close(); } };
};

export const reopen = async (w: World): Promise<World> => { await w.close(); return openWorld(w.config); };

type Occ ={ scope: string; n: number; part?: string };
export const stage = (w: World, occ: Occ, bytes: Buffer, mime = 'image/png') =>
  w.app.inject({ method: 'POST', url: '/api/figures', payload: { ...occ, mime, image: b64(bytes) } });

export const stageRef = async (w: World, occ: Occ, bytes: Buffer): Promise<string> => (await stage(w, occ, bytes)).json().ref as string;

export const ATTEMPT = {
  source: 'homework', subject: 'math', skill: '观察物体', question: '数一数，有几个正方体？', student: '2', correct: '4', right: false, err: 'careless',
};

export const postAttempts = (w: World, attempts: object[]) => w.app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts } });
export const history = async (w: World) => (await w.app.inject('/api/attempts?size=100')).json();
export const count = (w: World, table: string): number => (w.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
