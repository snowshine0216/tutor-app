// Filter fields of the two model-call lists (D34), from the facets the server reports.
import { purposeLabel } from '../trace/view';
import type { Field } from './ListControls';

export const CALL_KEYS = ['from', 'to', 'purpose', 'model', 'kind', 'ok'] as const;

export const callFields = (f: { models: string[]; purposes: string[] }): Field[] => [
  { key: 'from', label: '从', type: 'date' },
  { key: 'to', label: '到', type: 'date' },
  { key: 'purpose', label: '用途', type: 'select', options: f.purposes.map((p) => [p, purposeLabel(p)] as const) },
  { key: 'model', label: '模型', type: 'select', options: f.models.map((m) => [m, m] as const) },
  { key: 'kind', label: '类型', type: 'select', options: [['brain', '文字 / 看图'], ['voice', '语音'], ['video', '视频']] },
  { key: 'ok', label: '结果', type: 'select', options: [['true', '成功'], ['false', '失败']] },
];
