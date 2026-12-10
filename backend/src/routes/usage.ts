import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { recentUsage } from '../usage/ledger';
import { usageSummary } from '../usage/summary';
import { loadSettings } from '../settings/repo';
import { sendError } from './grade';

const summaryQuery = z.object({ period: z.enum(['today', '7d', 'month']).default('today') });
const recentQuery = z.object({ limit: z.coerce.number().int().min(1).max(500).default(50) });

export const usageRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/usage/summary', async (req, reply) => {
    try {
      const { period } = summaryQuery.parse(req.query);
      const s = loadSettings(deps.db);
      return usageSummary(deps.db, { period, now: new Date(), fx: s.fxRate, budgetCny: s.monthlyBudgetCny });
    } catch (e) { return sendError(reply, e); }
  });
  app.get('/api/usage/recent', async (req, reply) => {
    try {
      const { limit } = recentQuery.parse(req.query);
      return { rows: recentUsage(deps.db, limit) };
    } catch (e) { return sendError(reply, e); }
  });
};
