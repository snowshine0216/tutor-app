// R71 (D61): a chat link can stay open and carry nothing. The page notices when her line was the last thing it heard
// from the relay and nothing has come since: live replies start 1–4 s after her line ends, and a tool sends `tool` at once.
export const STALL_MS = 8_000;
export const STALL_NOTICE = '喵老师没听到，再说一次好吗？';

export type LastHeard = { type: string; at: number };

export const stalled = (last: LastHeard, now: number): boolean => last.type === 'userText' && now - last.at >= STALL_MS;
