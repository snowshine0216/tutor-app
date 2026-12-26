import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { FriendlyError } from '../brain/call';
import { FigureError } from '../figures/store';

const STATUS = { provider_unavailable: 503, provider_error: 502, unreadable: 502, no_items: 422, bad_reply: 502, timeout: 504 } as const;

type ErrorReply = { status: number; body: Record<string, unknown> };

const errorReply = (e: unknown): ErrorReply | null => {
  if (e instanceof z.ZodError) return { status: 400, body: { code: 'bad_request', issues: e.issues } };
  if (e instanceof FigureError) return { status: e.status, body: { code: e.code, message: e.message } };
  if (e instanceof FriendlyError) return { status: STATUS[e.code], body: { code: e.code, message: e.message } };
  return null;
};

export const sendError = (reply: FastifyReply, e: unknown) => {
  const mapped = errorReply(e);
  if (mapped) return reply.code(mapped.status).send(mapped.body);
  throw e;
};

export const unavailableReply = (e: unknown): ErrorReply | null =>
  e instanceof FriendlyError && e.code === 'provider_unavailable'
    ? { status: 503, body: { code: e.code, missing: (e as FriendlyError & { missing: string }).missing } }
    : errorReply(e);

export const unavailable = (reply: FastifyReply, e: unknown) => {
  const mapped = unavailableReply(e);
  if (mapped) return reply.code(mapped.status).send(mapped.body);
  throw e;
};

