import type { AttemptRow } from '../api';

// A slow save of one row must not close the editor the parent opened on another row.
export const editorAfterSave = (editing: AttemptRow | null, savedId: string): AttemptRow | null =>
  editing !== null && editing.id === savedId ? null : editing;
