import { useCallback, useEffect, useState } from 'react';
import {
  ApiError, deleteFixture, getLabStats, getModels, getSettings, listFixtures, runLab,
  type Fixture, type LabResponse, type ModelInfo, type Stat, type Subject,
} from '../api';
import { shrinkPhoto, type Photo } from '../photo';
import { sameChoice, toggleChoice, type Choice, type Effort } from '../lab/view';
import { EFFORT_ZH, Items, Summary, colName } from '../lab/LabTables';
import { TruthEditor } from '../lab/TruthEditor';
import { PhotoPick } from '../components/PhotoPick';
import { Fixtures } from '../lab/Fixtures';

const EFFORTS: readonly Effort[] = ['off', 'low', 'medium', 'high'];
const DEFAULT_CHOICES: Choice[] = [{ provider: 'qwen', effort: 'low' }, { provider: 'deepseek', effort: 'low' }];

const errorText = (e: unknown) =>
  e instanceof ApiError ? `出错了：${e.body.code ?? e.status}${e.body.missing ? `（.env 里设置 ${e.body.missing}）` : ''}` : '连不上后端';

const Picker = ({ models, choices, onToggle }: { models: ModelInfo[]; choices: Choice[]; onToggle: (c: Choice) => void }) => (
  <fieldset className="picker">
    <legend>选择模型和思考强度（可多选，同时运行）</legend>
    {models.map((m) => (
      <div key={m.id} className="row">
        <b className="mname">{m.label}</b>
        {EFFORTS.map((effort) => {
          const c = { provider: m.id, effort };
          return (
            <label key={effort} className={m.available ? 'chip' : 'chip off'}>
              <input type="checkbox" disabled={!m.available} checked={choices.some((x) => sameChoice(x, c))} onChange={() => onToggle(c)} />
              {EFFORT_ZH[effort]}
            </label>
          );
        })}
        {!m.available && <span className="note">在 .env 里设置 {m.missing}</span>}
      </div>
    ))}
  </fieldset>
);

export const Lab = () => {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [choices, setChoices] = useState<Choice[]>(DEFAULT_CHOICES);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [subject, setSubject] = useState<Subject>('auto');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LabResponse | null>(null);
  const [error, setError] = useState('');
  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [stats, setStats] = useState<Stat[]>([]);
  const [fx, setFx] = useState(7.1);

  const refresh = useCallback(() => {
    listFixtures().then((r) => setFixtures(r.fixtures)).catch(() => undefined);
    getLabStats().then((r) => setStats(r.stats)).catch(() => undefined);
  }, []);
  useEffect(() => {
    getModels().then((r) => setModels(r.models)).catch((e) => setError(errorText(e)));
    getSettings().then((r) => setFx(r.settings.fxRate)).catch(() => undefined);
    refresh();
  }, [refresh]);

  const onFile = async (f?: File) => {
    if (!f) return;
    setResult(null);
    setPhoto(await shrinkPhoto(f));
  };
  const go = async (req: Parameters<typeof runLab>[0]) => {
    if (!choices.length) return;
    setBusy(true); setError('');
    try { setResult(await runLab(req)); refresh(); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  const run = () => photo && go({ image: photo.base64, mime: photo.mime, subject, runs: choices });
  const runFixture = (fixtureId: string) => { setPhoto(null); go({ fixtureId, runs: choices }); };
  const remove = async (id: string) => {
    if (!window.confirm('删除这份标准答案和照片？')) return;
    await deleteFixture(id).catch(() => undefined);
    refresh();
  };

  return (
    <section className="card lab">
      <h2>识别测试</h2>
      <p className="note">同一张作业照片同时交给几个模型，比较读得准不准、快不快、花多少钱。读法不一致的题会标红。</p>
      <div className="row">
        <PhotoPick onFile={onFile} camera="拍照" library="从相册选" primary={false} />
        <select value={subject} onChange={(e) => setSubject(e.target.value as Subject)} aria-label="科目">
          <option value="auto">自动判断科目</option><option value="math">数学</option><option value="chinese">语文</option><option value="english">英语</option>
        </select>
        <button className="btn pri" disabled={!photo || !choices.length || busy} onClick={run}>{busy ? '识别中…' : '开始识别'}</button>
      </div>
      {photo && <img className="preview" src={photo.dataUrl} alt="作业照片预览" />}
      <Picker models={models} choices={choices} onToggle={(c) => setChoices((cs) => toggleChoice(cs, c))} />
      {error && <p className="bad" role="alert">{error}</p>}
      {result && (
        <>
          <h3>结果</h3>
          <Summary cols={result.columns} models={models} fx={fx} />
          <h3>逐题对比{result.disagree.length ? `（${result.disagree.length} 题不一致）` : '（全部一致）'}</h3>
          <Items cols={result.columns} models={models} disagree={result.disagree} />
          {photo && !result.fixtureId && (
            <TruthEditor key={result.runId} result={result} photo={photo} subject={subject}
              labels={result.columns.map((c) => colName(c, models))} onSaved={refresh} />
          )}
        </>
      )}
      <Fixtures fixtures={fixtures} stats={stats} models={models} fx={fx} busy={busy} onRun={runFixture} onDelete={remove} />
    </section>
  );
};
