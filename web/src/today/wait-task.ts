import { isTaskPhotoBusy, isTaskPhotoHeld } from './photo-state';
import { hasPending, type Entry } from './saving';
import type { stateBox } from './store-state';
import { taskKey } from './writes';

const nextChange = (box: ReturnType<typeof stateBox>) => new Promise<void>((resolve) => {
  const release = box.subscribe(() => { release(); resolve(); });
});

const cannotEdit = (entry: Entry, watched: ReadonlySet<string>) =>
  entry.status === 'failed' || entry.status === 'too_long' || hasPending(entry) || (entry.status === 'gone' && watched.has(entry.day));

const loopWait = async (
  box: ReturnType<typeof stateBox>, flushTask: () => void, id: string, watched: ReadonlySet<string>,
): Promise<boolean> => {
  flushTask();
  const state = box.snapshot();
  const entries = Object.values(state.entries).filter((entry) => entry.base.id === id);
  const sending = entries.filter((entry) => entry.sent);
  if (!sending.length && !isTaskPhotoBusy(state.photos, id)) {
    return !entries.some((entry) => cannotEdit(entry, watched)) && !isTaskPhotoHeld(state.heldPhotos, id);
  }
  await nextChange(box);
  return loopWait(box, flushTask, id, new Set([...watched, ...sending.map((entry) => entry.day)]));
};

export const waitForTask = async (
  box: ReturnType<typeof stateBox>,
  flushTask: () => void,
  id: string,
  retryFailed?: (keys: ReadonlySet<string>) => void,
): Promise<boolean> => {
  if (retryFailed) {
    const failed = Object.values(box.snapshot().entries)
      .filter((entry) => entry.base.id === id && entry.status === 'failed')
      .map((entry) => taskKey(entry.day, entry.base.id));
    if (failed.length) retryFailed(new Set(failed));
  }
  return loopWait(box, flushTask, id, new Set([box.snapshot().day]));
};
