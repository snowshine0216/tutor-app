import { parseTaskJson, type TaskSection } from './api';

type ReorderReply = { sectionId: string | null; orderedIds: string[] };

export type SectionApi = {
  postSection: (name: string, id?: string) => Promise<TaskSection>;
  patchSection: (id: string, name: string) => Promise<TaskSection>;
  deleteSection: (id: string) => Promise<{ deleted: true }>;
  putTaskOrder: (sectionId: string | null, orderedIds: readonly string[], movedId?: string) => Promise<ReorderReply>;
};

const postSection = async (name: string, id?: string) =>
  parseTaskJson<TaskSection>(await fetch('/api/task-sections', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(id ? { id, name } : { name }),
  }));

const patchSection = async (id: string, name: string) =>
  parseTaskJson<TaskSection>(await fetch(`/api/task-sections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  }));

const deleteSection = async (id: string) =>
  parseTaskJson<{ deleted: true }>(await fetch(`/api/task-sections/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  }));

const putTaskOrder = async (sectionId: string | null, orderedIds: readonly string[], movedId?: string) =>
  parseTaskJson<ReorderReply>(await fetch('/api/tasks/order', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(movedId !== undefined ? { sectionId, orderedIds, movedId } : { sectionId, orderedIds }),
  }));

export const defaultSectionApi: SectionApi = { postSection, patchSection, deleteSection, putTaskOrder };
