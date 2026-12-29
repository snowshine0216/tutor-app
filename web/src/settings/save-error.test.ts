import { describe, expect, it } from 'vitest';
import { ApiError } from '../api';
import { saveErrorText } from './save-error';

describe('settings save error text', () => {
  it('PAGE: profile Chinese save errors stay as they are and other server text uses the old sentence', { meta: { guards: ['R364.37'] } }, () => {
    expect(saveErrorText(new ApiError(400, { fields: { textbook: '教材不能为空' } } as never))).toBe('教材不能为空');
    expect(saveErrorText(new ApiError(400, { fields: { learnerNote: '老师要知道的事最多 200 个字' } } as never))).toBe('老师要知道的事最多 200 个字');
    expect(saveErrorText(new ApiError(400, { fields: { fxRate: 'Too small: expected number to be >0' } } as never))).toBe('没保存：fxRate 的值不对');
    expect(saveErrorText(new ApiError(400, { fields: { age: 'Unrecognized key: "age"' } } as never))).toBe('没保存：age 的值不对');
    expect(saveErrorText(new Error('offline'))).toBe('保存失败');
  });
});
