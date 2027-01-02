// Parent settings (SPEC §4.3): schema, defaults, validated patching. Pure.
import { z } from 'zod';
import {
  AGE_MAX, AGE_MIN, charCount, DEFAULT_LEARNER_PROFILE, DIARY_PHOTO_LIMIT, DIARY_VIDEO_LIMIT, DIARY_VIDEO_MB_LIMIT,
  GRADE_PACKS, LEARNER_NOTE_MAX, TEXTBOOK_FORBIDDEN, TEXTBOOK_MAX, type GradePack,
} from '@tutor/shared';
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

const gradeField = (packs: readonly GradePack[]) => {
  const ids = new Set(packs.map((p) => p.id));
  return z.string().refine((id) => ids.has(id), { message: 'unknown grade' });
};

const textbookField = z.string().trim()
  .min(1, { message: '教材不能为空' })
  .refine((s) => charCount(s) <= TEXTBOOK_MAX, { message: `教材最多 ${TEXTBOOK_MAX} 个字` })
  .refine((s) => !TEXTBOOK_FORBIDDEN.test(s), { message: '教材不能包含换行或引号' });

const learnerNoteField = z.string().trim()
  .refine((s) => charCount(s) <= LEARNER_NOTE_MAX, { message: `老师要知道的事最多 ${LEARNER_NOTE_MAX} 个字` });

const STATIC_FIELDS = {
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
  cacheGrading: z.boolean(), videoDemos: z.boolean(), readAloud: z.enum(['doubao', 'browser']), pushToTalk: z.boolean(), // 缓存 / 视频小演示 / 朗读 / 按住说话
  diaryMaxPhotos: z.number().int().min(DIARY_PHOTO_LIMIT.min).max(DIARY_PHOTO_LIMIT.max),
  diaryMaxVideos: z.number().int().min(DIARY_VIDEO_LIMIT.min).max(DIARY_VIDEO_LIMIT.max),
  diaryMaxVideoMb: z.number().int().min(DIARY_VIDEO_MB_LIMIT.min).max(DIARY_VIDEO_MB_LIMIT.max),
};

const fieldsFor = (packs: readonly GradePack[]) => ({
  ...STATIC_FIELDS,
  grade: gradeField(packs),
  age: z.number().int().min(AGE_MIN).max(AGE_MAX),
  textbook: textbookField,
  learnerNote: learnerNoteField,
});

const FIELDS = fieldsFor(GRADE_PACKS);

export const settingsSchema = z.strictObject(FIELDS);
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  grading: DEFAULT_BRAIN.grading, practice: DEFAULT_BRAIN.practice,
  voice: 'zh_female_vv_uranus_bigtts', speed: -10,
  childName: '', tutorName: '喵老师',
  ...DEFAULT_LEARNER_PROFILE,
  uiLang: 'zh', dailyLimitMin: 0, fxRate: 7.1, monthlyBudgetCny: 0,
  cacheGrading: false, readAloud: 'doubao', videoDemos: false, pushToTalk: true,
  diaryMaxPhotos: DIARY_PHOTO_LIMIT.default,
  diaryMaxVideos: DIARY_VIDEO_LIMIT.default,
  diaryMaxVideoMb: DIARY_VIDEO_MB_LIMIT.default,
};

export type PatchResult = { ok: true; settings: Settings } | { ok: false; fields: Record<string, string> };

const fieldErrors = (issues: readonly z.core.$ZodIssue[]): Record<string, string> =>
  Object.fromEntries(issues.map((i) => [String(i.path[0] ?? (i.code === 'unrecognized_keys' ? i.keys.join(',') : '_')), i.message]));

export const applyPatch = (current: Settings, patch: unknown, packs: readonly GradePack[] = GRADE_PACKS): PatchResult => {
  const schema = packs === GRADE_PACKS ? settingsSchema : z.strictObject(fieldsFor(packs));
  const parsed = schema.partial().safeParse(patch);
  return parsed.success ? { ok: true, settings: { ...current, ...parsed.data } } : { ok: false, fields: fieldErrors(parsed.error.issues) };
};

// Stored JSON may be old or partly invalid: keep each field that still validates, default the rest.
export const fromStored = (stored: unknown, packs: readonly GradePack[] = GRADE_PACKS): Settings => {
  const fields = packs === GRADE_PACKS ? FIELDS : fieldsFor(packs);
  const obj = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {};
  const keep = (Object.keys(fields) as Array<keyof Settings>).flatMap((k) => {
    const r = fields[k].safeParse(obj[k]);
    return r.success ? [[k, r.data] as const] : [];
  });
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(keep) };
};
