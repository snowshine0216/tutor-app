const lin = (c: number) => {
  const n = c / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
};

const lum = (rgb: readonly [number, number, number]) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);

const contrast = (a: readonly [number, number, number], b: readonly [number, number, number]) => {
  const [hi, lo] = lum(a) > lum(b) ? [lum(a), lum(b)] : [lum(b), lum(a)];
  return (hi + 0.05) / (lo + 0.05);
};

const mixGreen = (share: number): [number, number, number] =>
  [0x0b, 0x8f, 0x6a].map(c => Math.round(c * share)) as [number, number, number];

export const bubbleContrast = (mode: 'light' | 'dark') =>
  mode === 'light' ? contrast([255, 255, 255], mixGreen(0.78)) : contrast([0x1d, 0x1b, 0x2e], [0x45, 0xd3, 0xa4]);
