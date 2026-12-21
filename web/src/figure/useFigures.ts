// figure.attach hook: stages every proposed crop in the background and keeps the binding state above the routes (useKept),
// so an upload finishing after a tab switch still lands. All decisions live in binding.ts.
import { useCallback, useEffect, useRef } from 'react';
import type { FigureRegion, VisualOccurrence } from '@tutor/shared';
import { useKept } from '../keep';
import type { Photo } from '../photo';
import { emptyBindings, reduceBindings, slotKey, type Action, type Bindings, type Slot } from './binding';
import { stageRegion, stageUpload, type Staged } from './stage';

let tokenCounter = 0; // module level: a result from an earlier mount can never match a newer token

export const useFigures = (storeKey: string, scope: string, photo: Photo | null, occurrences: readonly VisualOccurrence[]) => {
  const [state, setState] = useKept<Bindings>(storeKey, emptyBindings);
  const dispatch = useCallback((a: Action) => setState((s) => reduceBindings(s, a)), [setState]);
  const started = useRef(new Set<string>());
  const shape = JSON.stringify(occurrences);

  useEffect(() => { if (scope) dispatch({ type: 'scope', scope, occurrences }); }, [scope, shape]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback(async (slot: Slot, region: FigureRegion | undefined, make: () => Promise<Staged>) => {
    const key = slotKey(slot.n, slot.part);
    const token = ++tokenCounter;
    dispatch({ type: 'start', key, token, region });
    try {
      const { ref, preview } = await make();
      dispatch({ type: 'done', key, token, ref, preview });
    } catch { dispatch({ type: 'fail', key, token }); }
  }, [dispatch]);

  const target = (slot: Slot) => ({ scope, n: slot.n, part: slot.part });
  const stage = useCallback((slot: Slot, region: FigureRegion) => {
    if (photo) void run(slot, region, () => stageRegion(photo, target(slot), region, slot.orientation));
  }, [photo, run, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const upload = useCallback((slot: Slot, file: File) => void run(slot, undefined, () => stageUpload(file, target(slot))), [run, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (state.scope !== scope || !photo) return;
    for (const slot of Object.values(state.slots)) {
      const id = `${scope}|${slotKey(slot.n, slot.part)}`;
      if (slot.status !== 'proposed' || !slot.region || started.current.has(id)) continue;
      started.current.add(id);
      stage(slot, slot.region);
    }
  }, [state, scope, photo, stage]);

  return {
    state: state.scope === scope ? state : emptyBindings, // never another sheet's slots
    stage, upload,
    markMissing: (slot: Slot) => dispatch({ type: 'missing', key: slotKey(slot.n, slot.part) }),
  };
};
