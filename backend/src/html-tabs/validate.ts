// Pure validation rules for custom HTML tab uploads and replacements.
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_TAB_NAME_CHARS = 20;

const MAX_FILENAME_CHARS = 255;
const TAB_ID_RE = /^[1-9]\d*$/;
const HTML_EXT_RE = /^.+\.html?$/i;
const CTRL_RE = /[\x00-\x1f\x7f]/;
const BINARY_CTRL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f]/;

const RESERVED_TAB_NAMES = new Set([
  '今天', '检查作业', '拍照读题', '练一练', '聊一聊', '家长',
  '学习情况', '知识库', '设置', '识别测试', '费用', '调用记录',
  'today', 'check homework', 'read a question', 'practice', 'talk', 'parent',
  'progress', 'learning notebook', 'settings', 'handwriting lab', 'costs', 'model calls',
]);

type Valid<T> = { ok: true; value: T } | { ok: false; code: 'bad_request' | 'reserved_name'; message: string };
export type HtmlTabUpload = { name: string; filename: string; html: string };
export type HtmlTabFile = { filename: string; html: string };

const bad = (message: string): Valid<never> => ({ ok: false, code: 'bad_request', message });

const asRecord = (body: unknown): Record<string, unknown> =>
  body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

export const parseTabId = (raw: string): number | null =>
  TAB_ID_RE.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;

const validateTabName = (raw: unknown): Valid<string> => {
  if (typeof raw !== 'string') return bad('标签名称无效');
  const name = raw.trim();
  const len = [...name].length;
  if (len < 1 || len > MAX_TAB_NAME_CHARS) return bad(`标签名称需要 1 到 ${MAX_TAB_NAME_CHARS} 个字`);
  if (CTRL_RE.test(name)) return bad('标签名称不能包含控制字符');
  if (RESERVED_TAB_NAMES.has(name.toLowerCase())) {
    return { ok: false, code: 'reserved_name', message: '标签名称不能和内置标签重名' };
  }
  return { ok: true, value: name };
};

const validateFilename = (raw: unknown): Valid<string> => {
  if (typeof raw !== 'string') return bad('文件名无效');
  const filename = raw.trim();
  if (!filename || filename.length > MAX_FILENAME_CHARS || CTRL_RE.test(filename) || !HTML_EXT_RE.test(filename)) {
    return bad('只支持 .html 或 .htm 文件');
  }
  return { ok: true, value: filename };
};

const validateHtml = (raw: unknown): Valid<string> => {
  if (typeof raw !== 'string') return bad('HTML 内容无效');
  if (!raw.trim()) return bad('HTML 文件不能为空');
  if (BINARY_CTRL_RE.test(raw)) return bad('只支持纯文本 UTF-8 HTML 文件');
  if (Buffer.byteLength(raw, 'utf8') > MAX_HTML_BYTES) return bad('HTML 文件不能超过 2 MiB');
  return { ok: true, value: raw };
};

export const validateTabFile = (body: unknown): Valid<HtmlTabFile> => {
  const input = asRecord(body);
  const filename = validateFilename(input.filename);
  if (!filename.ok) return filename;
  const html = validateHtml(input.html);
  if (!html.ok) return html;
  return { ok: true, value: { filename: filename.value, html: html.value } };
};

export const validateTabUpload = (body: unknown): Valid<HtmlTabUpload> => {
  const input = asRecord(body);
  const name = validateTabName(input.name);
  if (!name.ok) return name;
  const file = validateTabFile(input);
  if (!file.ok) return file;
  return { ok: true, value: { name: name.value, ...file.value } };
};
