// Pure helper to read and validate one self-contained UTF-8 .html/.htm file up to 2 MiB.
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const HTML_EXT_RE = /^.+\.html?$/i;
const BINARY_CTRL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f]/;

type FileReadResult =
  | { ok: true; filename: string; html: string }
  | { ok: false; message: string };

const readBytes = async (file: File): Promise<ArrayBuffer | null> => {
  try { return await file.arrayBuffer(); }
  catch { return null; }
};

const decodeUtf8 = (bytes: ArrayBuffer): string | null => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return null; }
};

export const readHtmlTabFile = async (file: File): Promise<FileReadResult> => {
  const filename = file.name.trim();
  if (!filename || !HTML_EXT_RE.test(filename)) return { ok: false, message: '只支持 .html 或 .htm 文件' };
  if (file.size === 0) return { ok: false, message: 'HTML 文件不能为空' };
  if (file.size > MAX_HTML_BYTES) return { ok: false, message: 'HTML 文件不能超过 2 MiB' };
  const bytes = await readBytes(file);
  if (!bytes) return { ok: false, message: '无法读取这个文件，请重新选择' };
  const html = decodeUtf8(bytes);
  if (html === null || BINARY_CTRL_RE.test(html)) return { ok: false, message: '只支持纯文本 UTF-8 HTML 文件' };
  if (!html.trim()) return { ok: false, message: 'HTML 文件不能为空' };
  return { ok: true, filename, html };
};
