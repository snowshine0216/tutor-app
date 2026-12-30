import { useEffect, useRef, useState, type RefObject } from 'react';
import type { LearnerProfile } from '@tutor/shared';
import { getSettings, putSettings, type Settings as S, type SettingsResponse } from '../api';
import { useTutor } from '../tutor';
import { CacheSection } from '../settings/CacheSection';
import { PushToTalkSection } from '../settings/PushToTalkSection';
import { DiaryMediaSection } from '../settings/DiaryMediaSection';
import { OffsiteSection } from '../settings/OffsiteSection';
import { HtmlTabsSection } from '../settings/HtmlTabsSection';
import { BrainSlot } from '../settings/BrainSlot';
import { ProfileFields } from '../settings/ProfileFields';
import { blurSends, confirmSave, failSave, startField, startSave, type FieldSave } from '../settings/field-save';
import { saveErrorText } from '../settings/save-error';
import { speedLabel, toNumber } from '../settings/form';

type ProfileField = keyof LearnerProfile;
type Status = { kind: 'idle' | 'saved' | 'error'; text?: string; field?: ProfileField; savedField?: ProfileField };
type NumKey = 'dailyLimitMin' | 'fxRate' | 'monthlyBudgetCny';
type SettingsRequests = Partial<Record<keyof S, symbol>>;

const SAVED = '已保存，马上生效';
const PROFILE_LABELS: Record<ProfileField, string> = { grade: '年级', age: '年龄', textbook: '教材', learnerNote: '老师要知道的事' };
const TUTOR_KEYS = new Set<keyof S>(['uiLang', 'tutorName', 'childName', 'readAloud', 'grade', 'pushToTalk']);

const savedStatus = (status: Status, keys: readonly (keyof S)[], field?: ProfileField): Status =>
  field && status.kind === 'error' && (!status.field || !keys.includes(status.field))
    ? { ...status, savedField: field } : { kind: 'saved', text: SAVED };

const profileFieldStatus = (status: Status, field: ProfileField, text: string): Status => {
  if (text) return { kind: 'error', text, field };
  return status.field === field ? { kind: 'idle' } : status;
};

const pickSettings = (saved: S, keys: readonly (keyof S)[]): Partial<S> =>
  Object.fromEntries(keys.map((key) => [key, saved[key]])) as Partial<S>;

// Concurrent saves each return a full snapshot, which can contain older values for other fields.
const settingsRequest = (latest: RefObject<SettingsRequests>, patch: Partial<S>, field?: ProfileField) => {
  const keys = Object.keys(patch) as Array<keyof S>;
  const id = Symbol();
  latest.current = { ...latest.current, ...Object.fromEntries(keys.map((key) => [key, id])) };
  const isLatest = (key: keyof S) => latest.current[key] === id;
  const savedKeys = () => keys.filter(isLatest);
  return { obsolete: () => (field ? !isLatest(field) : savedKeys().length === 0), savedKeys };
};

const saveError = (e: unknown, field?: ProfileField): Status =>
  ({ kind: 'error', text: saveErrorText(e), field });

const applySaved = (saved: S, keys: readonly (keyof S)[], setSpeed: (v: number) => void, applyTutor: (s: Partial<S>) => void) => {
  const updated = pickSettings(saved, keys);
  if (keys.includes('speed')) setSpeed(saved.speed);
  if (keys.some((k) => TUTOR_KEYS.has(k))) applyTutor(updated);
  return updated;
};

const SettingsHeading = ({ status }: { status: Status }) => (
  <>
    <h2>设置</h2>
    <p className={status.kind === 'error' ? 'bad' : 'note'} aria-live="polite">{status.text ?? '修改后自动保存，马上生效，不用重启。'}</p>
    {status.savedField && <p className="note" role="status">{PROFILE_LABELS[status.savedField]}{SAVED}</p>}
  </>
);

const NumberField = ({ label, value, step, onSave }: { label: string; value: number; step: string; onSave: (n: number | null) => void }) => {
  const [raw, setRaw] = useState(String(value));
  useEffect(() => setRaw(String(value)), [value]);
  return <label>{label}<input inputMode="decimal" step={step} value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={() => onSave(toNumber(raw))} /></label>;
};

const TextField = ({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => Promise<boolean | undefined> | void }) => {
  const [raw, setRaw] = useState(value);
  const slot = useRef<FieldSave<string>>(startField(value));
  useEffect(() => {
    setRaw(value);
    if (slot.current.pending === undefined && !slot.current.unconfirmed) slot.current = { ...slot.current, confirmed: value };
  }, [value]);
  const onBlur = async () => {
    if (slot.current.pending === raw || !blurSends(slot.current, raw)) return;
    slot.current = startSave(slot.current, raw);
    const saved = await onSave(raw);
    if (saved === true) slot.current = confirmSave(slot.current, raw, raw);
    if (saved === false) slot.current = failSave(slot.current, raw);
  };
  return <label>{label}<input value={raw} maxLength={20} onChange={(e) => setRaw(e.target.value)} onBlur={() => { void onBlur(); }} /></label>;
};

const voiceGroups = (voices: SettingsResponse['voices']) => ({
  zh: voices.filter((v) => v.lang === 'zh'),
  en: voices.filter((v) => v.lang === 'en'),
});

const FeesSection = ({ s, saveNum }: { s: S; saveNum: (k: NumKey) => (n: number | null) => void }) => (
  <>
    <h3>费用</h3>
    <div className="row">
      <NumberField label="汇率（1 美元 = ? 元）" value={s.fxRate} step="0.01" onSave={saveNum('fxRate')} />
      <NumberField label="每月预算提醒（元，0 = 关闭）" value={s.monthlyBudgetCny} step="10" onSave={saveNum('monthlyBudgetCny')} />
    </div>
  </>
);

const VideoDemoSection = ({ checked, onToggle }: { checked: boolean; onToggle: (v: boolean) => void }) => (
  <>
    <h3>视频小演示</h3>
    <label className="row">
      <input type="checkbox" checked={checked} onChange={(e) => onToggle(e.target.checked)} />
      打开后，检查作业、练一练和拍照读题的讲解下面会出现“生成 5 秒小演示”（每个约 ¥1.50，480P）。关着时不会生成任何视频。
    </label>
  </>
);

const ExtraSections = () => <><HtmlTabsSection /><OffsiteSection /></>;
export const Settings = () => {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [speed, setSpeed] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const tutor = useTutor();
  const latest = useRef<SettingsRequests>({});
  useEffect(() => {
    getSettings().then((d) => { setData(d); setSpeed(d.settings.speed); }).catch(() => setStatus({ kind: 'error', text: '连不上后端' }));
  }, []);

  const save = async (patch: Partial<S>, field?: ProfileField) => {
    const request = settingsRequest(latest, patch, field);
    try {
      const { settings } = await putSettings(patch);
      if (request.obsolete()) return true;
      const savedKeys = request.savedKeys();
      const updated = applySaved(settings, savedKeys, setSpeed, tutor.applySettings);
      setData((d) => d && { ...d, settings: { ...d.settings, ...updated } });
      setStatus((current) => savedStatus(current, savedKeys, field));
      return true;
    } catch (e) {
      if (request.obsolete()) return;
      setStatus(saveError(e, field));
      return false;
    }
  };
  const saveNum = (k: NumKey) => (n: number | null) =>
    n === null ? setStatus({ kind: 'error', text: '请输入数字' }) : n !== data?.settings[k] && save({ [k]: n });

  if (!data) return <section className="card"><h2>设置</h2><p className="note">{status.text ?? '加载中…'}</p></section>;
  const s = data.settings;
  const groups = voiceGroups(data.voices);

  return (
    <section className="card settings">
      <SettingsHeading status={status} />

      <h3>模型</h3>
      <BrainSlot title="批改作业（看照片）" hint="读孩子的手写答案。准确最重要；可以在「识别测试」里比较。" value={s.grading}
        models={data.models} efforts={data.efforts} fx={s.fxRate} onChange={(grading) => save({ grading })} />
      <BrainSlot title="出题和讲解" hint="生成练习题和讲解；算术题由计算器复核，所以可以用便宜快速的设置。" value={s.practice}
        models={data.models} efforts={data.efforts} fx={s.fxRate} onChange={(practice) => save({ practice })} />

      <h3>声音</h3>
      <div className="row">
        <label>朗读声音
          <select value={s.readAloud} onChange={(e) => save({ readAloud: e.target.value as 'doubao' | 'browser' })}>
            <option value="doubao">豆包（好听，每句新话约 ¥0.05–0.10，重复的话免费）</option>
            <option value="browser">浏览器（免费，声音生硬）</option>
          </select>
        </label>
        <label>老师的声音
          <select value={s.voice} onChange={(e) => save({ voice: e.target.value })}>
            <optgroup label="中文">{groups.zh.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</optgroup>
            <optgroup label="English">{groups.en.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</optgroup>
          </select>
        </label>
        <label className="grow">语速 {speedLabel(speed)}
          <input type="range" min={-50} max={100} step={5} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}
            onPointerUp={() => speed !== s.speed && save({ speed })} onKeyUp={() => speed !== s.speed && save({ speed })} />
        </label>
      </div>

      <h3>孩子和老师</h3>
      <div className="row">
        <TextField label="孩子的名字" value={s.childName} onSave={(childName) => save({ childName })} />
        <TextField label="老师的名字" value={s.tutorName} onSave={(tutorName) => save({ tutorName })} />
        <label>界面语言
          <select value={s.uiLang} onChange={(e) => save({ uiLang: e.target.value as S['uiLang'] })}>
            <option value="zh">中文</option><option value="en">English</option>
          </select>
        </label>
        <NumberField label="每天时长（分钟，0 = 不限）" value={s.dailyLimitMin} step="5" onSave={saveNum('dailyLimitMin')} />
      </div>
      <ProfileFields settings={s} grades={data.grades} onSave={save} onError={(field, text) => setStatus((current) => profileFieldStatus(current, field, text))} />

      <PushToTalkSection checked={s.pushToTalk} onToggle={(pushToTalk) => save({ pushToTalk })} />
      <VideoDemoSection checked={s.videoDemos} onToggle={(videoDemos) => save({ videoDemos })} />
      <DiaryMediaSection settings={s} onSave={save} onError={(text) => setStatus({ kind: 'error', text })} />
      <CacheSection enabled={s.cacheGrading} onToggle={(cacheGrading) => save({ cacheGrading })} />

      <FeesSection s={s} saveNum={saveNum} />
      <ExtraSections />
    </section>
  );
};
