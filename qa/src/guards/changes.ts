// Reviewed renames, moves and removals of guard keys (spec D8). Adding an entry is an S4 change: a PR cannot approve its
// own exception. `to` is null for a removal; a rename or move that keeps the key names it in both `from` and `to`.
// A merged entry is spent: never edit or delete it, and add a new one with its own reason for a later change. This list is
// read from text (change-list.ts), so every field is a literal.
export type Change = { from: string; to: string | null; reason: string; decision: string };

export const CHANGES: readonly Change[] = [];
