import { describe, it, expect } from 'vitest';
import { APP_NAME } from './index';

describe('shared package', () => {
  it('exports the app name', () => {
    expect(APP_NAME).toBe('喵老师');
  });
});
