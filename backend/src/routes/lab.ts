import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { providerStatus } from '../config';
import { BRAIN_MODELS } from '../brain/registry';
import { EFFORTS } from '../brain/types';
import { newId } from '../brain/call';
import { recordUsage } from '../usage/ledger';
import { runLab } from '../lab/run';
import { disagreements } from '../lab/compare';
import { saveLabRuns } from '../lab/store';
import { sendError } from './grade';

const choice = z.object({ provider: z.enum(['deepseek', 'qwen']), effort: z.enum(['off', 'low', 'medium', 'high']) });
const runBody = z.object({
  image: z.string().min(1), mime: z.string().default('image/jpeg'),
  subject: z.enum(['auto', 'math', 'english']).default('auto'),
  runs: z.array(choice).min(1).max(8),
});

export const labRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/brain/models', async () => {
    const status = providerStatus(deps.config);
    return { efforts: EFFORTS, models: BRAIN_MODELS.map((m) => ({ ...m, ...status[m.id] })) };
  });
  app.post('/api/lab/run', async (req, reply) => {
    try {
      const body = runBody.parse(req.body);
      const runId = newId();
      const now = () => new Date();
      const columns = await runLab(
        { pick: deps.pickBrain, record: (r) => recordUsage(deps.db, r), now },
        { runId, image: { mime: body.mime, base64: body.image }, subject: body.subject, choices: body.runs },
      );
      saveLabRuns(deps.db, { runId, ts: now().getTime(), fixtureId: null, columns });
      return { runId, columns, disagree: disagreements(columns) };
    } catch (e) { return sendError(reply, e); }
  });
};
