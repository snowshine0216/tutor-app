import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, VOICES, applyPatch, fromStored } from './schema';

describe('settings defaults (SPEC §4.3)', () => {
  it('matches the spec table', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      grading: { provider: 'qwen', effort: 'low' }, practice: { provider: 'deepseek', effort: 'low' },
      voice: 'zh_female_vv_uranus_bigtts', speed: -10,
      childName: '', tutorName: '喵老师',
      grade: 'g1', age: 7, textbook: '人教版', learnerNote: '',
      uiLang: 'zh', dailyLimitMin: 0, fxRate: 7.1, monthlyBudgetCny: 0,
      cacheGrading: false, readAloud: 'doubao', videoDemos: false, pushToTalk: true,
      diaryMaxPhotos: 10, diaryMaxVideos: 5, diaryMaxVideoMb: 150,
    });
  });
  it('pushToTalk can be toggled and rejects non-boolean values', () => {
    expect(applyPatch(DEFAULT_SETTINGS, { pushToTalk: false })).toMatchObject({ ok: true, settings: { pushToTalk: false } });
    expect(applyPatch(DEFAULT_SETTINGS, { pushToTalk: 'yes' }).ok).toBe(false);
    expect(fromStored({ pushToTalk: 'bad' }).pushToTalk).toBe(true);
    expect(fromStored({}).pushToTalk).toBe(true);
  });
  it('read-aloud can be switched to the free browser voice', () => {
    expect(applyPatch(DEFAULT_SETTINGS, { readAloud: 'browser' })).toMatchObject({ ok: true, settings: { readAloud: 'browser' } });
    expect(applyPatch(DEFAULT_SETTINGS, { readAloud: 'robot' }).ok).toBe(false);
  });
  it('offers the 11 curated voices, Vivi first, none from cartoons', () => {
    expect(VOICES).toHaveLength(11);
    expect(VOICES[0]).toMatchObject({ id: 'zh_female_vv_uranus_bigtts', label: 'Vivi 2.0' });
    expect(VOICES.every((v) => v.id.endsWith('_uranus_bigtts'))).toBe(true);
  });
});

describe('applyPatch', () => {
  it('merges a valid partial change without touching the rest', () => {
    const r = applyPatch(DEFAULT_SETTINGS, { grading: { provider: 'deepseek', effort: 'high' }, speed: 20 });
    expect(r).toEqual({ ok: true, settings: { ...DEFAULT_SETTINGS, grading: { provider: 'deepseek', effort: 'high' }, speed: 20 } });
  });
  it('rejects invalid values with per-field errors and leaves settings unchanged', () => {
    const r = applyPatch(DEFAULT_SETTINGS, { speed: 500, fxRate: -1, voice: 'cartoon_pig', grading: { provider: 'claude', effort: 'off' } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.fields).sort()).toEqual(['fxRate', 'grading', 'speed', 'voice']);
  });
  it('rejects unknown fields', () => {
    expect(applyPatch(DEFAULT_SETTINGS, { apiKey: 'x' }).ok).toBe(false);
  });
  it('trims names; tutor name cannot be empty', () => {
    expect(applyPatch(DEFAULT_SETTINGS, { childName: '  小雨 ' })).toMatchObject({ ok: true, settings: { childName: '小雨' } });
    expect(applyPatch(DEFAULT_SETTINGS, { tutorName: '  ' }).ok).toBe(false);
  });
});

describe('fromStored', () => {
  it('fills missing fields with defaults and drops invalid stored values field by field', () => {
    expect(fromStored({ speed: 30, voice: 'gone_voice', extra: 1 })).toEqual({ ...DEFAULT_SETTINGS, speed: 30 });
  });
  it('defaults when nothing or garbage is stored', () => {
    expect(fromStored(null)).toEqual(DEFAULT_SETTINGS);
    expect(fromStored('nope')).toEqual(DEFAULT_SETTINGS);
  });
});
