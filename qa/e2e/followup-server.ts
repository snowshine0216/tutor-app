// Private fake-mode instance for J19 and J20. Only the shared QA entry point opts into follow-up.
import { checkVoice } from './fake-check-voice';
import { understandVoice } from './fake-understand-voice';
import { bootFakeServer, PLACEHOLDER_KEYS } from './server';
import { saveAttempts, toAttempt } from '../../backend/src/memory/attempts';
import { recordExplanation } from '../../backend/src/memory/explained';
import type { Db } from '../../backend/src/store/db';

const seedExplanationPages = (db: Db) => {
  const now = new Date();
  const questions = Array.from({ length: 21 }, (_, i) => ({ subject: 'math' as const, question: `${i + 1} + 1 = □` }));
  questions.forEach((q, i) => recordExplanation(db, { id: `explain-seed-${i}`, n: 1 }, q, now));
  saveAttempts(db, questions.map((q, i) => toAttempt({ ...q, source: 'practice', skill: '加法', student: '1',
    correct: String(i + 2), right: false, err: 'wrong' }, now, `explain-seed-${i}`)));
};

const voice = process.argv[2] === 'check-talk-voice' ? checkVoice
  : process.argv[2] === 'read-understand-voice' ? understandVoice : undefined;
const server = await bootFakeServer({ env: PLACEHOLDER_KEYS, voice });
if (process.argv[2] === 'explanation-pages') seedExplanationPages(server.db);
const stop = async () => {
  server.app.server.closeAllConnections();
  await server.close();
  process.exit(0);
};
process.once('SIGTERM', stop);
process.once('disconnect', stop);
const url = await server.app.listen({ port: 0, host: '127.0.0.1' });
process.send?.(url);
