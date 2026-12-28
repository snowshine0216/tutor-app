import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Entry } from '@tutor/shared';
import { deleteCustomPrompt, getSavedPrompts, getSettings, saveCustomPrompt, type AttemptRow, type SavedPrompt } from '../api';
import { practiceForSelection } from '../dashboard/selection';
import { useKept } from '../keep';
import { shrinkPhoto } from '../photo';
import {
  addUploadFiles, buildPracticePhotos, draftMatchesMistakes, gradingModelName, groupSavedPhotos,
  MAX_WORKSHEET_PHOTOS, PHOTO_READ_ERROR, type KeptPracticePhotos, type UploadedWorksheetPhoto, type WorksheetDraft,
} from './worksheet-photos';
import { WorksheetPhotosField } from './WorksheetPhotosField';
import './worksheet-options.css';

type Difficulty = 'basic' | 'medium' | 'challenge' | 'progressive';
const initial = { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true };
const labels: Record<keyof typeof initial, string> = {
  includeSummary: '知识点总结', includeHints: '解题方法提示', includeExamples: '示例讲解',
  usePitfalls: '结合知识库中的易错点', useMistakes: '参考孩子以前的错题', useMethods: '使用孩子熟悉的方法',
};

type Props = { close: () => void } & ({ entries: Entry[]; mistakes?: never } | { mistakes: AttemptRow[]; entries?: never });

export const WorksheetOptions = ({ entries = [], mistakes, close }: Props) => {
  const source = mistakes ? practiceForSelection(mistakes) : {
    subject: entries[0]?.subject, skill: '知识库综合练习', knowledgeIds: entries.map(k => k.id),
  };
  const labelsList = mistakes?.map(m => ({ id: m.id, topic: m.question })) ?? entries;
  const navigate = useNavigate();
  const [draft, setDraft] = useKept<WorksheetDraft | null>('worksheet.draft', null);
  const [, setKeptPhotos] = useKept<KeptPracticePhotos>('practice.photos', null);
  const restore = mistakes && draftMatchesMistakes(draft, mistakes) ? draft : null;
  const [count, setCount] = useState(restore?.count ?? Math.max(6, labelsList.length));
  const [difficulty, setDifficulty] = useState<Difficulty>(restore?.difficulty ?? 'progressive');
  const [requirements, setRequirements] = useState(restore?.requirements ?? '');
  const [options, setOptions] = useState(restore?.options ?? initial);
  const [savedList, setSavedList] = useState<SavedPrompt[]>([]);
  const [promptName, setPromptName] = useState('');
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [promptStatus, setPromptStatus] = useState('');
  const [tickedUrls, setTickedUrls] = useState<string[]>(restore?.tickedUrls ?? []);
  const [uploads, setUploads] = useState<UploadedWorksheetPhoto[]>(restore?.uploads ?? []);
  const [photoError, setPhotoError] = useState('');
  const [readingPhotos, setReadingPhotos] = useState(false);
  const [gradingModel, setGradingModel] = useState('');
  const uploadSeq = useRef(0);
  const photoGroups = useMemo(() => (mistakes ? groupSavedPhotos(mistakes) : []), [mistakes]);

  useEffect(() => {
    let active = true;
    getSavedPrompts().then(({ prompts }) => { if (active) setSavedList(prompts); }).catch(() => undefined);
    if (mistakes) {
      getSettings().then((res) => { if (active) setGradingModel(gradingModelName(res)); }).catch(() => undefined);
    }
    return () => { active = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTogglePhoto = (url: string) => {
    setPhotoError('');
    setTickedUrls((prev) => {
      if (prev.includes(url)) return prev.filter((u) => u !== url);
      return prev.length + uploads.length >= MAX_WORKSHEET_PHOTOS ? prev : [...prev, url];
    });
  };
  const handleUploadFiles = async (files: File[]) => {
    const remaining = MAX_WORKSHEET_PHOTOS - tickedUrls.length - uploads.length;
    setReadingPhotos(true);
    const res = await addUploadFiles(files, remaining, shrinkPhoto, () => `up-${Date.now()}-${++uploadSeq.current}`);
    setReadingPhotos(false);
    if (res.added.length) setUploads((prev) => [...prev, ...res.added]);
    setPhotoError(res.failed ? PHOTO_READ_ERROR : '');
  };
  const handleRemoveUpload = (id: string) => { setPhotoError(''); setUploads((prev) => prev.filter((u) => u.id !== id)); };
  const handleClose = () => { if (mistakes) setDraft(null); close(); };
  const submit = () => {
    if (!valid || !source) return;
    if (!mistakes) { navigate('/practice', { state: { ...source, count, difficulty, requirements, ...options } }); return; }
    setDraft({ selected: mistakes, count, difficulty, requirements, options, tickedUrls, uploads });
    const photos = buildPracticePhotos(photoGroups, tickedUrls, uploads);
    if (!photos.length) {
      setKeptPhotos(null);
      navigate('/practice', { state: { ...source, count, difficulty, requirements, ...options } });
      return;
    }
    const photoToken = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `wp-${Date.now()}-${Math.random()}`;
    setKeptPhotos({ token: photoToken, photos });
    navigate('/practice', { state: { ...source, count, difficulty, requirements, ...options, photoToken } });
  };

  const handleSavePrompt = async () => {
    const text = requirements.trim();
    const name = promptName.trim() || text.slice(0, 16);
    if (!text || savingPrompt) return;
    setSavingPrompt(true);
    setPromptStatus('');
    try {
      const saved = await saveCustomPrompt({ name, prompt: text, subject: source?.subject ?? '' });
      setSavedList((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setPromptName('');
      setPromptStatus(`已保存常用要求“${saved.name}”`);
    } catch {
      setPromptStatus('保存失败，请检查网络连接后重试。');
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleDeletePrompt = async (id: string) => {
    try {
      await deleteCustomPrompt(id);
      setSavedList((prev) => prev.filter((p) => p.id !== id));
    } catch {
      setPromptStatus('删除失败，请稍后重试。');
    }
  };

  const sameSubject = mistakes ? Boolean(source) : entries.length > 0 && entries.every(k => k.subject === entries[0].subject);
  const valid = sameSubject && count >= Math.max(1, entries.length) && count <= 50 && Number.isInteger(count);
  return <section className="worksheet-options" aria-label="生成练习单设置">
    <h3>生成练习单</h3>
    {mistakes ? <p>已选择 {mistakes.length} 道{mistakes.some((m) => m.added === 'saved') ? '题目' : '错题'}。取消参考以前的错题仍会保留本次选择。</p>
      : <p>已选择 {entries.length} 个知识点。每个知识点至少安排一道题。</p>}
    <ul>{labelsList.map(k => <li key={k.id}>{k.topic.length > 80 ? k.topic.slice(0, 80) + '…' : k.topic}</li>)}</ul>
    <form onSubmit={e => { e.preventDefault(); submit(); }}>
      <div className="worksheet-fields">
        <label>难度<select value={difficulty} onChange={e => setDifficulty(e.target.value as Difficulty)}>
          <option value="basic">基础</option><option value="medium">中等</option><option value="challenge">挑战</option><option value="progressive">由易到难</option>
        </select></label>
        <label>题目数量<input type="number" min={Math.max(1, entries.length)} max={50} value={count} onChange={e => setCount(Number(e.target.value))} required /></label>
      </div>
      {mistakes && (
        <WorksheetPhotosField
          groups={photoGroups}
          tickedUrls={tickedUrls}
          uploads={uploads}
          modelName={gradingModel}
          error={photoError}
          busy={readingPhotos}
          onToggle={handleTogglePhoto}
          onFiles={(files) => void handleUploadFiles(files)}
          onRemove={handleRemoveUpload}
        />
      )}
      <fieldset><legend>练习重点</legend>{(['usePitfalls', 'useMistakes', 'useMethods'] as const).map(key => <label key={key}><input type="checkbox" checked={options[key]} onChange={e => setOptions({ ...options, [key]: e.target.checked })} />{labels[key]}</label>)}</fieldset>
      <fieldset><legend>卷首内容</legend>{(['includeSummary', 'includeHints', 'includeExamples'] as const).map(key => <label key={key}><input type="checkbox" checked={options[key]} onChange={e => setOptions({ ...options, [key]: e.target.checked })} />{labels[key]}</label>)}</fieldset>
      {savedList.length > 0 && <div className="saved-prompts" aria-label="已保存的出题要求">
        <span className="saved-prompts-label">已保存的出题要求：</span>
        <div className="saved-prompt-chips">
          {savedList.map((p) => <span key={p.id} className="saved-prompt-chip">
            <button type="button" className="btn sm" onClick={() => setRequirements(p.prompt)} title={p.prompt}>{p.name}</button>
            <button type="button" className="btn sm danger-x" aria-label={`删除常用要求 ${p.name}`} onClick={() => void handleDeletePrompt(p.id)}>×</button>
          </span>)}
        </div>
      </div>}
      <label className="worksheet-requirements">其他出题要求（可选）<textarea rows={4} maxLength={5000} value={requirements} onChange={e => setRequirements(e.target.value)} placeholder="例如：数字控制在20以内，最后三题增加难度。" /><small>{requirements.length} / 5000</small></label>
      <div className="save-prompt-bar">
        <input type="text" maxLength={80} value={promptName} onChange={e => setPromptName(e.target.value)} placeholder="起个名称保存此要求（可选）" aria-label="常用要求名称" />
        <button type="button" className="btn sm" disabled={!requirements.trim() || savingPrompt} onClick={() => void handleSavePrompt()}>
          {savingPrompt ? '正在保存…' : '保存自定义要求'}
        </button>
      </div>
      {promptStatus && <p className="note" role="status">{promptStatus}</p>}
      {count > 50 && <p role="alert">每张练习单最多 50 道题。</p>}
      {!sameSubject && <p role="alert">请选择同一科目的知识点。</p>}
      {count < entries.length && <p role="alert">题目数至少等于知识点数。</p>}
      <div className="row"><button type="button" className="btn" onClick={handleClose}>取消</button><button className="btn pri" disabled={!valid || readingPhotos}>生成练习单</button></div>
    </form>
  </section>;
};
