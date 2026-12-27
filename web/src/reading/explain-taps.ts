import { call } from '../api';

export const reportExplanation = (id: string, n: number): void => {
  void call('/api/read/explained', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, n }), keepalive: true,
  }).catch(() => undefined);
};
