// figure.attach hook: stages every proposed crop in the background and keeps the binding state above the routes (useKept),
// so an upload finishing after a tab switch still lands. All decisions live in binding.ts.
import { useCallback, useEffect, useRef } from 'react';
import type { FigureRegion, VisualOccurrence } from '@tutor/shared';
import { useKept } from '../keep';
import type { Photo } from '../photo';
import { emptyBindings, handOver, occurrencesFor, reduceBindings, slotKey, type Action, type Bindings, type Slot } from './binding';
import { useFiguresEnabled } from './enabled';
import { stageRegion, stageUpload, type Staged } from './stage';

let tokenCounter = 0; // module level: a result from an earlier mount can never match a newer token

type Dispatch = (a: Action) => void;

const useScopeSync = (scope: string, occurrences: readonly VisualOccurrence[], dispatch: Dispatch) => {
  const shape = JSON.stringify(occurrences);
  useEffect(() => { if (scope) dispatch({ type: 'scope', scope, occurrences }); }, [scope, shape]); // eslint-disable-line react-hooks/exhaustive-deps
};

const useRun = (dispatch: Dispatch) => useCallback(async (slot: Slot, region: FigureRegion | undefined, make: () => Promise<Staged>) => {
  const key = slotKey(slot.occ);
  const token = ++tokenCounter;
  dispatch({ type: 'start', key, token, region });
  try {
    const { ref, preview } = await make();
    dispatch({ type: 'done', key, token, ref, preview });
  } catch { dispatch({ type: 'fail', key, token }); }
}, [dispatch]);

const useStaging = (scope: string, photo: Photo | null, dispatch: Dispatch) => {
  const run = useRun(dispatch);
  const target = (slot: Slot) => ({ scope, occ: slot.occ });
  const stage = useCallback((slot: Slot, region: FigureRegion) => {
    if (photo) void run(slot, region, () => stageRegion(photo, target(slot), region, slot.orientation));
  }, [photo, run, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const upload = useCallback((slot: Slot, file: File) => void run(slot, undefined, () => stageUpload(file, target(slot))), [run, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  return { stage, upload };
};

export const useFigures = (storeKey: string, scope: string, photo: Photo | null, occurrences: readonly VisualOccurrence[], response: import('../api').FeatureResponse | null) => {
  const enabled = useFiguresEnabled(response); // FIGURES_ENABLED off: no slot is ever built, so nothing is staged, shown or waited for
  const [state, setState] = useKept<Bindings>(storeKey, emptyBindings);
  const dispatch = useCallback((a: Action) => setState((s) => reduceBindings(s, a)), [setState]);
  const started = useRef(new WeakSet<Slot>()); // slot objects, so a rebuilt binding generation (grade A, B, A) is never blocked
  useScopeSync(scope, occurrencesFor(enabled, occurrences), dispatch);
  const { stage, upload } = useStaging(scope, photo, dispatch);
  useEffect(() => {
    if (photo && enabled) handOver(state, scope, started.current, stage);
  }, [state, scope, photo, stage, enabled]);
  return {
    state: enabled && state.scope === scope ? state : emptyBindings, // never another sheet's slots
    stage, upload,
    markMissing: (slot: Slot) => dispatch({ type: 'missing', key: slotKey(slot.occ) }),
  };
};
