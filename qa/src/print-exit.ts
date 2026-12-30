// Writes a long report and exits only when it is out: process.exit right after a write to a pipe cuts the text off,
// which hid the failing journey from GitHub's log (PR #62).
type Out = { write: (text: string, done: () => void) => unknown };

export const printThenExit = (text: string, code: number, out: Out = process.stdout, exit: (code: number) => void = process.exit): void => {
  out.write(text, () => exit(code));
};
