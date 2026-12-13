// Parent settings (SPEC §4.3): schema, defaults, validated patching. Pure.
import { z } from 'zod';
import { DEFAULT_BRAIN } from '../brain/defaults';

// Curated Seeduplex voices (docs/6561/1257544, S2S full-duplex); no cartoon characters (CLAUDE.md).
export const VOICES = [
  { id: 'zh_female_vv_uranus_bigtts', label: 'Vivi 2.0', lang: 'zh' },
  { id: 'zh_female_xiaohe_uranus_bigtts', label: '小何 2.0', lang: 'zh' },
  { id: 'zh_male_m191_uranus_bigtts', label: '云舟 2.0', lang: 'zh' },
  { id: 'zh_male_taocheng_uranus_bigtts', label: '小天 2.0', lang: 'zh' },
  { id: 'zh_female_xiaoxue_uranus_bigtts', label: '儿童绘本 2.0', lang: 'zh' },
  { id: 'zh_female_yingyujiaoxue_uranus_bigtts', label: 'Tina老师 2.0', lang: 'zh' },
  { id: 'zh_female_wenroumama_uranus_bigtts', label: '温柔妈妈 2.0', lang: 'zh' },
  { id: 'zh_female_linjianvhai_uranus_bigtts', label: '邻家女孩 2.0', lang: 'zh' },
  { id: 'en_female_dacey_uranus_bigtts', label: 'Dacey', lang: 'en' },
  { id: 'en_female_stokie_uranus_bigtts', label: 'Stokie', lang: 'en' },
  { id: 'en_male_tim_uranus_bigtts', label: 'Tim', lang: 'en' },
] as const;

const VOICE_IDS = VOICES.map((v) => v.id) as [string, ...string[]];
const brainChoice = z.strictObject({ provider: z.enum(['deepseek', 'qwen']), effort: z.enum(['off', 'low', 'medium', 'high']) });

const FIELDS = {
  grading: brainChoice,
  practice: brainChoice,
  voice: z.enum(VOICE_IDS),
  speed: z.number().int().min(-50).max(100),
  childName: z.string().trim().max(20),
  tutorName: z.string().trim().min(1).max(20),
  uiLang: z.enum(['zh', 'en']),
  dailyLimitMin: z.number().int().min(0).max(600),
  fxRate: z.number().gt(0).max(100),
  monthlyBudgetCny: z.number().min(0).max(100000),
  cacheGrading: z.boolean(),
  videoDemos: z.boolean(), // 视频小演示: priced 5 s clips may be made on a tap or when asked by voice (B2)
  readAloud: z.enum(['doubao', 'browser']), // 豆包 voice (≈¥0.05–0.10 per new sentence, cached) or the free browser voice
};

export const settingsSchema = z.strictObject(FIELDS);
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  grading: DEFAULT_BRAIN.grading, practice: DEFAULT_BRAIN.practice,
  voice: 'zh_female_vv_uranus_bigtts', speed: -10,
  childName: '', tutorName: '喵老师', uiLang: 'zh', dailyLimitMin: 0, fxRate: 7.1, monthlyBudgetCny: 0,
  cacheGrading: false, readAloud: 'doubao', videoDemos: false,
};

export type PatchResult = { ok: true; settings: Settings } | { ok: false; fields: Record<string, string> };

const fieldErrors = (issues: readonly z.core.$ZodIssue[]): Record<string, string> =>
  Object.fromEntries(issues.map((i) => [String(i.path[0] ?? (i.code === 'unrecognized_keys' ? i.keys.join(',') : '_')), i.message]));

export const applyPatch = (current: Settings, patch: unknown): PatchResult => {
  const parsed = settingsSchema.partial().safeParse(patch);
  return parsed.success ? { ok: true, settings: { ...current, ...parsed.data } } : { ok: false, fields: fieldErrors(parsed.error.issues) };
};

// Stored JSON may be old or partly invalid: keep each field that still validates, default the rest.
export const fromStored = (stored: unknown): Settings => {
  const obj = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {};
  const keep = (Object.keys(FIELDS) as Array<keyof Settings>).flatMap((k) => {
    const r = FIELDS[k].safeParse(obj[k]);
    return r.success ? [[k, r.data] as const] : [];
  });
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(keep) };
};
