// Custom HTML tabs API: list, add, read body, replace file, delete under /api/html-tabs.
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppDeps } from '../deps';
import { createHtmlTab, deleteHtmlTab, getHtmlTabHtml, listHtmlTabs, replaceHtmlTab } from '../html-tabs/store';
import { parseTabId, validateTabFile, validateTabUpload } from '../html-tabs/validate';

const notFound = (reply: FastifyReply) =>
  reply.code(404).send({ code: 'not_found', message: '找不到这个标签' });

const badRequest = (reply: FastifyReply, code: string, message: string) =>
  reply.code(400).send({ code, message });

const registerReadRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.get('/api/html-tabs', async () => listHtmlTabs(deps.db));

  app.get<{ Params: { id: string } }>('/api/html-tabs/:id', async (req, reply) => {
    const id = parseTabId(req.params.id);
    if (id === null) return notFound(reply);
    const html = getHtmlTabHtml(deps.db, id);
    if (html === null) return notFound(reply);
    reply.header('cache-control', 'no-store');
    return { html };
  });
};

const registerCreateRoute = (app: FastifyInstance, deps: AppDeps) => {
  app.post('/api/html-tabs', async (req, reply) => {
    const parsed = validateTabUpload(req.body);
    if (!parsed.ok) return badRequest(reply, parsed.code, parsed.message);
    const outcome = createHtmlTab(deps.db, parsed.value);
    if (!outcome.ok) return reply.code(409).send({ code: 'duplicate_name', message: '已经存在同名标签' });
    return outcome.tabs;
  });
};

const registerReplaceRoute = (app: FastifyInstance, deps: AppDeps) => {
  app.put<{ Params: { id: string } }>('/api/html-tabs/:id', async (req, reply) => {
    const parsed = validateTabFile(req.body);
    if (!parsed.ok) return badRequest(reply, parsed.code, parsed.message);
    const id = parseTabId(req.params.id);
    if (id === null) return notFound(reply);
    const outcome = replaceHtmlTab(deps.db, id, parsed.value);
    if (!outcome.ok) return notFound(reply);
    return outcome.tabs;
  });
};

const registerDeleteRoute = (app: FastifyInstance, deps: AppDeps) => {
  app.delete<{ Params: { id: string } }>('/api/html-tabs/:id', async (req, reply) => {
    const id = parseTabId(req.params.id);
    if (id === null) return notFound(reply);
    const outcome = deleteHtmlTab(deps.db, id);
    if (!outcome.ok) return notFound(reply);
    return outcome.tabs;
  });
};

export const htmlTabRoutes = (app: FastifyInstance, deps: AppDeps) => {
  registerReadRoutes(app, deps);
  registerCreateRoute(app, deps);
  registerReplaceRoute(app, deps);
  registerDeleteRoute(app, deps);
};
