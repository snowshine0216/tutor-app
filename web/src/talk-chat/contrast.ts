const lin = (c: number) => {
  const n = c / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
};

const lum = (rgb: readonly [number, number, number]) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);

const contrast = (a: readonly [number, number, number], b: readonly [number, number, number]) => {
  const [hi, lo] = lum(a) > lum(b) ? [lum(a), lum(b)] : [lum(b), lum(a)];
  return (hi + 0.05) / (lo + 0.05);
};

// The WeChat green with near-black text, the same in both modes (.talk-from-child .talk-bubble in styles.css).
const BUBBLE = { green: [0x95, 0xec, 0x69], text: [0x11, 0x11, 0x11] } as const;
const PAIR = { light: BUBBLE, dark: BUBBLE };

export const bubbleContrast = (mode: 'light' | 'dark') => contrast(PAIR[mode].green, PAIR[mode].text);
