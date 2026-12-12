import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { recentUsage } from '../usage/ledger';
import { usageSummary } from '../usage/summary';
import { callFacets, listCalls } from '../usage/calls';
import { loadSettings } from '../settings/repo';
import { sendError } from './grade';

const summaryQuery = z.object({ period: z.enum(['today', '7d', 'month']).default('today') });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const callsQuery = z.object({
  from: day.optional(), to: day.optional(), purpose: z.string().max(40).optional(), model: z.string().max(80).optional(),
  kind: z.enum(['brain', 'voice', 'video']).optional(), ok: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  page: z.coerce.number().int().min(1).default(1), size: z.coerce.number().int().min(1).max(100).default(20),
});
const recentQuery = z.object({ limit: z.coerce.number().int().min(1).max(500).default(50) });

export const usageRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/usage/summary', async (req, reply) => {
    try {
      const { period } = summaryQuery.parse(req.query);
      const s = loadSettings(deps.db);
      return usageSummary(deps.db, { period, now: new Date(), fx: s.fxRate, budgetCny: s.monthlyBudgetCny });
    } catch (e) { return sendError(reply, e); }
  });
  app.get('/api/usage/calls', async (req, reply) => {
    try {
      const { page, size, ...filter } = callsQuery.parse(req.query);
      return listCalls(deps.db, filter, { page, size });
    } catch (e) { return sendError(reply, e); }
  });
  app.get('/api/usage/facets', async () => callFacets(deps.db));
  app.get('/api/usage/recent', async (req, reply) => {
    try {
      const { limit } = recentQuery.parse(req.query);
      return { rows: recentUsage(deps.db, limit) };
    } catch (e) { return sendError(reply, e); }
  });
};
