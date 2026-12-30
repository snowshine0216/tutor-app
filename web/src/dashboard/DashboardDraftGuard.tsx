// Keeps the reload warning active on every route while a kept dashboard draft is unsaved (F157.20a).
import { useOptionalKept } from '../keep';
import { useBeforeUnload } from './DirtyConfirm';
import { ADD_KEPT_KEY, EDIT_KEPT_KEY, isAddKeptDirty, isEditKeptDirty, type AddKeptState, type EditKeptState } from './draft-store';

export const DashboardDraftGuard = () => {
  const add = useOptionalKept<AddKeptState | null>(ADD_KEPT_KEY, null);
  const edit = useOptionalKept<EditKeptState | null>(EDIT_KEPT_KEY, null);
  useBeforeUnload(Boolean(add && isAddKeptDirty(add)) || isEditKeptDirty(edit));
  return null;
};
