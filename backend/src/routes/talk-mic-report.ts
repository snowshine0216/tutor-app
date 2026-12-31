// Diagnostic log route for failed push-to-talk holds (T189): POST /api/talk/mic-report.
// Writes one structured log line only; never writes to the database and never accepts text or audio.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const micReportSchema = z.strictObject({
  reason: z.enum(['no_sound', 'opening', 'denied', 'failed']),
  holdMs: z.number().int().min(0).max(120_000),
  samples: z.number().int().min(0).max(2_000_000),
  audio: z.enum(['running', 'suspended', 'interrupted', 'closed', 'none']),
});

export const talkMicReportRoutes = (app: FastifyInstance) => {
  app.post('/api/talk/mic-report', async (req, reply) => {
    const parsed = micReportSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    reply.log.info(parsed.data, 'talk_mic_report');
    return { ok: true };
  });
};
