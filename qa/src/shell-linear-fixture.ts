// Every short text over a few parts, to compare a linear reader with the pattern it replaced.
const texts = (parts: readonly string[], length: number): string[] =>
  (length ? texts(parts, length - 1).flatMap(t => ['', ...parts].map(p => t + p)) : ['']);
export const all = (parts: readonly string[], length: number) => [...new Set(texts(parts, length))];
export const differ = <T>(inputs: readonly string[], old: (t: string) => T, now: (t: string) => T) =>
  inputs.filter(t => JSON.stringify(old(t)) !== JSON.stringify(now(t))).slice(0, 5);

export const oldBlank = (raw: string) =>
  raw.replace(/(>\|?\s*)?('[^']*'|"(?:[^"\\$`]|\\.)*")/g, (m, redirect?: string) => (redirect ? m : '""'));
