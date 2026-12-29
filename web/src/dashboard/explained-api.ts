import type { Subject } from '@tutor/shared';
import { call, type Page } from '../api';
import { toSearch, type Query } from '../list/query';

export type ExplainedQuestion = { id: number; question: string; subject: Subject; day: string; count: number };

export const getExplained = (filters: Query, page: number) =>
  call<Page<ExplainedQuestion>>('/api/explained?' + toSearch({ ...filters, page: String(page) }));

export const deleteExplained = (id: number) => call<{ deleted: true }>('/api/explained/' + id, { method: 'DELETE' });
