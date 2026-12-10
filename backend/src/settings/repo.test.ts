import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { loadSettings, saveSettings } from './repo';
import { DEFAULT_SETTINGS } from './schema';

describe('settings repo', () => {
  it('returns defaults on a fresh DB and round-trips a save', () => {
    const db = openDb(':memory:');
    expect(loadSettings(db)).toEqual(DEFAULT_SETTINGS);
    saveSettings(db, { ...DEFAULT_SETTINGS, speed: 5 });
    saveSettings(db, { ...DEFAULT_SETTINGS, speed: 6 });
    expect(loadSettings(db).speed).toBe(6);
  });
});
