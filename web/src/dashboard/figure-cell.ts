// figure.display (pure): what a 答题记录 row shows for the picture of its question. Text-only rows show nothing.
import type { AttemptRow } from '../api';

export const RETENTION_NOTE = '配图只保存在这台电脑上，和这条记录放在一起。删除记录时配图会一起删除；清除调用记录不会删除配图。';
export const MISSING_LABEL = '配图缺失 · 请补充原图';

type Occurrence = { scope: string; occ: number };
type FigureCellModel =
  | { kind: 'none' }
  | { kind: 'image'; url: string; alt: string; zoomLabel: string; closeLabel: string }
  | { kind: 'missing'; label: string; attachLabel: string; occurrence?: Occurrence };

// failedUrl: an image the browser could not load (the file is gone or altered on the server); that row shows the gap
// instead of a broken picture, and the refreshed list supplies the occurrence needed to reattach it (T107 review #13).
export const figureCell = (row: Pick<AttemptRow, 'question' | 'figure'>, failedUrl?: string): FigureCellModel => {
  const f = row.figure;
  if (f?.available && f.url && f.url === failedUrl) return { kind: 'missing', label: MISSING_LABEL, attachLabel: `补充原图：${row.question}`, occurrence: f.occurrence };
  if (f?.available && f.url) return { kind: 'image', url: f.url, alt: `配图：${row.question}`, zoomLabel: `放大配图：${row.question}`, closeLabel: '关闭' };
  if (f?.missing) return { kind: 'missing', label: MISSING_LABEL, attachLabel: `补充原图：${row.question}`, occurrence: f.occurrence };
  return { kind: 'none' };
};

// FIGURES_ENABLED off: a row is shown exactly as before the figure feature, with no figure data (T108).
export const figureRows = (enabled: boolean, rows: readonly AttemptRow[]): readonly AttemptRow[] =>
  enabled ? rows : rows.map(({ figure: _figure, ...rest }) => rest);

// The retention note is only worth showing when the list has a picture or a gap in it.
export const showRetention = (rows: readonly Pick<AttemptRow, 'question' | 'figure'>[]): boolean => rows.some((r) => figureCell(r).kind !== 'none');
