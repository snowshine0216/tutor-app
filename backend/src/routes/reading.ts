import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { askLesson, readLesson, type Conversation } from '../brain/reading';
import type { AppDeps } from '../deps';
import { teachingContext } from '../memory/knowledge';
import { brainDeps, unavailable } from './grade';

const photo = z.object({
  image: z.string().min(1), mime: z.enum(['image/jpeg', 'image/png']).default('image/jpeg'),
  focus: z.string().trim().max(100).default(''),
});
const followup = z.object({ id: z.string(), question: z.string().trim().min(1).max(300) });

export const readingRoutes = (app: FastifyInstance, deps: AppDeps) => {
  // Separate tabs and children never share a "last photo". Keep only text in the active window.
  const conversations = new Map<string, Conversation>();
  app.post('/api/read', async (req, reply) => {
    try {
      const { image, mime, focus } = photo.parse(req.body);
      const context = teachingContext(deps.db, undefined, focus);
      const lesson = await readLesson(brainDeps(deps, 'grading'), { base64: image, mime }, focus, context);
      if (conversations.size >= 32) conversations.delete(conversations.keys().next().value!);
      conversations.set(lesson.id, { lesson, turns: [] });
      return lesson;
    } catch (e) { return unavailable(reply, e); }
  });
  app.post('/api/read/ask', async (req, reply) => {
    try {
      const { id, question } = followup.parse(req.body);
      const context = conversations.get(id);
      if (!context) return reply.code(404).send({ code: 'expired' });
      const knowledge = teachingContext(deps.db, context.lesson.subject, context.lesson.sentence + question);
      const result = await askLesson(brainDeps(deps, 'grading'), context, question, knowledge);
      conversations.set(id, { ...context, turns: [...context.turns.slice(-5), { question, ...result }] });
      return result;
    } catch (e) { return unavailable(reply, e); }
  });
  return (id: string) => conversations.get(id);
};
