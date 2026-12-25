import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../deps';
import { readOffsiteStatusView } from '../offsite/status';

export const offsiteRoutes = (app: FastifyInstance, deps: AppDeps, now: () => number = () => Date.now()) => {
  app.get('/api/offsite/status', async () => readOffsiteStatusView(deps.config.offsiteStatus, now()));
};
