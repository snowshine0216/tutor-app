import type { FormRequest } from './form';

export const persistForm = async (
  waitForTask: (id: string) => Promise<boolean>,
  send: (request: FormRequest) => Promise<unknown>,
  request: FormRequest,
  id?: string,
): Promise<'blocked' | 'saved'> => {
  if (id && !await waitForTask(id)) return 'blocked';
  await send(request);
  return 'saved';
};
