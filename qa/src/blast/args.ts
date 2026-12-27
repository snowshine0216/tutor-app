export const parseBlastArgs = (args: readonly string[]): boolean => {
  if (!args.length) return false;
  if (args.length === 1 && args[0] === '--full') return true;
  throw new Error('Only --full is supported');
};
