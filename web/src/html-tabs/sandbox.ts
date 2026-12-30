// Fixed CSP prefix for rendering custom HTML tabs inside a sandboxed iframe.
const HTML_TAB_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'";

const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${HTML_TAB_CSP}">`;

export const buildSandboxedSrcDoc = (html: string): string =>
  `<!doctype html>${CSP_META}${html}`;
