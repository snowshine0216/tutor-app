// The reader owns cancellation. The question and the auto setting must still be current at completion.
export const afterQuestion = <T>(question: T, enabled: boolean,
  current: () => { question: T; enabled: boolean; idle: boolean; start: () => void }) => {
  if (!enabled) return undefined;
  return () => {
    const now = current();
    if (now.enabled && now.idle && now.question === question) now.start();
  };
};
