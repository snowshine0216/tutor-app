import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { VideoTask } from './happywan';

const stored = z.object({
  taskId: z.string(), status: z.string(), url: z.string().optional(), estimateCny: z.number(),
  topicHash: z.string(), ts: z.number(),
});
type Stored = VideoTask & { topicHash: string; ts: number };
const TTL = 24 * 60 * 60_000;
export const topicHash = (topic: string) => createHash('sha256').update(topic).digest('hex');

export const videoTasks = (dataDir: string) => {
  const file = join(dataDir, 'video-tasks.json');
  const read = (): Stored[] => {
    if (!existsSync(file)) return [];
    const all = z.array(stored).parse(JSON.parse(readFileSync(file, 'utf8')));
    return all.filter(t => Date.now() - t.ts < TTL);
  };
  const put = (task: Stored) => {
    const all = read().filter(t => t.taskId !== task.taskId);
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(file + '.tmp', JSON.stringify([...all, task].slice(-64)), { mode: 0o600 });
    renameSync(file + '.tmp', file);
  };
  return { read, put };
};
