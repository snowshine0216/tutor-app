// figure.attach / figure.display (server half): stage a bounded crop, serve an attempt's own crop, replace it.
// A figure is only ever reached through an attempt (active, linked); staging refs are opaque and scope-checked.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { occurrenceId } from '../figures/bind';
import { requireOccurrence } from '../figures/occurrences';
import { MAX_BYTES } from '../figures/image';
import { markBrokenFor } from '../figures/integrity';
import { FigureError, linkAttempt, occurrenceOfAttempt, pruneFigures, readFigure, removeFiles, resolveBinding, stageFigure } from '../figures/store';
import { figureView } from '../memory/history';
import { sendError } from './grade';

const MAX_BASE64 = Math.ceil(MAX_BYTES / 3) * 4;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
// A crop is staged for an occurrence id the server recorded when it read the photo (T107 review #3/#6).
const stageBody = z.object({
  scope: z.string().trim().min(1).max(80), occ: occurrenceId, mime: z.string().max(40), image: z.string().max(MAX_BASE64 * 2),
}).strict();
const replaceBody = z.object({ ref: z.string().min(1).max(80), occ: occurrenceId }).strict();

const decode = (image: string): Buffer => {
  if (image.length > MAX_BASE64) throw new FigureError('figure_too_large');
  if (!BASE64.test(image) || image.length % 4 !== 0) throw new FigureError('figure_corrupt');
  return Buffer.from(image, 'base64');
};

type Handler<P = unknown> = (req: FastifyRequest<{ Params: { id: string }; Body: P }>, reply: FastifyReply) => Promise<unknown>;

const stage = ({ db, config }: AppDeps): Handler => async (req, reply) => {
  try {
    const { image, ...at } = stageBody.parse(req.body);
    const { n, part } = requireOccurrence(db, at.scope, at.occ);
    const staged = stageFigure(db, config.dataDir, { ...at, bytes: decode(image) }, new Date());
    const { id, scope, hash, mime, bytes, width, height, expiresAt } = staged;
    return reply.code(201).send({ ref: id, scope, occ: at.occ, n, part, hash, mime, bytes, width, height, expiresAt });
  } catch (e) { return sendError(reply, e); }
};

const serve = ({ db, config }: AppDeps): Handler => async (req, reply) => {
  const found = readFigure(db, config.dataDir, req.params.id);
  if (!found) {
    markBrokenFor(db, config.dataDir, req.params.id); // a linked crop that cannot be served (absent or altered) is marked broken
    return reply.code(404).send({ code: 'figure_not_found' });
  }
  return reply.type(found.mime).header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff').send(found.bytes);
};

// Swap the linked crop and drop the one it replaced in one transaction; the orphan files go after COMMIT.
const relink = ({ db, config }: AppDeps, id: string, resolved: ReturnType<typeof resolveBinding>) => {
  db.exec('BEGIN');
  try {
    const replaced = linkAttempt(db, id, resolved);
    const files = replaced ? pruneFigures(db, [replaced]) : [];
    db.exec('COMMIT');
    removeFiles(config.dataDir, files);
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

const replace = (deps: AppDeps): Handler => async (req, reply) => {
  const { db } = deps;
  const active = db.prepare('SELECT 1 AS x FROM attempts WHERE id=? AND NOT EXISTS(SELECT 1 FROM deleted_attempts WHERE id=attempts.id)');
  try {
    const b = replaceBody.parse(req.body);
    if (!active.get(req.params.id)) return reply.code(404).send({ code: 'not_found' });
    const occ = occurrenceOfAttempt(db, req.params.id);
    if (!occ || occ.occ !== b.occ) throw new FigureError('figure_scope_mismatch');
    relink(deps, req.params.id, resolveBinding(db, occ.scope, b, new Date()));
    return { figure: figureView({ id: req.params.id, figure: { key: '', available: true, missing: false } }) };
  } catch (e) { return sendError(reply, e); }
};

export const figureRoutes = (app: FastifyInstance, deps: AppDeps) => {
  app.post('/api/figures', stage(deps));
  app.get<{ Params: { id: string } }>('/api/attempts/:id/figure', serve(deps));
  app.put<{ Params: { id: string } }>('/api/attempts/:id/figure', replace(deps));
};
