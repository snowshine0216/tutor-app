// Full-width digits, Latin letters, decimal point, math signs, brackets and ideographic spaces → ASCII.
const FULLWIDTH: Record<string, string> = {
  '．': '.', '＊': '*', '／': '/', '−': '-', '－': '-', '＋': '+',
  '（': '(', '）': ')', '＜': '<', '＞': '>', '＝': '=', '\u3000': ' ',
};

export const toAscii = (src: string): string =>
  src.replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[．＊／−－＋（）＜＞＝\u3000]/g, (c) => FULLWIDTH[c] ?? c);
