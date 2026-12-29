export type Hunk = { heardAt: number; deleted: number; correctedAt: number; inserted: number };

type Grid = { best: Float64Array; editing: Float64Array; stride: number; editCost: number };

const fromEdit = (g: Grid, cell: number): number =>
  g.editCost + Math.min(g.best[cell] + 1, g.editing[cell]);

const fillRow = (g: Grid, heard: string, corrected: readonly string[], row: number) => {
  const { best, editing, stride, editCost } = g;
  const offset = row * stride;
  best[offset] = editing[offset] = row * editCost + 1;
  for (let col = 1; col < stride; col += 1) {
    const cell = offset + col;
    const diagonal = cell - stride - 1;
    const same = heard === corrected[col - 1];
    editing[cell] = Math.min(fromEdit(g, cell - stride), fromEdit(g, cell - 1), same ? Infinity : fromEdit(g, diagonal));
    best[cell] = same ? Math.min(best[diagonal], editing[cell]) : editing[cell];
  }
};

const editGrid = (heard: readonly string[], corrected: readonly string[]): Grid => {
  const stride = corrected.length + 1;
  const cells = (heard.length + 1) * stride;
  // Break ties by minimizing the number of disjoint hunks, so a repeat stays together.
  const editCost = heard.length + corrected.length + 1;
  const grid = { best: new Float64Array(cells), editing: new Float64Array(cells), stride, editCost };
  grid.editing[0] = Infinity;
  for (let col = 1; col < stride; col += 1) grid.best[col] = grid.editing[col] = col * editCost + 1;
  heard.forEach((token, row) => fillRow(grid, token, corrected, row + 1));
  return grid;
};

type Position = { row: number; col: number };
const index = (g: Grid, p: Position) => p.row * g.stride + p.col;

const previousEdit = (g: Grid, { row, col }: Position, same: boolean): Position => {
  const cell = row * g.stride + col;
  if (row && col && !same && g.editing[cell] === fromEdit(g, cell - g.stride - 1)) return { row: row - 1, col: col - 1 };
  if (row && g.editing[cell] === fromEdit(g, cell - g.stride)) return { row: row - 1, col };
  return { row, col: col - 1 };
};

const sameToken = (heard: readonly string[], corrected: readonly string[], { row, col }: Position) =>
  row > 0 && col > 0 && heard[row - 1] === corrected[col - 1];

const readHunk = (g: Grid, heard: readonly string[], corrected: readonly string[], end: Position): Hunk => {
  let pos = end;
  do { pos = previousEdit(g, pos, sameToken(heard, corrected, pos)); }
  while (g.editing[index(g, pos)] <= g.best[index(g, pos)] + 1);
  return { heardAt: pos.row, deleted: end.row - pos.row, correctedAt: pos.col, inserted: end.col - pos.col };
};

export const correctionHunks = (heard: readonly string[], corrected: readonly string[]): Hunk[] => {
  const grid = editGrid(heard, corrected);
  const hunks: Hunk[] = [];
  let pos = { row: heard.length, col: corrected.length };
  while (pos.row || pos.col) {
    const cell = index(grid, pos);
    if (sameToken(heard, corrected, pos) && grid.best[cell] === grid.best[cell - grid.stride - 1]) {
      pos = { row: pos.row - 1, col: pos.col - 1 };
      continue;
    }
    const hunk = readHunk(grid, heard, corrected, pos);
    hunks[hunks.length] = hunk;
    pos = { row: hunk.heardAt, col: hunk.correctedAt };
  }
  return hunks.reverse();
};
