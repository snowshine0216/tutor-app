// What the Talk page sends back for a photo: a checked sheet, or a notes-only page with its study points (T143).
import { z } from 'zod';
import { SUBJECTS } from '@tutor/shared';

const subject = z.enum(SUBJECTS);
const gradedItem = z.object({ question: z.string(), student_answer: z.string(), correct_answer: z.string(), is_correct: z.boolean() }).passthrough();
const studyPoint = z.object({ text: z.string(), explain: z.string() });
export const photoReply = z.union([
  z.object({
    ok: z.literal(true),
    sheet: z.object({
      worksheetId: z.string(), subject, title: z.string(),
      rightOptions: z.array(z.string()).optional(),
      notes: z.array(z.string()).optional(),
      points: z.array(studyPoint).optional(),
      items: z.array(gradedItem),
      skipped: z.array(z.string()).optional(),
    }).refine((s) => s.items.length > 0 || Boolean(s.points?.length)),
  }),
  z.object({ ok: z.literal(false), reason: z.string() }),
]);
