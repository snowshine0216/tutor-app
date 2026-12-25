import { useEffect, useRef, useState } from 'react';
import { getTraceStatus, type TraceStatus } from '../api';
import { createStatusController, type StatusSnapshot } from './status-state';
import { exportStatusText, shouldPollStatus } from './view';

const POLL_MS = 2_000;

const startPoll = (ctrl: ReturnType<typeof createStatusController>) => {
  const timer = setInterval(() => { void ctrl.refresh(); }, POLL_MS);
  return () => clearInterval(timer);
};

export const useTraceStatus = () => {
  const [snap, setSnap] = useState<StatusSnapshot>({ status: null, confirmed: true });
  const ctrlRef = useRef<ReturnType<typeof createStatusController> | null>(null);
  ctrlRef.current ??= createStatusController(getTraceStatus, setSnap);
  useEffect(() => { const ctrl = ctrlRef.current!; void ctrl.refresh(); return () => ctrl.dispose(); }, []);
  const polling = shouldPollStatus(snap.status, snap.confirmed);
  useEffect(() => (polling ? startPoll(ctrlRef.current!) : undefined), [polling]);
  return {
    status: snap.status, confirmed: snap.confirmed,
    beginClear: () => ctrlRef.current?.beginClear(),
    refresh: () => ctrlRef.current?.refresh() ?? Promise.resolve(null),
  };
};

export const TraceStatusBanner = ({ status }: { status: TraceStatus | null }) => {
  const text = exportStatusText(status);
  if (!text) return null;
  return <p className="note" role="status" aria-live="polite">Phoenix 同步：{text}</p>;
};
