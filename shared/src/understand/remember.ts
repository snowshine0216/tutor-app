const fold = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s。．.!?！？，,、]/g, '');
const denial = /不知道|不是|不懂|不会|don't know|do not know|not sure|idk/i;

const half = (meaning: string) => Math.ceil([...meaning].length / 2);

const hits = (said: string, meaning: string) => [...meaning].filter((ch) => said.includes(ch)).length;

export const remembered = (said: string, meaning: string) => {
  if (denial.test(said)) return false;
  const a = fold(said);
  const b = fold(meaning);
  if (!a || !b) return false;
  if (a.includes(b)) return true;
  if ([...a].length < 2 && [...b].length > 1) return false;
  return hits(a, b) >= half(b) && [...a].length >= half(b);
};
