// Whether a mic frame goes to the tutor. With barge-in off, she is not heard while the tutor talks
// (useful when the speaker echo is too loud for the browser's echo cancellation).
export const shouldSend = (s: { muted: boolean; playing: boolean; bargeIn: boolean }): boolean =>
  !s.muted && (s.bargeIn || !s.playing);
