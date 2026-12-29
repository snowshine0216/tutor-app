import { isTaskPhotoBusy, isTaskPhotoHeld } from './photo-state';
import { hasPending, type Entry } from './saving';
import type { stateBox } from './store-state';

const nextChange = (box: ReturnType<typeof stateBox>) => new Promise<void>((resolve) => {
  const release = box.subscribe(() => { release(); resolve(); });
});

const cannotEdit = (entry: Entry, watched: ReadonlySet<string>) =>
  entry.status === 'failed' || hasPending(entry) || (entry.status === 'gone' && watched.has(entry.day));

export const waitForTask = async (
  box: ReturnType<typeof stateBox>, flushTask: () => void, id: string, watched = new Set([box.snapshot().day]),
): Promise<boolean> => {
  flushTask();
  const state = box.snapshot();
  const entries = Object.values(state.entries).filter((entry) => entry.base.id === id);
  const sending = entries.filter((entry) => entry.sent);
  if (!sending.length && !isTaskPhotoBusy(state.photos, id)) {
    return !entries.some((entry) => cannotEdit(entry, watched)) && !isTaskPhotoHeld(state.heldPhotos, id);
  }
  await nextChange(box);
  return waitForTask(box, flushTask, id, new Set([...watched, ...sending.map((entry) => entry.day)]));
};
