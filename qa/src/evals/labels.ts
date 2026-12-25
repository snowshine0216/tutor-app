// Pure: the parent's label sheet for the judge's calibration (T53b, H2). Items come from a live practice run's replies
// and are shown as she would see them (after the app's own clean-up); the parent answers each criterion yes or no.
import { parse, stringify } from 'yaml';
import { cleanTip } from '@tutor/shared';
import { checkExplain } from './explain';
import { checkPractice } from './practice';
import type { PracticeRecorded } from './practice-jobs';
import type { RecordedCall } from './replies';
import type { BrainProviderId } from '../../../backend/src/brain/types';
import { CRITERIA, type RubricKind } from './rubric';

export type LabelItem = { id: string; kind: RubricKind; source: string; show: string };
export type Label = { item: string; criterion: string; answer: boolean | null };

export const lastText = (calls: readonly RecordedCall[]) => [...calls].reverse().find((c): c is Extract<RecordedCall, { text: string }> => 'text' in c)?.text ?? '';
const firstOf = <T>(xs: readonly T[], key: (x: T) => string) => xs.filter((x, k) => xs.findIndex((y) => key(y) === key(x)) === k);
const base = (id: string) => id.replace(/#\d+$/, '');
const tipOf = (raw: string) => { try { return cleanTip((JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as { tip?: unknown }).tip); } catch { return null; } };

const showPractice = (r: Extract<PracticeRecorded, { kind: 'practice' }>): string => {
  const raw = lastText(r.calls);
  const tip = tipOf(raw);
  const lines = checkPractice(r.practice, raw).items.map((it) => [
    `L${it.level}  ${it.q_zh || it.q_en}`, ...(it.q_zh && it.q_en && it.q_en !== it.q_zh ? [`    ${it.q_en}`] : []),
    ...(it.choices.length ? [`    选项：${it.choices.join(' / ')}`] : []), `    答案 ${it.answer}`,
    ...(it.hint_zh ? [`    提示：${it.hint_zh}`] : []),
  ].join('\n'));
  return [`技能：${r.practice.skill}`, ...(tip ? [`小提示：${tip.zh}${tip.examples.length ? `（例：${tip.examples.join('；')}）` : ''}`] : []), ...lines].join('\n');
};

const showExplain = (r: Extract<PracticeRecorded, { kind: 'explain' }>): string => {
  const it = r.explain.items[0];
  const e = checkExplain(r.explain, lastText(r.calls)).explanations[0] ?? {};
  return [`题目：${it.question}`, `她写的：${it.student || '（空白）'}`, `正确答案：${it.correct}`, `讲解：${e.explain_zh ?? '（没有）'}`, ...(e.hint_zh ? [`提示：${e.hint_zh}`] : [])].join('\n');
};

/** The first set of each skill and the first explanation of each sheet. */
export const labelItems = (recorded: readonly PracticeRecorded[]): LabelItem[] => {
  const practice = firstOf(recorded.filter((r) => r.kind === 'practice'), (r) => base(r.id));
  const explain = firstOf(recorded.filter((r) => r.kind === 'explain'), (r) => base(r.id));
  const pad = (n: number) => String(n + 1).padStart(2, '0');
  return [
    ...practice.map((r, k): LabelItem => ({ id: `p${pad(k)}`, kind: 'practice', source: r.id, show: showPractice(r as Extract<PracticeRecorded, { kind: 'practice' }>) })),
    ...explain.map((r, k): LabelItem => ({ id: `e${pad(k)}`, kind: 'explain', source: r.id, show: showExplain(r as Extract<PracticeRecorded, { kind: 'explain' }>) })),
  ];
};

const HEADER = (kinds: readonly RubricKind[]) => [
  '# 喵老师 练习题 / 讲解 标注表（T53b, H2）。每一项读 show，然后在 labels 里给每个问题填 yes 或 no（~ 表示还没填）。',
  '# 可以在 note 里写一句为什么。填好后告诉 Claude "labelled"。',
  ...kinds.flatMap((k) => CRITERIA[k].map((c) => `#   ${c.id}: ${c.zh}`)),
  '',
].join('\n');

export type SheetMeta = { generator: BrainProviderId; from: string };

export const renderSheet = (items: readonly LabelItem[], meta: SheetMeta = { generator: 'deepseek', from: '' }): string => HEADER(['practice', 'explain']) + stringify({
  ...meta,
  items: items.map((x) => ({ ...x, labels: Object.fromEntries(CRITERIA[x.kind].map((c) => [c.id, null])), note: '' })),
}, { nullStr: '~', lineWidth: 0 });

const answerOf = (v: unknown, where: string): boolean | null => {
  if (v === null || v === undefined) return null;
  if (v === true || v === 'yes') return true;
  if (v === false || v === 'no') return false;
  throw new Error(`${where}: answer yes or no (got ${String(v)})`);
};

export const readLabels = (text: string): Label[] => {
  const doc = parse(text) as { items?: { id: string; labels?: Record<string, unknown> }[] };
  return (doc.items ?? []).flatMap((x) => Object.entries(x.labels ?? {}).map(([criterion, v]) => ({ item: x.id, criterion, answer: answerOf(v, `${x.id} ${criterion}`) })));
};

type SheetDoc = { generator?: string; from?: string; items?: (LabelItem & { labels?: unknown; note?: unknown })[] };

/** The items to judge and the model that wrote them (the judge is the other family). */
export const readSheet = (text: string): SheetMeta & { items: LabelItem[] } => {
  const doc = parse(text) as SheetDoc;
  const generator = doc.generator === 'qwen' ? 'qwen' : 'deepseek';
  return { generator, from: doc.from ?? '', items: (doc.items ?? []).map(({ id, kind, source, show }) => ({ id, kind, source, show })) };
};
