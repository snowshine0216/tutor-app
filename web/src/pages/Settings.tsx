import { useEffect, useState } from 'react';
import { ApiError, getSettings, putSettings, type Settings as S, type SettingsResponse } from '../api';
import { useTutor } from '../tutor';
import { CacheSection } from '../settings/CacheSection';
import { OffsiteSection } from '../settings/OffsiteSection';
import { BrainSlot } from '../settings/BrainSlot';
import { speedLabel, toNumber } from '../settings/form';

type Status = { kind: 'idle' | 'saved' | 'error'; text?: string };
type NumKey = 'dailyLimitMin' | 'fxRate' | 'monthlyBudgetCny';

const NumberField = ({ label, value, step, onSave }: { label: string; value: number; step: string; onSave: (n: number | null) => void }) => {
  const [raw, setRaw] = useState(String(value));
  useEffect(() => setRaw(String(value)), [value]);
  return <label>{label}<input inputMode="decimal" step={step} value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={() => onSave(toNumber(raw))} /></label>;
};

const TextField = ({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => void }) => {
  const [raw, setRaw] = useState(value);
  useEffect(() => setRaw(value), [value]);
  return <label>{label}<input value={raw} maxLength={20} onChange={(e) => setRaw(e.target.value)} onBlur={() => raw !== value && onSave(raw)} /></label>;
};

const FeesSection = ({ s, saveNum }: { s: S; saveNum: (k: NumKey) => (n: number | null) => void }) => (
  <>
    <h3>费用</h3>
    <div className="row">
      <NumberField label="汇率（1 美元 = ? 元）" value={s.fxRate} step="0.01" onSave={saveNum('fxRate')} />
      <NumberField label="每月预算提醒（元，0 = 关闭）" value={s.monthlyBudgetCny} step="10" onSave={saveNum('monthlyBudgetCny')} />
    </div>
  </>
);

export const Settings = () => {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [speed, setSpeed] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const tutor = useTutor();

  useEffect(() => {
    getSettings().then((d) => { setData(d); setSpeed(d.settings.speed); }).catch(() => setStatus({ kind: 'error', text: '连不上后端' }));
  }, []);

  const save = async (patch: Partial<S>) => {
    try {
      const { settings } = await putSettings(patch);
      setData((d) => d && { ...d, settings });
      setSpeed(settings.speed);
      tutor.applySettings(settings);
      setStatus({ kind: 'saved', text: '已保存，马上生效' });
    } catch (e) {
      const fields = e instanceof ApiError ? (e.body as { fields?: Record<string, string> }).fields : undefined;
      setStatus({ kind: 'error', text: fields ? `没保存：${Object.keys(fields).join('、')} 的值不对` : '保存失败' });
      setData((d) => d && { ...d }); // re-render inputs from the last saved values
    }
  };
  const saveNum = (k: NumKey) => (n: number | null) =>
    n === null ? setStatus({ kind: 'error', text: '请输入数字' }) : n !== data?.settings[k] && save({ [k]: n });

  if (!data) return <section className="card"><h2>设置</h2><p className="note">{status.text ?? '加载中…'}</p></section>;
  const s = data.settings;
  const voices = (lang: 'zh' | 'en') => data.voices.filter((v) => v.lang === lang);

  return (
    <section className="card settings">
      <h2>设置</h2>
      <p className={status.kind === 'error' ? 'bad' : 'note'} aria-live="polite">{status.text ?? '修改后自动保存，马上生效，不用重启。'}</p>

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
            <optgroup label="中文">{voices('zh').map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</optgroup>
            <optgroup label="English">{voices('en').map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</optgroup>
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

      <h3>视频小演示</h3>
      <label className="row">
        <input type="checkbox" checked={s.videoDemos} onChange={(e) => save({ videoDemos: e.target.checked })} />
        打开后，检查作业、练一练和拍照读题的讲解下面会出现“生成 5 秒小演示”（每个约 ¥1.50，480P）{tutor.followup ? '，在聊一聊里也可以说“做个小视频”。' : '。'}关着时不会生成任何视频。
      </label>

      <CacheSection enabled={s.cacheGrading} onToggle={(cacheGrading) => save({ cacheGrading })} />

      <FeesSection s={s} saveNum={saveNum} />
      <OffsiteSection />
    </section>
  );
};
