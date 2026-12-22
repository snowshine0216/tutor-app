// Shared limits for a staged figure crop.
export const MAX_BYTES = 512 * 1024;
export const MAX_SIDE = 2048;
const MIN_SIDE = 8;

export type Size = { width: number; height: number };
export type ImageCode = 'figure_corrupt' | 'figure_too_large' | 'figure_dimensions' | 'figure_type_unsupported';

export const sizeOk = (s: Size): boolean => [s.width, s.height].every((v) => Number.isInteger(v) && v >= MIN_SIDE && v <= MAX_SIDE);
