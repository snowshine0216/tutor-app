// Restores a saved worksheet draft on Dashboard mount without adding hooks to Dashboard's slot order (T158).
import { useEffect, useRef } from 'react';
import { useOptionalKept } from '../keep';
import type { WorksheetDraft } from './worksheet-photos';

export const WorksheetDraftSync = ({ onRestore }: { onRestore: (draft: WorksheetDraft) => void }) => {
  const draft = useOptionalKept<WorksheetDraft | null>('worksheet.draft', null);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !draft?.selected.length) return;
    done.current = true;
    onRestore(draft);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};
